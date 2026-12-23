const express = require('express');
const {
  updateCampaign,
  deleteCampaign,
} = require('../controllers/campaignController');
const { requireAdmin } = require('../middleware/authMiddleware');

const router = express.Router();

router.put('/:id', requireAdmin, updateCampaign);
router.delete('/:id', requireAdmin, deleteCampaign);

module.exports = router;
