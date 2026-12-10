const express = require('express');
const { makeLimiter } = require('../middleware/rateLimiter');
const { register, login, getMe, updateMe, logout, forgotPassword, resetPassword, changePassword, verifyEmail, resendVerification } = require('../controllers/authController');
const { validateRegister, validateLogin } = require('../middleware/validate');
const { protect } = require('../middleware/auth');
const honeypot = require('../middleware/honeypot');
const loginGuard = require('../middleware/loginGuard');

const router = express.Router();

// basic brute-force protection on the auth endpoints
const authLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts, please try again in 15 minutes' },
});

router.post('/register', authLimiter, honeypot('website'), validateRegister, register);
router.post('/login', authLimiter, loginGuard.beforeLogin, validateLogin, login);
router.patch('/me/password', protect, authLimiter, changePassword);
router.post('/forgot-password', authLimiter, forgotPassword);
router.post('/reset-password', authLimiter, resetPassword);
router.post('/verify-email', authLimiter, verifyEmail);
router.post('/resend-verification', protect, authLimiter, resendVerification);
router.get('/me', protect, getMe);
router.patch('/me', protect, updateMe);
router.post('/logout', protect, logout);

module.exports = router;
