// SOS alert lifecycle with role, ownership, and coordinate validation.
const mongoose = require('mongoose');
const Alert = require('../models/Alert');
const User = require('../models/User');

const validCoordinates = (longitude, latitude) =>
  Number.isFinite(Number(longitude)) && Number.isFinite(Number(latitude)) &&
  Number(longitude) >= -180 && Number(longitude) <= 180 &&
  Number(latitude) >= -90 && Number(latitude) <= 90;

const createAlert = async (req, res) => {
  try {
    const civilian = req.user;
    if (civilian.role !== 'civilian') return res.status(403).json({ success: false, message: 'Only civilians can send SOS alerts.' });

    if (civilian.lastAlertSentAt && Date.now() - civilian.lastAlertSentAt.getTime() < 120000) {
      const waitSec = Math.ceil((120000 - (Date.now() - civilian.lastAlertSentAt.getTime())) / 1000);
      return res.status(429).json({ success: false, message: `Please wait ${waitSec} seconds before sending another alert.` });
    }

    const { longitude, latitude, address } = req.body || {};
    if (!validCoordinates(longitude, latitude)) {
      return res.status(400).json({ success: false, message: 'Valid longitude and latitude are required.' });
    }
    if (address !== undefined && (typeof address !== 'string' || address.length > 300)) {
      return res.status(400).json({ success: false, message: 'Address must be a string of at most 300 characters.' });
    }

    const alert = await Alert.create({
      civilian: civilian._id,
      civilianName: civilian.name,
      civilianMobile: civilian.mobile,
      location: { type: 'Point', coordinates: [Number(longitude), Number(latitude)], address: address || '' },
    });
    await User.updateOne({ _id: civilian._id }, { $set: { lastAlertSentAt: new Date() }, $inc: { alertCount: 1 } });

    req.io?.to('drivers').emit('new_sos_alert', {
      alertId: alert._id, civilianName: civilian.name,
      civilianMobile: civilian.mobile, location: alert.location, createdAt: alert.createdAt,
    });
    return res.status(201).json({
      success: true, message: 'SOS alert sent. Nearby drivers have been notified.',
      alert: { id: alert._id, status: alert.status, createdAt: alert.createdAt },
    });
  } catch (error) {
    console.error('createAlert error:', error);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const getAlerts = async (req, res) => {
  try {
    const query = req.user.role === 'civilian'
      ? { civilian: req.user._id }
      : req.user.role === 'driver'
        ? { $or: [{ status: 'pending' }, { status: 'accepted', driver: req.user._id }] }
        : null;
    if (!query) return res.status(403).json({ success: false, message: 'Role not authorized.' });
    const alerts = await Alert.find(query).select(req.user.role === 'driver' ? '-civilianMobile' : '').sort({ createdAt: -1 }).limit(50).lean();
    return res.status(200).json({ success: true, alerts });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const acceptAlert = async (req, res) => {
  try {
    const driver = req.user;
    if (driver.role !== 'driver') return res.status(403).json({ success: false, message: 'Only drivers can accept alerts.' });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid alert ID.' });
    // Atomically reserve the driver so concurrent requests cannot assign
    // multiple active alerts to the same driver.
    const reservedDriver = await User.findOneAndUpdate(
      { _id: driver._id, role: 'driver', isVerified: true, status: 'available' },
      { $set: { status: 'busy' } },
      { new: true }
    );
    if (!reservedDriver) return res.status(409).json({ success: false, message: 'Driver is no longer available.' });

    // Atomically claim only an unassigned pending alert.
    const alert = await Alert.findOneAndUpdate(
      { _id: req.params.id, status: 'pending', driver: null },
      { $set: {
        status: 'accepted', driver: driver._id, driverName: driver.name,
        driverMobile: driver.mobile, ambulanceNumber: driver.ambulanceNumber, acceptedAt: new Date(),
      } },
      { new: true, runValidators: true }
    );
    if (!alert) {
      await User.updateOne({ _id: driver._id, status: 'busy' }, { $set: { status: 'available' } });
      return res.status(409).json({ success: false, message: 'Alert is no longer pending or has already been assigned.' });
    }
    driver.status = 'busy';
    req.io?.to(`civilian_${alert.civilian}`).emit('alert_accepted', {
      alertId: alert._id, driverName: driver.name, ambulanceNumber: driver.ambulanceNumber,
      message: 'An ambulance response has been assigned. Please follow official emergency guidance.',
    });
    req.io?.to('civilians').emit('driver_status_updated', { driverId: driver._id, status: 'busy' });
    return res.status(200).json({ success: true, message: 'Alert accepted. Civilian has been notified.', alert });
  } catch (error) {
    console.error('acceptAlert error:', error);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const rejectAlert = async (req, res) => {
  try {
    if (req.user.role !== 'driver') return res.status(403).json({ success: false, message: 'Only drivers can reject alerts.' });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid alert ID.' });
    const alert = await Alert.findOneAndUpdate(
      { _id: req.params.id, status: 'pending', driver: null },
      { $set: { status: 'rejected', rejectedAt: new Date() } },
      { new: true, runValidators: true }
    );
    if (!alert) return res.status(409).json({ success: false, message: 'Alert is no longer pending.' });
    req.io?.to(`civilian_${alert.civilian}`).emit('alert_rejected', {
      alertId: alert._id, message: 'A driver could not accept this request. Please use official emergency services if help is still needed.',
    });
    return res.status(200).json({ success: true, message: 'Alert rejected.' });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const completeAlert = async (req, res) => {
  try {
    const driver = req.user;
    if (driver.role !== 'driver') return res.status(403).json({ success: false, message: 'Only drivers can complete alerts.' });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid alert ID.' });
    const alert = await Alert.findOneAndUpdate(
      { _id: req.params.id, status: 'accepted', driver: driver._id },
      { $set: { status: 'completed', completedAt: new Date() } },
      { new: true, runValidators: true }
    );
    if (!alert) return res.status(404).json({ success: false, message: 'Assigned active alert not found.' });

    await User.updateOne({ _id: driver._id, role: 'driver' }, { $set: { status: 'available' } });
    driver.status = 'available';
    req.io?.to(`civilian_${alert.civilian}`).emit('alert_completed', {
      alertId: alert._id, message: 'The assigned driver marked this request as completed.',
    });
    req.io?.to('civilians').emit('driver_status_updated', { driverId: driver._id, status: 'available' });
    return res.status(200).json({ success: true, message: 'Alert marked as completed.' });
  } catch (error) {
    console.error('completeAlert error:', error);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { createAlert, getAlerts, acceptAlert, rejectAlert, completeAlert };
