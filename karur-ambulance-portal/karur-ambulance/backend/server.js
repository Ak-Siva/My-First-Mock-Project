// Express and Socket.IO entry point.
require('dotenv').config();

const isProduction = process.env.NODE_ENV === 'production';
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI must be configured.');
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be configured with at least 32 characters.');
}
if (isProduction) {
  if (process.env.OTP_MOCK === 'true') throw new Error('OTP_MOCK must be false in production.');
  if (!process.env.CLIENT_URL) throw new Error('CLIENT_URL must be configured in production.');
  if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_PHONE_NUMBER) {
    throw new Error('Twilio credentials must be configured when production OTP delivery is enabled.');
  }
}
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const connectDB = require('./config/database');
const { verifyToken } = require('./utils/jwtService');
const User = require('./models/User');

const authRoutes = require('./routes/authRoutes');
const alertRoutes = require('./routes/alertRoutes');
const driverRoutes = require('./routes/driverRoutes');

const app = express();
const server = http.createServer(app);
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:3000')
  .split(',').map((origin) => origin.trim()).filter(Boolean);

const io = new Server(server, {
  cors: { origin: allowedOrigins, methods: ['GET', 'POST'], credentials: true },
});

app.use((req, _res, next) => { req.io = io; next(); });
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 200, standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please slow down.' },
});
app.use('/api', globalLimiter);

app.use('/api/auth', authRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/drivers', driverRoutes);

app.get('/health', (_req, res) => {
  res.json({ status: 'OK', service: 'Karur Ambulance API', timestamp: new Date().toISOString() });
});
app.use((_req, res) => res.status(404).json({ success: false, message: 'Route not found.' }));
app.use((err, _req, res, _next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ success: false, message: 'Internal server error.' });
});

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) return next(new Error('Authentication token missing.'));
    const decoded = verifyToken(token);
    if (!decoded.id || !mongoose.isValidObjectId(decoded.id)) return next(new Error('Invalid token.'));
    const user = await User.findById(decoded.id).select('_id role isVerified');
    if (!user || !user.isVerified || user.role !== decoded.role) return next(new Error('Account is not authorized.'));
    socket.user = { id: user._id.toString(), role: user.role };
    next();
  } catch (_error) {
    next(new Error('Invalid or expired token.'));
  }
});

io.on('connection', (socket) => {
  const { id: userId, role } = socket.user;
  socket.join(role === 'driver' ? 'drivers' : 'civilians');
  socket.join(`${role}_${userId}`);

  socket.on('driver_location', async (data = {}, acknowledge = () => {}) => {
    try {
      if (role !== 'driver') return acknowledge({ success: false, message: 'Driver access required.' });
      const longitude = Number(data.longitude);
      const latitude = Number(data.latitude);
      if (!Number.isFinite(longitude) || !Number.isFinite(latitude) ||
          longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) {
        return acknowledge({ success: false, message: 'Valid longitude and latitude are required.' });
      }
      const driver = await User.findById(userId).select('name ambulanceNumber status');
      if (!driver || !driver.isVerified) return acknowledge({ success: false, message: 'Driver account unavailable.' });
      const location = { type: 'Point', coordinates: [longitude, latitude] };
      await User.updateOne({ _id: userId, role: 'driver' }, { $set: { location, updatedAt: new Date() } });
      io.to('civilians').emit('driver_location_updated', {
        driverId: userId, ambulanceNumber: driver.ambulanceNumber,
        name: driver.name, status: driver.status, location,
      });
      acknowledge({ success: true });
    } catch (_error) {
      acknowledge({ success: false, message: 'Unable to update location.' });
    }
  });

  socket.on('disconnect', () => {
    // Avoid logging phone numbers or other personal information.
  });
});

const PORT = process.env.PORT || 5000;
connectDB().then(() => {
  server.listen(PORT, () => console.log(`Karur Ambulance API running on port ${PORT}`));
}).catch((error) => {
  console.error('API startup failed:', error.message);
  process.exit(1);
});

module.exports = { app, io };
