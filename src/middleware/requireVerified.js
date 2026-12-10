const ApiError = require('../utils/ApiError');

/**
 * Blocks the two actions that create content under a name nobody has proven: posting a
 * listing and claiming an item. Browsing, searching and managing your own account stay
 * open, so an unconfirmed account is never locked out of the site.
 */
function requireVerified(req, res, next) {
  if (!req.user) return next(new ApiError(401, 'Please sign in'));
  if (req.user.emailVerified) return next();
  return next(new ApiError(403, 'Confirm your email address before posting or claiming. Check your inbox, or ask us to send the link again.'));
}

module.exports = requireVerified;
