const fs = require('fs');
const mongoose = require('mongoose');
const Incident = require('../models/Incident');
const { preprocessLogs } = require('../services/logPreprocessor');
const { analyzeLogsWithGemini, hasValidGeminiApiKey } = require('../services/geminiService');
const { cleanupUploadedFile } = require('../middleware/uploadMiddleware');

const VALID_TIME_WINDOWS = new Set(['all', '15m', '1h', '6h', '24h']);
const VALID_STATUSES = new Set(['OPEN', 'INVESTIGATING', 'RESOLVED']);
const MAX_PASTE_BYTES = 5 * 1024 * 1024; // 5MB text limit

/**
 * POST /api/incidents/analyze
 * Accepts raw pasted logs or an uploaded .log/.txt file, preprocesses them,
 * analyzes via LangChain + Gemini, stores structured results in MongoDB, and returns the record.
 */
async function analyzeIncident(req, res, next) {
  try {
    const rawServiceName = (req.body?.serviceName || '').trim();
    const serviceName = rawServiceName || 'unspecified-service';
    const timeWindow = (req.body?.timeWindow || 'all').trim();

    if (!VALID_TIME_WINDOWS.has(timeWindow)) {
      return res.status(400).json({
        error: `Invalid timeWindow "${timeWindow}". Allowed values: all, 15m, 1h, 6h, 24h.`,
      });
    }

    let rawLogs = '';
    let sourceType = 'paste';
    let originalFileName = null;

    if (req.file) {
      sourceType = 'file';
      originalFileName = req.file.originalname;
      rawLogs = await fs.promises.readFile(req.file.path, 'utf8');
    } else if (typeof req.body?.rawLogs === 'string') {
      rawLogs = req.body.rawLogs;
    }

    if (!rawLogs || !rawLogs.trim()) {
      return res.status(400).json({
        error: 'Log input is empty. Paste raw logs or upload a non-empty .log/.txt file.',
      });
    }

    if (Buffer.byteLength(rawLogs, 'utf8') > MAX_PASTE_BYTES) {
      return res.status(400).json({
        error: 'Log payload exceeds the maximum 5MB text limit.',
      });
    }

    // Step 1: Deterministic preprocessing pipeline (no raw logs sent directly to Gemini)
    const preprocessed = preprocessLogs(rawLogs, {
      serviceName,
      timeWindow,
      topN: 15,
    });

    if (preprocessed.rawLogLineCount === 0) {
      return res.status(400).json({
        error: 'No valid log lines found within the selected time window.',
      });
    }

    // Step 2: AI analysis via LangChain + Gemini (or clearly-labeled mock fallback if key missing)
    const aiResult = await analyzeLogsWithGemini(preprocessed, {
      serviceName,
      timeWindow,
    });

    const primaryHypothesis = aiResult.analysis.rootCauses[0]?.title;
    const customName = (req.body?.incidentName || '').trim();
    const incidentName =
      customName ||
      (primaryHypothesis
        ? `${serviceName}: ${primaryHypothesis.slice(0, 72)}`
        : `${serviceName} Incident (${new Date().toISOString().slice(0, 10)})`);

    // Step 3: Persist analysis (without storing raw logs)
    const incidentDoc = await Incident.create({
      incidentName,
      serviceName,
      timeWindow,
      sourceType,
      originalFileName,
      rawLogLineCount: preprocessed.rawLogLineCount,
      processedLogLineCount: preprocessed.processedLogLineCount,
      uniqueErrorCount: preprocessed.uniqueErrorCount,
      uniquePatternCount: preprocessed.uniquePatternCount,
      compressionPercentage: preprocessed.compressionPercentage,
      logStats: preprocessed.counts,
      tokenMetrics: {
        ...preprocessed.tokenMetrics,
        actualUsage: aiResult.actualUsage,
      },
      topPatterns: preprocessed.topPatterns.map((p) => ({
        patternId: p.patternId,
        level: p.level,
        service: p.service,
        signature: p.signature,
        count: p.count,
        firstOccurrence: p.firstOccurrence,
        lastOccurrence: p.lastOccurrence,
        representativeExample: p.representativeExample,
      })),
      incidentSummary: aiResult.analysis.incidentSummary,
      overallSeverity: aiResult.analysis.overallSeverity,
      status: 'OPEN',
      analysisMode: aiResult.analysisMode,
      modelUsed: aiResult.modelUsed,
      missingInformation: aiResult.analysis.missingInformation,
      timeline: aiResult.analysis.timeline,
      rootCauses: aiResult.analysis.rootCauses,
      nextSteps: aiResult.analysis.nextSteps.map((text) => ({
        text,
        completed: false,
      })),
    });

    return res.status(201).json({
      incident: incidentDoc,
      preprocessing: {
        detectedServices: preprocessed.detectedServices,
        timeRange: preprocessed.timeRange,
        extractedStackTracesCount: preprocessed.extractedStackTraces.length,
      },
    });
  } catch (error) {
    return next(error);
  } finally {
    await cleanupUploadedFile(req.file);
  }
}

/**
 * GET /api/incidents
 * List stored incidents with optional filtering.
 */
