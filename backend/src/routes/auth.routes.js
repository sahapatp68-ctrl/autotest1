const express = require('express');
const authController = require('../controllers/auth.controller');
const { authenticateJWT } = require('../middleware/auth.middleware');

const router = express.Router();

router.post('/register', authController.register);
router.post('/login', authController.login);
router.get('/me', authenticateJWT, authController.me);

// Google OAuth 2.0 Sign-In
router.get('/google', authController.googleRedirect);
router.get('/google/callback', authController.googleCallback);
router.get('/google/exchange', authController.googleExchange);

module.exports = router;
