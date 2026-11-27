const express = require('express');
const partsController = require('../controllers/parts.controller');
const { authenticateJWT } = require('../middleware/auth.middleware');
const { authorizeRoles } = require('../middleware/rbac.middleware');

const router = express.Router();

router.use(authenticateJWT);

router.get('/', authorizeRoles('admin', 'inventory', 'sales'), partsController.listParts);
router.get('/alerts', authorizeRoles('admin', 'inventory'), partsController.listRopAlerts);
router.get('/:id', authorizeRoles('admin', 'inventory', 'sales'), partsController.getPartById);
router.post('/', authorizeRoles('admin'), partsController.createPart);
router.put('/:id', authorizeRoles('admin'), partsController.updatePart);
router.patch('/:id/lead-time', authorizeRoles('admin', 'inventory'), partsController.updateLeadTime);
router.delete('/:id', authorizeRoles('admin'), partsController.deletePart);

module.exports = router;
