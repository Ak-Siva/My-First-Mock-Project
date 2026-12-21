const express = require('express');
const rateLimit = require('express-rate-limit');
const { sendOTPHandler, verifyOTPHandler, getMe } = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const router = express.Router();

const otpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'Too many OTP requests. Please try again later.' },
});
const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'Too many verification attempts. Please try again later.' },
});

router.post('/send-otp', otpRequestLimiter, sendOTPHandler);
router.post('/verify-otp', otpVerifyLimiter, verifyOTPHandler);
router.get('/me', protect, getMe);
module.exports = router;
