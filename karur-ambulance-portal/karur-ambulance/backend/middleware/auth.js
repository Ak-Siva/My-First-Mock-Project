// JWT authentication and role-based access control.
const { verifyToken } = require('../utils/jwtService');
const User = require('../models/User');

const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) return res.status(401).json({ success: false, message: 'Access denied. No bearer token provided.' });

    const decoded = verifyToken(match[1]);
    if (!decoded.id) return res.status(401).json({ success: false, message: 'Invalid token.' });
    const user = await User.findById(decoded.id).select('-otp');
    if (!user || !user.isVerified) return res.status(401).json({ success: false, message: 'Account is unavailable or not verified.' });
    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') return res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
    return res.status(401).json({ success: false, message: 'Invalid token.' });
  }
};

const authorize = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'You are not authorized to perform this action.' });
  }
  next();
};

module.exports = { protect, authorize };
