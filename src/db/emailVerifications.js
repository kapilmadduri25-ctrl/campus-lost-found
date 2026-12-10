const crypto = require('crypto');
const { query } = require('../config/db');

const TTL_HOURS = 24;

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/** Issues a link token, invalidating any earlier unused one for this user. */
async function issue(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + TTL_HOURS * 60 * 60 * 1000);

  await query('delete from email_verifications where user_id = $1 and used_at is null', [userId]);
  await query(
    `insert into email_verifications (id, user_id, token_hash, expires_at)
     values ($1, $2, $3, $4)`,
    [crypto.randomUUID(), userId, hashToken(token), expiresAt]
  );

  return { token, expiresAt };
}

async function findValid(token) {
  const { rows } = await query(
    `select id, user_id from email_verifications
      where token_hash = $1 and used_at is null and expires_at > now() limit 1`,
    [hashToken(token)]
  );
  return rows[0] || null;
}

/** Marks the token used and the account verified in one transaction. */
async function consume(token) {
  const row = await findValid(token);
  if (!row) return false;

  await query(
    `update email_verifications set used_at = now() where id = $1 and used_at is null`,
    [row.id]
  );
  await query(
    `update users set email_verified = true, email_verified_at = now(), updated_at = now() where id = $1`,
    [row.user_id]
  );
  return true;
}

async function discard(token) {
  await query('delete from email_verifications where token_hash = $1', [hashToken(token)]);
}

module.exports = { issue, findValid, consume, discard, TTL_HOURS };
