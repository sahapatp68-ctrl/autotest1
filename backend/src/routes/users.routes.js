const express = require('express');
const usersController = require('../controllers/users.controller');
const { authenticateJWT } = require('../middleware/auth.middleware');
const { authorizeRoles } = require('../middleware/rbac.middleware');

const router = express.Router();

router.use(authenticateJWT, authorizeRoles('admin'));

router.get('/', usersController.listUsers);
router.post('/', usersController.createUser);
router.patch('/:id', usersController.updateUser);
router.delete('/:id', usersController.deleteUser);

module.exports = router;
