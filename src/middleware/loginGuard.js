/**
 * Progressive delay and temporary lockout for failed sign-ins.
 *
 * Counters live in memory, so they are per instance and reset on restart. That is the right
 * trade-off here: a shared store would mean another service to run, and the IP rate limiter
 * already covers the common case. The per-account counter is what stops a distributed attempt
 * on one mailbox.
 */
const WINDOW_MS = 15 * 60 * 1000;
const LOCK_AFTER = 5;
const LOCK_MS = 10 * 60 * 1000;

const attempts = new Map();

const keyFor = (email, ip) => `${String(email || '').toLowerCase()}|${ip || ''}`;

function prune(now) {
  for (const [key, entry] of attempts) {
    if (now - entry.last > WINDOW_MS && now - entry.lockedAt > LOCK_MS) attempts.delete(key);
  }
}

/** Blocks a locked account, and slows every attempt as the count rises. */
async function beforeLogin(req, res, next) {
  const now = Date.now();
  prune(now);
  const entry = attempts.get(keyFor(req.body?.email, req.ip));

  if (entry && entry.lockedAt && now - entry.lockedAt < LOCK_MS) {
    const waitMinutes = Math.ceil((LOCK_MS - (now - entry.lockedAt)) / 60000);
    res.setHeader('Retry-After', String(waitMinutes * 60));
    return res.status(429).json({
      success: false,
      error: { code: 'ACCOUNT_LOCKED', message: `Too many failed attempts. Try again in ${waitMinutes} minute(s).` },
      message: `Too many failed attempts. Try again in ${waitMinutes} minute(s).`,
      requestId: req.id,
    });
  }

  if (entry && entry.count > 0) {
    const delayMs = Math.min(entry.count * 200, 2000);
    await new Promise((r) => setTimeout(r, delayMs));
  }

  return next();
}

function recordFailure(email, ip) {
  const key = keyFor(email, ip);
  const entry = attempts.get(key) || { count: 0, last: 0, lockedAt: 0 };
  entry.count += 1;
  entry.last = Date.now();
  if (entry.count >= LOCK_AFTER) entry.lockedAt = Date.now();
  attempts.set(key, entry);
}

function recordSuccess(email, ip) {
  attempts.delete(keyFor(email, ip));
}

/** Test helper: clears every counter. */
function reset() {
  attempts.clear();
}

module.exports = { beforeLogin, recordFailure, recordSuccess, reset, LOCK_AFTER, WINDOW_MS, LOCK_MS };
