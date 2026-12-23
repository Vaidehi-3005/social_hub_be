const express = require('express');
const { updateEvent, deleteEvent } = require('../controllers/eventController');
const { requireAdmin } = require('../middleware/authMiddleware');

const router = express.Router();

router.put('/:id', requireAdmin, updateEvent);
router.delete('/:id', requireAdmin, deleteEvent);

module.exports = router;
