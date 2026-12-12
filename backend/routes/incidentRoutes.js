const express = require('express');
const {
  analyzeIncident,
  getIncidents,
  getIncidentStats,
  getIncidentById,
  updateIncident,
  deleteIncident,
} = require('../controllers/incidentController');
const { uploadLogFile } = require('../middleware/uploadMiddleware');

const router = express.Router();

// Must come before /:id
router.get('/stats', getIncidentStats);

router.post('/analyze', uploadLogFile, analyzeIncident);
router.get('/', getIncidents);
router.get('/:id', getIncidentById);
router.patch('/:id', updateIncident);
router.delete('/:id', deleteIncident);

module.exports = router;
