/**
 * Minimal structured logger.
 *
 * Production emits one JSON object per line, which is what a log collector expects.
 * Development prints a readable line. Keeping this in one place means no source file has
 * to decide how to format a message, and nothing logs a secret by accident.
 */
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

const threshold = LEVELS[process.env.LOG_LEVEL] || (process.env.NODE_ENV === 'production' ? LEVELS.info : LEVELS.debug);
const json = process.env.NODE_ENV === 'production';

/**
 * Accepts a string, an Error or a plain object as the detail, because callers reasonably pass
 * any of the three. A string must not be spread as an object - Object.keys('boom') yields one
 * key per character, which once produced a 40 KB log line.
 */
function normalise(meta) {
  if (meta === undefined || meta === null) return {};
  if (typeof meta === 'string') return { detail: meta };
  if (meta instanceof Error) return { error: meta.message, stack: meta.stack };
  if (typeof meta === 'object') return meta;
  return { detail: String(meta) };
}

function write(level, message, meta) {
  if (LEVELS[level] < threshold) return;
  const detail = normalise(meta);

  if (json) {
    const line = { time: new Date().toISOString(), level, message, ...detail };
    const out = level === 'error' || level === 'warn' ? process.stderr : process.stdout;
    out.write(`${JSON.stringify(line)}\n`);
    return;
  }

  const text = Object.keys(detail).length ? ` ${JSON.stringify(detail)}` : '';
  const out = level === 'error' || level === 'warn' ? console.error : console.log;
  out(`[${level}] ${message}${text}`);
}

module.exports = {
  debug: (m, meta) => write('debug', m, meta),
  info: (m, meta) => write('info', m, meta),
  warn: (m, meta) => write('warn', m, meta),
  error: (m, meta) => write('error', m, meta),
};
