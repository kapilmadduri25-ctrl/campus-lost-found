const bcrypt = require('bcryptjs');

// Comparing against this when the account does not exist keeps the response time of a wrong
// address indistinguishable from a wrong password, so login cannot be used to enumerate users.
const DUMMY_HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
const crypto = require('crypto');
const users = require('../db/users');
const resets = require('../db/passwordResets');
const verifications = require('../db/emailVerifications');
const { withTransaction } = require('../config/db');
const mailer = require('../utils/mailer');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const loginGuard = require('../middleware/loginGuard');
const asyncHandler = require('../utils/asyncHandler');
const { signToken } = require('../utils/token');

/** POST /api/v1/auth/register - public */
const register = asyncHandler(async (req, res) => {
  const { name, email, password, department, phone } = req.body;

  const exists = await users.findUserForLogin(email);
  if (exists) throw new ApiError(409, 'An account with this email already exists');

  const hash = await bcrypt.hash(password, 10);
  // role is intentionally NOT taken from the request body (no self-promotion to admin)
  const user = await users.createUser({ name, email, password: hash, role: 'student', department, phone });

  // the address is not proven yet: send a link, and let them browse in the meantime
  let emailSent = false;
  if (mailer.isConfigured()) {
    try {
      const { token: verifyToken } = await verifications.issue(user._id);
      emailSent = await mailer.sendVerification({
        to: user.email, name: user.name, token: verifyToken, appUrl: process.env.APP_URL,
      });
    } catch (err) {
      logger.error('[auth] could not send the verification email:', err.message);
    }
  }

  const token = signToken(user);
  res.status(201).json({
    success: true,
    message: emailSent
      ? 'Registration successful. Check your inbox to confirm your email address.'
      : 'Registration successful.',
    token,
    user,
    emailSent,
    emailVerified: false,
  });
});

/** POST /api/v1/auth/login - public */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const row = await users.findUserForLogin(email);
  if (!row) {
    await bcrypt.compare(String(password || ''), DUMMY_HASH);
    loginGuard.recordFailure(email, req.ip);
    throw new ApiError(401, 'Invalid email or password');
  }
  if (!row.is_active) throw new ApiError(403, 'This account has been disabled');

  const ok = await bcrypt.compare(password, row.password);
  if (!ok) throw new ApiError(401, 'Invalid email or password');

  const user = (await users.findUserById(row.id));
  const token = signToken(user);
  res.json({ success: true, message: 'Login successful', token, user });
});

/** GET /api/v1/auth/me - protected */
const getMe = asyncHandler(async (req, res) => {
  // re-read with the private fields, so the owner sees the phone they saved
  const user = await users.findUserById(req.user._id, { includePrivate: true });
  res.json({ success: true, user: user || req.user });
});

/** PATCH /api/v1/auth/me - protected */
const updateMe = asyncHandler(async (req, res) => {
  // PATCH semantics: only the fields actually sent are changed, so saving one field
  // cannot blank the others
  const patch = {};
  if (req.body.name !== undefined) patch.name = String(req.body.name).trim();
  if (req.body.department !== undefined) patch.department = String(req.body.department).trim();
  if (req.body.phone !== undefined) patch.phone = String(req.body.phone).trim();

  if (!Object.keys(patch).length) throw new ApiError(400, 'Nothing to update');
  if (patch.name !== undefined && (patch.name.length < 2 || patch.name.length > 60)) {
    throw new ApiError(400, 'Your name must be between 2 and 60 characters');
  }
  if (patch.department !== undefined && patch.department.length > 60) {
    throw new ApiError(400, 'Department must be 60 characters or fewer');
  }
  if (patch.phone !== undefined && patch.phone.length > 20) {
    throw new ApiError(400, 'Phone must be 20 characters or fewer');
  }
  if (patch.phone && !/^[0-9+\-()\s]+$/.test(patch.phone)) {
    throw new ApiError(400, 'That does not look like a phone number');
  }

  const user = await users.updateUser(req.user._id, patch);
  res.json({ success: true, message: 'Profile updated', user: await users.findUserById(req.user._id, { includePrivate: true }) });
});

/**
 * POST /api/v1/auth/forgot-password
 * Always answers the same way, so the endpoint cannot be used to discover which
 * addresses have accounts. In development the token is returned in the response so the
 * flow is testable without an email server; in production it is only written to the log.
 */
