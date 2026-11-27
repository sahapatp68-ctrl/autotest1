const express = require('express');
const analyticsController = require('../controllers/analytics.controller');
const { authenticateJWT } = require('../middleware/auth.middleware');
const { authorizeRoles } = require('../middleware/rbac.middleware');

const router = express.Router();

router.use(authenticateJWT);

// GET /api/analytics/movement?days=30 (Fast-moving vs Slow-moving 30-day sales)
router.get('/movement', authorizeRoles('admin'), analyticsController.getMovementAnalytics);

module.exports = router;
