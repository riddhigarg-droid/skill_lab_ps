const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const mongoose = require('mongoose');

const { createApp } = require('../app');
const { connectDB } = require('../config/db');
const Incident = require('../models/Incident');

const MONGOD_PATH = 'C:\\Program Files\\MongoDB\\Server\\9.0\\bin\\mongod.exe';
const SAMPLE_DIR = path.join(__dirname, '..', '..', 'sample-logs');
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

async function startTempMongod() {
  const dbPath = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ila-mongo-'));
  const port = 27117 + Math.floor(Math.random() * 500);

  const proc = spawn(MONGOD_PATH, ['--dbpath', dbPath, '--port', String(port), '--bind_ip', '127.0.0.1'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for mongod startup')), 15000);
    proc.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('Waiting for connections')) {
        clearTimeout(timer);
        resolve();
      }
    });
    proc.stderr.on('data', (chunk) => {
      const msg = chunk.toString();
      if (msg.toLowerCase().includes('error') && msg.toLowerCase().includes('fatal')) {
        clearTimeout(timer);
        reject(new Error(msg));
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`mongod exited early with code ${code}`));
    });
  });

  return {
    uri: `mongodb://127.0.0.1:${port}/incident-log-analyzer-test`,
    stop: async () => {
      proc.kill();
      await new Promise((r) => proc.once('exit', r));
      await fs.promises.rm(dbPath, { recursive: true, force: true });
    },
  };
}

