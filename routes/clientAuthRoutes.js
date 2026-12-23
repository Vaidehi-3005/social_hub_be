const express = require('express');
const {
  loginClient,
  getClientPortal,
  updateClientPassword,
} = require('../controllers/clientAuthController');
const { requireClient } = require('../middleware/clientAuthMiddleware');

const router = express.Router();

router.post('/login', loginClient);
router.get('/me', requireClient, getClientPortal);
router.put('/password', requireClient, updateClientPassword);

module.exports = router;