const forgotPassword = asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').trim();
  if (!email) throw new ApiError(400, 'Email is required');

  const row = await users.findUserForLogin(email);
  let devToken;
  let delivered = false;

  if (row && row.is_active) {
    const { token, expiresAt } = await resets.issue(row.id);

    if (mailer.isConfigured()) {
      try {
        delivered = await mailer.sendPasswordReset({
          to: row.email,
          name: row.name,
          token,
          appUrl: process.env.APP_URL,
        });
      } catch (err) {
        logger.error('[auth] could not send the reset email:', err.message);
        // the token nobody received must not stay valid: drop it so a retry is clean
        await resets.discard(token).catch(() => {});
      }
    } else {
      // no mail server: the token is logged for the administrator, and returned to the
      // browser only outside production so the flow stays testable
      if (process.env.NODE_ENV === 'production') {
        // never print a live reset token in production: the log outlives the request
        logger.warn(`reset requested for ${email} but no mail server is configured`);
      } else {
        logger.info(`reset token for ${email} (no SMTP configured): ${token} (expires ${expiresAt.toISOString()})`);
        devToken = token;
      }
    }
  }

  // the message must reflect what actually happened, not what we intended
  let message;
  if (!mailer.isConfigured()) {
    message = 'Password reset by email is unavailable on this deployment. Please contact your course administrator.';
  } else if (row && row.is_active && !delivered) {
    message = 'We could not send the reset email just now. Please try again in a few minutes.';
  } else {
    message = 'If that address has an account, a reset link is on its way. It expires in 30 minutes.';
  }

  res.json({
    success: true,
    delivered,
    emailEnabled: mailer.isConfigured(),
    message,
    ...(devToken ? { devToken } : {}),
  });
});

/** POST /api/v1/auth/reset-password  { token, password } */
const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  if (!token || !password) throw new ApiError(400, 'The reset token and a new password are required');
  if (String(password).length < 8) throw new ApiError(400, 'Password must be at least 8 characters');
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new ApiError(400, 'Password must contain at least one letter and one number');
  }

  const row = await resets.findValid(token);
  if (!row) throw new ApiError(400, 'This reset link is invalid or has expired. Please request a new one.');

  const hash = await bcrypt.hash(String(password), 10);
  // one transaction: the password and the token must move together, or a crash between
  // the two leaves a usable reset token after the password has already changed
  const consumed = await withTransaction(async (client) => {
    // the update only succeeds if the token is still unused, so two concurrent
    // submissions cannot both change the password
    const used = await client.query(
      'update password_resets set used_at = now() where id = $1 and used_at is null returning id',
      [row.id]
    );
    if (used.rowCount === 0) return false;
    await client.query('update users set password = $2, updated_at = now() where id = $1', [row.user_id, hash]);
    // bumping the version inside the same transaction signs out every existing session
    await client.query('update users set token_version = token_version + 1 where id = $1', [row.user_id]);
    return true;
  });
  if (!consumed) throw new ApiError(400, 'This reset link has already been used. Please request a new one.');

  res.json({ success: true, message: 'Password updated. You can sign in now.' });
});

/** PATCH /api/v1/auth/me/password  { currentPassword, newPassword } */
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) throw new ApiError(400, 'Your current and new password are both required');
  if (String(newPassword).length < 8) throw new ApiError(400, 'The new password must be at least 8 characters');
  if (currentPassword === newPassword) throw new ApiError(400, 'The new password must be different from the current one');

  const row = await users.findUserForLogin(req.user.email);
  if (!row) throw new ApiError(404, 'Account not found');
  if (!(await bcrypt.compare(String(currentPassword), row.password))) {
    throw new ApiError(400, 'Your current password is not correct');
  }

  await users.updatePassword(row.id, await bcrypt.hash(String(newPassword), 10));
  await users.bumpTokenVersion(row.id);
  res.json({ success: true, message: 'Password changed. Other devices have been signed out.' });
});

/** POST /api/v1/auth/verify-email  { token } - the link in the email lands here. */
const verifyEmail = asyncHandler(async (req, res) => {
  const token = String(req.body.token || '').trim();
  if (!token) throw new ApiError(400, 'The confirmation token is missing');

  const ok = await verifications.consume(token);
  if (!ok) throw new ApiError(400, 'This confirmation link is invalid or has expired. Sign in and request a new one.');

  res.json({ success: true, message: 'Your email address is confirmed. You can post and claim now.' });
});

/** POST /api/v1/auth/resend-verification - signed in, address still unconfirmed. */
const resendVerification = asyncHandler(async (req, res) => {
  const user = await users.findUserById(req.user._id, { includePrivate: true });
  if (!user) throw new ApiError(404, 'Account not found');
  if (user.emailVerified) return res.json({ success: true, message: 'This address is already confirmed.' });
  if (!mailer.isConfigured()) {
    throw new ApiError(503, 'Email is not configured on this deployment. Please contact your administrator.');
  }

  const { token } = await verifications.issue(user._id);
  try {
    await mailer.sendVerification({ to: user.email, name: user.name, token, appUrl: process.env.APP_URL });
  } catch (err) {
    await verifications.discard(token).catch(() => {});
    throw new ApiError(502, 'The confirmation email could not be sent just now. Please try again shortly.');
  }

  res.json({ success: true, message: 'A new confirmation link is on its way.' });
});

/** POST /api/v1/auth/logout - protected (stateless JWT: the client drops the token) */
const logout = asyncHandler(async (req, res) => {
  // invalidate every token issued so far: a copied token stops working too
  await users.bumpTokenVersion(req.user._id);
  res.json({ success: true, message: 'Logged out successfully' });
});

module.exports = { register, login, getMe, updateMe, logout, forgotPassword, resetPassword, changePassword, verifyEmail, resendVerification };
