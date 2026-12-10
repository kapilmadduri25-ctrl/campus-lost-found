const jwt = require('jsonwebtoken');

/** Signs a JWT for a user id + role. */
function signToken(user) {
  // `tv` is the account's token version: bumping it invalidates every issued token
  return jwt.sign({ id: user._id, role: user.role, tv: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    algorithm: 'HS256',
  });
}

module.exports = { signToken };