async function getIncidents(req, res, next) {
  try {
    const { serviceName, severity, status, search, limit = 50 } = req.query;
    const query = {};

    if (serviceName && serviceName.trim()) {
      query.serviceName = { $regex: serviceName.trim(), $options: 'i' };
    }
    if (severity && severity !== 'ALL') {
      query.overallSeverity = severity.toUpperCase();
    }
    if (status && status !== 'ALL') {
      query.status = status.toUpperCase();
    }
    if (search && search.trim()) {
      const rx = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ incidentName: rx }, { serviceName: rx }, { incidentSummary: rx }];
    }

    const parsedLimit = Math.min(200, Math.max(1, Number(limit) || 50));
    const incidents = await Incident.find(query)
      .sort({ createdAt: -1 })
      .limit(parsedLimit)
      .lean();

    return res.json({ incidents });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/incidents/stats
 * Aggregate dashboard metrics across all stored incidents.
 */
async function getIncidentStats(_req, res, next) {
  try {
    const [summaryAgg] = await Incident.aggregate([
      {
        $group: {
          _id: null,
          totalIncidents: { $sum: 1 },
          criticalIncidents: {
            $sum: { $cond: [{ $eq: ['$overallSeverity', 'CRITICAL'] }, 1, 0] },
          },
          totalLogLinesProcessed: { $sum: '$rawLogLineCount' },
          averageCompressionPercentage: { $avg: '$compressionPercentage' },
          totalCriticalLogs: { $sum: '$logStats.critical' },
          totalErrorLogs: { $sum: '$logStats.error' },
          totalWarnLogs: { $sum: '$logStats.warn' },
          totalInfoLogs: { $sum: '$logStats.info' },
          totalDebugLogs: { $sum: '$logStats.debug' },
        },
      },
    ]);

    const severityAgg = await Incident.aggregate([
      { $group: { _id: '$overallSeverity', count: { $sum: 1 } } },
    ]);

    const severityCounts = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    for (const item of severityAgg) {
      if (item._id && Object.prototype.hasOwnProperty.call(severityCounts, item._id)) {
        severityCounts[item._id] = item.count;
      }
    }

    const recentIncidents = await Incident.find({})
      .sort({ createdAt: -1 })
      .limit(5)
      .select(
        'incidentName serviceName overallSeverity status rawLogLineCount compressionPercentage uniqueErrorCount analysisMode rootCauses createdAt'
      )
      .lean();

    const stats = summaryAgg || {
      totalIncidents: 0,
      criticalIncidents: 0,
      totalLogLinesProcessed: 0,
      averageCompressionPercentage: 0,
      totalCriticalLogs: 0,
      totalErrorLogs: 0,
      totalWarnLogs: 0,
      totalInfoLogs: 0,
      totalDebugLogs: 0,
    };

    return res.json({
      totalIncidents: stats.totalIncidents,
      criticalIncidents: stats.criticalIncidents,
      totalLogLinesProcessed: stats.totalLogLinesProcessed,
      averageCompressionPercentage: Number((stats.averageCompressionPercentage || 0).toFixed(2)),
      severityDistribution: [
        { name: 'CRITICAL', count: severityCounts.CRITICAL },
        { name: 'HIGH', count: severityCounts.HIGH },
        { name: 'MEDIUM', count: severityCounts.MEDIUM },
        { name: 'LOW', count: severityCounts.LOW },
      ],
      errorDistribution: [
        { level: 'CRITICAL', count: stats.totalCriticalLogs },
        { level: 'ERROR', count: stats.totalErrorLogs },
        { level: 'WARN', count: stats.totalWarnLogs },
        { level: 'INFO', count: stats.totalInfoLogs },
        { level: 'DEBUG', count: stats.totalDebugLogs },
      ],
      recentIncidents,
      geminiConfigured: hasValidGeminiApiKey(),
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/incidents/:id
 * Fetch a single incident by ID.
 */
async function getIncidentById(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid incident ID format.' });
    }

    const incident = await Incident.findById(id).lean();
    if (!incident) {
      return res.status(404).json({ error: 'Incident not found.' });
    }

    return res.json({ incident });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/incidents/:id
 * Update incident status or toggle completion on a next step item.
 */
async function updateIncident(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid incident ID format.' });
    }

    const incident = await Incident.findById(id);
    if (!incident) {
      return res.status(404).json({ error: 'Incident not found.' });
    }

    if (req.body?.status !== undefined) {
      const nextStatus = String(req.body.status).toUpperCase();
      if (!VALID_STATUSES.has(nextStatus)) {
        return res.status(400).json({
          error: 'Invalid status. Allowed values: OPEN, INVESTIGATING, RESOLVED.',
        });
      }
      incident.status = nextStatus;
    }

    if (req.body?.nextStepIndex !== undefined) {
      const idx = Number(req.body.nextStepIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= incident.nextSteps.length) {
        return res.status(400).json({ error: 'Invalid nextStepIndex.' });
      }
      incident.nextSteps[idx].completed =
        typeof req.body.completed === 'boolean'
          ? req.body.completed
          : !incident.nextSteps[idx].completed;
    }

    await incident.save();
    return res.json({ incident });
  } catch (error) {
    return next(error);
  }
}

/**
 * DELETE /api/incidents/:id
 * Delete an incident from MongoDB.
 */
async function deleteIncident(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid incident ID format.' });
    }

    const deleted = await Incident.findByIdAndDelete(id).lean();
    if (!deleted) {
      return res.status(404).json({ error: 'Incident not found.' });
    }

    return res.json({ message: 'Incident deleted successfully.', id });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  analyzeIncident,
  getIncidents,
  getIncidentStats,
  getIncidentById,
  updateIncident,
  deleteIncident,
};
