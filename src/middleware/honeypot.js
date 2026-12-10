const ApiError = require('../utils/ApiError');

/**
 * A field no human fills in.
 *
 * The input is hidden from sight and from assistive technology but present in the form, so a
 * script that fills every field gives itself away. The rejection is deliberately vague: telling
 * a bot which check it failed only helps it pass next time.
 */
function honeypot(field = 'website') {
  return function check(req, res, next) {
    const value = req.body ? req.body[field] : undefined;
    if (value !== undefined && String(value).trim() !== '') {
      return next(new ApiError(400, 'That request could not be processed'));
    }
    if (req.body) delete req.body[field];
    return next();
  };
}

module.exports = honeypot;
