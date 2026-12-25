const express = require('express');
const {
  getClients,
  createClient,
  getClientById,
  updateClient,
  deleteClient,
  renewClient,
} = require('../controllers/clientController');
const {
  createEvent,
  bulkCreateEvents,
} = require('../controllers/eventController');
const {
  getCampaignsByClient,
  createCampaign,
} = require('../controllers/campaignController');
const { requireAdmin } = require('../middleware/authMiddleware');

const router = express.Router();

// Every client management route (read & write) strictly requires a valid ADMIN JWT token.
// Clients access ONLY their own read-only data via GET /api/client-auth/me (CLIENT JWT).
router.use(requireAdmin);

router.get('/', getClients);
router.post('/', createClient);
router.get('/:id', getClientById);
router.put('/:id', updateClient);
router.post('/:id/renew', renewClient);
router.delete('/:id', deleteClient);
router.post('/:id/events/bulk', bulkCreateEvents);
router.post('/:id/events', createEvent);
router.get('/:id/campaigns', getCampaignsByClient);
router.post('/:id/campaigns', createCampaign);

module.exports = router;
