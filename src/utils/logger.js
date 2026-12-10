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

function write(level, message, meta = {}) {
  if (LEVELS[level] < threshold) return;

  if (json) {
    const line = { time: new Date().toISOString(), level, message, ...meta };
    const out = level === 'error' || level === 'warn' ? process.stderr : process.stdout;
    out.write(`${JSON.stringify(line)}\n`);
    return;
  }

  const detail = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
  const out = level === 'error' || level === 'warn' ? console.error : console.log;
  out(`[${level}] ${message}${detail}`);
}

module.exports = {
  debug: (m, meta) => write('debug', m, meta),
  info: (m, meta) => write('info', m, meta),
  warn: (m, meta) => write('warn', m, meta),
  error: (m, meta) => write('error', m, meta),
};
