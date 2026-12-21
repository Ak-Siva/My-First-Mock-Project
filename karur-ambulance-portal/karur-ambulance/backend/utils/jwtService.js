// JWT token generation and verification helpers.
const jwt = require('jsonwebtoken');

const getSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters.');
  }
  return secret;
};

const generateToken = (payload) => jwt.sign(payload, getSecret(), {
  expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  issuer: 'karur-ambulance-portal',
  audience: 'karur-ambulance-client',
});

const verifyToken = (token) => jwt.verify(token, getSecret(), {
  issuer: 'karur-ambulance-portal',
  audience: 'karur-ambulance-client',
});

module.exports = { generateToken, verifyToken };
