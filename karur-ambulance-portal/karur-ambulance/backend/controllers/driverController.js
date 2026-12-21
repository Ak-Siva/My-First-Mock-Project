// Driver actions: location, availability, and verified driver listing.
const mongoose = require('mongoose');
const User = require('../models/User');

const validCoordinates = (longitude, latitude) =>
  Number.isFinite(Number(longitude)) && Number.isFinite(Number(latitude)) &&
  Number(longitude) >= -180 && Number(longitude) <= 180 &&
  Number(latitude) >= -90 && Number(latitude) <= 90;

const updateLocation = async (req, res) => {
  try {
    const { longitude, latitude } = req.body || {};
    if (!validCoordinates(longitude, latitude)) {
      return res.status(400).json({ success: false, message: 'Valid longitude and latitude are required.' });
    }
    const driver = req.user;
    const location = { type: 'Point', coordinates: [Number(longitude), Number(latitude)] };
    driver.location = location;
    await driver.save();

    req.io?.to('civilians').emit('driver_location_updated', {
      driverId: driver._id, ambulanceNumber: driver.ambulanceNumber,
      name: driver.name, status: driver.status, location,
    });
    return res.status(200).json({ success: true, message: 'Location updated.' });
  } catch (error) {
    console.error('updateLocation error:', error);
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const updateStatus = async (req, res) => {
  try {
    const { status } = req.body || {};
    if (!['available', 'busy', 'offline'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status value.' });
    }
    // A driver with an accepted alert cannot mark themselves available/offline.
    if (status !== 'busy') {
      const activeAssignment = await require('../models/Alert').exists({
        driver: req.user._id, status: 'accepted',
      });
      if (activeAssignment) {
        return res.status(409).json({ success: false, message: 'Complete the assigned alert before changing availability.' });
      }
    }
    req.user.status = status;
    await req.user.save();
    req.io?.to('civilians').emit('driver_status_updated', { driverId: req.user._id, status });
    return res.status(200).json({ success: true, message: `Status updated to ${status}.` });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

const getAllDrivers = async (req, res) => {
  try {
    if (!['civilian', 'driver'].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }
    const drivers = await User.find(
      { role: 'driver', isVerified: true, status: { $in: ['available', 'busy'] } },
      'name ambulanceNumber status location updatedAt'
    ).limit(100).lean();
    return res.status(200).json({ success: true, drivers });
  } catch (_error) {
    return res.status(500).json({ success: false, message: 'Server error.' });
  }
};

module.exports = { updateLocation, updateStatus, getAllDrivers };
