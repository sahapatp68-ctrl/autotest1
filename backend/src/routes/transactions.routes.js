const express = require('express');
const transactionsController = require('../controllers/transactions.controller');
const { authenticateJWT } = require('../middleware/auth.middleware');
const { authorizeRoles } = require('../middleware/rbac.middleware');

const router = express.Router();

router.use(authenticateJWT);

router.post('/sale', authorizeRoles('admin', 'sales'), transactionsController.recordSale);
router.post('/restock', authorizeRoles('admin', 'inventory'), transactionsController.recordRestock);
router.get('/', authorizeRoles('admin', 'inventory', 'sales'), transactionsController.listTransactions);

module.exports = router;