describe('Incident Log Analyzer REST API Integration', () => {
  let mongoHandle;
  let server;
  let baseUrl;
  let originalApiKey;

  before(async () => {
    originalApiKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = '';
    process.env.ALLOW_MOCK_AI = 'true';

    mongoHandle = await startTempMongod();
    await connectDB(mongoHandle.uri);
    await Incident.deleteMany({});

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    process.env.GEMINI_API_KEY = originalApiKey;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
    if (mongoHandle) {
      await mongoHandle.stop();
    }
  });

  it('GET /api/health reports connected database', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.database, 'connected');
  });

  it('rejects empty logs and unsupported upload formats with 400', async () => {
    const emptyRes = await fetch(`${baseUrl}/incidents/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serviceName: 'auth-api', rawLogs: '   ' }),
    });
    assert.equal(emptyRes.status, 400);

    const form = new FormData();
    form.append('serviceName', 'auth-api');
    form.append('logFile', new Blob(['{"a":1}'], { type: 'application/json' }), 'bad.json');
    const badFileRes = await fetch(`${baseUrl}/incidents/analyze`, {
      method: 'POST',
      body: form,
    });
    assert.equal(badFileRes.status, 400);
    const badBody = await badFileRes.json();
    assert.match(badBody.error, /Unsupported file format/i);
  });

  it('analyzes pasted Scenario 1 logs, saves to MongoDB, and retrieves stats/history', async () => {
    const scenario1 = fs.readFileSync(
      path.join(SAMPLE_DIR, 'scenario-1-db-pool-exhaustion.log'),
      'utf8'
    );

    const res = await fetch(`${baseUrl}/incidents/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serviceName: 'payment-api',
        timeWindow: 'all',
        rawLogs: scenario1,
      }),
    });

    assert.equal(res.status, 201);
    const data = await res.json();
    const inc = data.incident;
    assert.ok(inc._id);
    assert.equal(inc.serviceName, 'payment-api');
    assert.equal(inc.overallSeverity, 'CRITICAL');
    assert.ok(inc.compressionPercentage > 50);
    assert.match(inc.rootCauses[0].title, /Database connection pool/i);

    const getRes = await fetch(`${baseUrl}/incidents/${inc._id}`);
    assert.equal(getRes.status, 200);
    const fetched = await getRes.json();
    assert.equal(fetched.incident._id, inc._id);

    const patchRes = await fetch(`${baseUrl}/incidents/${inc._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'RESOLVED', nextStepIndex: 0, completed: true }),
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.incident.status, 'RESOLVED');
    assert.equal(patched.incident.overallSeverity, 'CRITICAL');
    assert.equal(patched.incident.nextSteps[0].completed, true);

    // Verify all three status transitions preserve severity and propagate to history & stats
    for (const nextStatus of ['OPEN', 'INVESTIGATING', 'RESOLVED']) {
      const statusRes = await fetch(`${baseUrl}/incidents/${inc._id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      assert.equal(statusRes.status, 200);
      const statusData = await statusRes.json();
      assert.equal(statusData.incident.status, nextStatus);
      assert.equal(statusData.incident.overallSeverity, 'CRITICAL');

      const [histRes, dashStatsRes] = await Promise.all([
        fetch(`${baseUrl}/incidents`),
        fetch(`${baseUrl}/incidents/stats`),
      ]);
      const histBody = await histRes.json();
      const dashBody = await dashStatsRes.json();
      const histItem = histBody.incidents.find((item) => item._id === inc._id);
      const recentItem = dashBody.recentIncidents.find((item) => item._id === inc._id);
      assert.equal(histItem.status, nextStatus);
      assert.equal(histItem.overallSeverity, 'CRITICAL');
      assert.equal(recentItem.status, nextStatus);
      assert.equal(recentItem.overallSeverity, 'CRITICAL');
    }

    const badStatusRes = await fetch(`${baseUrl}/incidents/${inc._id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'CLOSED' }),
    });
    assert.equal(badStatusRes.status, 400);
  });

  it('analyzes uploaded .log file (Scenario 2) and cleans up temp uploaded file', async () => {
    const scenario2 = fs.readFileSync(
      path.join(SAMPLE_DIR, 'scenario-2-deployment-regression.log'),
      'utf8'
    );

    const form = new FormData();
    form.append('serviceName', 'orders-service');
    form.append('timeWindow', 'all');
    form.append('logFile', new Blob([scenario2], { type: 'text/plain' }), 'orders.log');

    const res = await fetch(`${baseUrl}/incidents/analyze`, {
      method: 'POST',
      body: form,
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.incident.sourceType, 'file');
    assert.equal(data.incident.originalFileName, 'orders.log');
    assert.match(data.incident.rootCauses[0].title, /deployment/i);

    const remainingUploads = fs
      .readdirSync(UPLOADS_DIR)
      .filter((name) => name !== '.gitkeep');
    assert.equal(remainingUploads.length, 0);
  });

  it('returns dashboard stats, handles invalid IDs, and deletes incidents', async () => {
    const statsRes = await fetch(`${baseUrl}/incidents/stats`);
    assert.equal(statsRes.status, 200);
    const stats = await statsRes.json();
    assert.equal(stats.totalIncidents, 2);
    assert.ok(stats.totalLogLinesProcessed > 40);
    assert.ok(stats.averageCompressionPercentage > 0);

    const invalidIdRes = await fetch(`${baseUrl}/incidents/not-an-id`);
    assert.equal(invalidIdRes.status, 400);

    const listRes = await fetch(`${baseUrl}/incidents`);
    const listBody = await listRes.json();
    assert.equal(listBody.incidents.length, 2);

    const targetId = listBody.incidents[0]._id;
    const delRes = await fetch(`${baseUrl}/incidents/${targetId}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);

    const afterDelRes = await fetch(`${baseUrl}/incidents/${targetId}`);
    assert.equal(afterDelRes.status, 404);
  });

  it('handles Gemini API failures cleanly when an invalid API key is configured', async () => {
    process.env.GEMINI_API_KEY = 'invalid-test-key-should-fail';
    try {
      const res = await fetch(`${baseUrl}/incidents/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceName: 'api-gateway',
          rawLogs: '2026-12-04T08:04:01Z ERROR [api-gateway] connect ETIMEDOUT 10.24.8.19:8443',
        }),
      });
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.match(body.error, /Gemini AI analysis failed/i);
    } finally {
      process.env.GEMINI_API_KEY = '';
    }
  });
});
