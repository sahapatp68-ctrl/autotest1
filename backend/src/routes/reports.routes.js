const express = require('express');
const analyticsController = require('../controllers/analytics.controller');
const { authenticateJWT } = require('../middleware/auth.middleware');
const { authorizeRoles } = require('../middleware/rbac.middleware');

const router = express.Router();

router.use(authenticateJWT);

router.get('/dashboard', authorizeRoles('admin', 'inventory', 'sales'), analyticsController.getDashboardReport);
router.get('/fast-slow-moving', authorizeRoles('admin'), analyticsController.getMovementAnalytics);

module.exports = router;
