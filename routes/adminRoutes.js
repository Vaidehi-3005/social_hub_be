const express = require('express');
const {
  loginAdmin,
  getAdminMe,
  updateAdminProfile,
  getAllAdminEvents,
  getAllAdminCampaigns,
} = require('../controllers/adminController');
const { requireAdmin } = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/login', loginAdmin);
router.get('/me', requireAdmin, getAdminMe);
router.put('/profile', requireAdmin, updateAdminProfile);
router.get('/events', requireAdmin, getAllAdminEvents);
router.get('/campaigns', requireAdmin, getAllAdminCampaigns);

module.exports = router;
