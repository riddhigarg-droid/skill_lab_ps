const mongoose = require('mongoose');

const TimelineEventSchema = new mongoose.Schema(
  {
    timestamp: { type: String, required: true },
    event: { type: String, required: true, trim: true },
    severity: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'],
      default: 'MEDIUM',
    },
    description: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const RootCauseSchema = new mongoose.Schema(
  {
    rank: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true },
    confidence: { type: Number, required: true, min: 0, max: 100 },
    hypothesisStatus: {
      type: String,
      enum: ['AI_HYPOTHESIS', 'CONFIRMED'],
      default: 'AI_HYPOTHESIS',
    },
    severity: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'],
      default: 'HIGH',
    },
    evidence: { type: [String], default: [] },
    explanation: { type: String, required: true, trim: true },
    suggestedActions: { type: [String], default: [] },
  },
  { _id: false }
);

const NextStepSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true },
    completed: { type: Boolean, default: false },
  },
  { _id: false }
);

const CompressedPatternSchema = new mongoose.Schema(
  {
    patternId: String,
    level: String,
    service: String,
    signature: String,
    count: Number,
    firstOccurrence: String,
    lastOccurrence: String,
    representativeExample: String,
  },
  { _id: false }
);

const IncidentSchema = new mongoose.Schema(
  {
    incidentName: {
      type: String,
      required: true,
      trim: true,
    },
    serviceName: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    timeWindow: {
      type: String,
      default: 'all',
    },
    sourceType: {
      type: String,
      enum: ['paste', 'file'],
      default: 'paste',
    },
    originalFileName: {
      type: String,
      default: null,
    },
    rawLogLineCount: {
      type: Number,
      required: true,
      min: 0,
    },
    processedLogLineCount: {
      type: Number,
      required: true,
      min: 0,
    },
    uniqueErrorCount: {
      type: Number,
      required: true,
      min: 0,
    },
    uniquePatternCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    compressionPercentage: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    logStats: {
      total: { type: Number, default: 0 },
      critical: { type: Number, default: 0 },
      error: { type: Number, default: 0 },
      totalErrors: { type: Number, default: 0 },
      warn: { type: Number, default: 0 },
      info: { type: Number, default: 0 },
      debug: { type: Number, default: 0 },
      unknown: { type: Number, default: 0 },
    },
    tokenMetrics: {
      estimatedRawTokens: { type: Number, default: 0 },
      estimatedCompressedTokens: { type: Number, default: 0 },
      estimatedTokenReductionPercentage: { type: Number, default: 0 },
      isEstimated: { type: Boolean, default: true },
      actualUsage: {
        inputTokens: { type: Number, default: null },
        outputTokens: { type: Number, default: null },
        totalTokens: { type: Number, default: null },
      },
    },
    topPatterns: {
      type: [CompressedPatternSchema],
      default: [],
    },
    incidentSummary: {
      type: String,
      required: true,
      trim: true,
    },
    overallSeverity: {
      type: String,
      enum: ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'],
      default: 'HIGH',
      index: true,
    },
    status: {
      type: String,
      enum: ['OPEN', 'INVESTIGATING', 'RESOLVED'],
      default: 'OPEN',
      index: true,
    },
    analysisMode: {
      type: String,
      enum: ['gemini-langchain', 'mock-fallback'],
      default: 'gemini-langchain',
    },
    modelUsed: {
      type: String,
      default: 'gemini-3.8-flash',
    },
    missingInformation: {
      type: [String],
      default: [],
    },
    timeline: {
      type: [TimelineEventSchema],
      default: [],
    },
    rootCauses: {
      type: [RootCauseSchema],
      default: [],
    },
    nextSteps: {
      type: [NextStepSchema],
      default: [],
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    versionKey: false,
  }
);

module.exports = mongoose.model('Incident', IncidentSchema);
