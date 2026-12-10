const rateLimit = require('express-rate-limit');

/**
 * One place to build a rate limiter.
 *
 * The browser suite signs in more than thirty times from a single address, which is exactly
 * what the login limiter is designed to stop. Tests therefore disable throttling through an
 * environment flag - but only outside production, so a deployed instance can never be talked
 * out of its limits. The limiter itself is exercised by the API suite.
 */
const disabled = process.env.DISABLE_RATE_LIMIT === 'true' && process.env.NODE_ENV !== 'production';

function makeLimiter(options) {
  if (disabled) return (req, res, next) => next();
  return rateLimit(options);
}

module.exports = { makeLimiter, disabled };
