// Handles registration, OTP delivery, and OTP verification.
const User = require('../models/User');
const { sendOTP } = require('../utils/smsService');
const { generateToken } = require('../utils/jwtService');

const sendOTPHandler = async (req, res) => {
  try {
    const { name, mobile, role, ambulanceNumber, licenseNumber } = req.body;
    if (typeof name !== 'string' || !name.trim() || typeof mobile !== 'string' || !/^[6-9]\d{9}$/.test(mobile) || !role) {
      return res.status(400).json({ success: false, message: 'Valid name, 10-digit mobile number, and role are required.' });
    }
    if (!['civilian', 'driver'].includes(role)) return res.status(400).json({ success: false, message: 'Role must be civilian or driver.' });
    if (role === 'driver' && (typeof ambulanceNumber !== 'string' || !ambulanceNumber.trim())) {
      return res.status(400).json({ success: false, message: 'Ambulance number is required for drivers.' });
    }

    let user = await User.findOne({ mobile, role });
    if (!user) user = new User({ name: name.trim(), mobile, role, ambulanceNumber, licenseNumber });
    else {
      user.name = name.trim();
      if (ambulanceNumber) user.ambulanceNumber = ambulanceNumber.trim();
      if (licenseNumber) user.licenseNumber = licenseNumber.trim();
    }

    const otp = await user.generateOTP();
    await user.save();
    const smsResult = await sendOTP(mobile, otp);
    if (!smsResult.success) return res.status(502).json({ success: false, message: 'Failed to send OTP. Please try again.' });

    const response = { success: true, message: `OTP sent to +91${mobile}`, userId: user._id };
    if (process.env.OTP_MOCK === 'true' && process.env.NODE_ENV !== 'production') {
      response.devOtp = otp;
      response.note = 'Local development mock OTP only.';
    }
    return res.status(200).json(response);
  } catch (error) {
    console.error('sendOTP error:', error);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const verifyOTPHandler = async (req, res) => {
  try {
    const { userId, otp } = req.body;
    if (typeof userId !== 'string' || !/^[a-f\d]{24}$/i.test(userId) || typeof otp !== 'string' || !/^\d{6}$/.test(otp)) {
      return res.status(400).json({ success: false, message: 'A valid userId and six-digit OTP are required.' });
    }
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

    const result = await user.verifyOTP(otp);
    if (!result.valid) {
      await user.save();
      return res.status(400).json({ success: false, message: result.reason });
    }

    if (user.role === 'driver' && user.status === 'offline') user.status = 'available';
    await user.save();
    const token = generateToken({ id: user._id.toString(), role: user.role });
    return res.status(200).json({
      success: true,
      message: 'OTP verified successfully.',
      token,
      user: {
        id: user._id, name: user.name, mobile: user.mobile, role: user.role,
        ambulanceNumber: user.ambulanceNumber, status: user.status, isVerified: user.isVerified,
      },
    });
  } catch (error) {
    console.error('verifyOTP error:', error);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const getMe = async (req, res) => res.status(200).json({
  success: true,
  user: {
    id: req.user._id, name: req.user.name, mobile: req.user.mobile, role: req.user.role,
    ambulanceNumber: req.user.ambulanceNumber, status: req.user.status,
    isVerified: req.user.isVerified, location: req.user.location,
  },
});

module.exports = { sendOTPHandler, verifyOTPHandler, getMe };
