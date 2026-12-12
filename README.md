# Incident Log Analyzer for On-Call Engineers

A full-stack MERN + LangChain + Google Gemini observability workbench that helps on-call Site Reliability Engineers (SREs) triage large application and server logs during outages.

Raw logs are parsed, normalized, deduplicated, and compressed locally **before** sending structured summaries to Gemini AI via LangChain.js. All AI outputs are strictly framed as ranked hypotheses with supporting evidence, chronological timelines, and identified diagnostic gaps.

---

## Features

- **Modular Log Preprocessing Pipeline** (`backend/services/logParser.js`, `backend/services/logPreprocessor.js`):
  - Parses ISO-8601 application logs, Nginx error & access logs, Python tracebacks, JSON structured logs, syslog lines, and handles malformed lines gracefully.
  - Normalizes dynamic tokens (UUIDs, IPs, request/order IDs, durations, hex pointers) to group recurring errors.
  - Preserves frequency counts, first/last occurrence timestamps, representative examples, and deduplicated stack traces.
  - Retains notable `INFO` lifecycle state changes (deployments, restarts, rollbacks) for accurate chronological incident timelines.
  - Calculates **Compression Percentage** (`((Original Lines - Compressed Records) / Original Lines) * 100`) and clearly labeled **Estimated Token Reduction**.
- **LangChain.js + Google Gemini Integration** (`backend/services/geminiService.js`):
  - Uses `@langchain/google-genai` (`ChatGoogleGenerativeAI`) with Zod structured output (`IncidentAnalysisSchema`).
  - Treats log content inside `<UNTRUSTED_LOG_SUMMARY>` boundaries as untrusted data to defend against prompt injection.
  - Falls back to a clearly labeled `mock-fallback` mode when `GEMINI_API_KEY` is unconfigured (`ALLOW_MOCK_AI=true`).
- **MongoDB Persistence** (`backend/models/Incident.js`):
  - Stores incident metadata, compressed pattern summaries, timelines, ranked root-cause hypotheses, and interactive next-step checklists without storing raw sensitive logs.
- **Dark Observability UI** (`frontend/`):
  - Grafana/Datadog-inspired dark dashboard with Recharts visualizations, `.log`/`.txt` file upload + raw paste analyzer, expandable chronological timeline, ranked confidence hypotheses, interactive debugging checklist, and searchable incident history.

---

## Tech Stack

- **Frontend:** React 18, Vite, Tailwind CSS, Axios, React Router, Recharts, Lucide React
- **Backend:** Node.js, Express.js, MongoDB + Mongoose, Multer, Helmet, Express Rate Limit, Zod
- **AI Layer:** LangChain.js (`@langchain/google-genai`, `@langchain/core`) + Google Gemini (`gemini-3.8-flash`)

---

## Project Structure

```text
.
├── backend/
│   ├── config/db.js
│   ├── controllers/incidentController.js
│   ├── middleware/uploadMiddleware.js
│   ├── models/Incident.js
│   ├── routes/incidentRoutes.js
│   ├── services/
│   │   ├── geminiService.js
│   │   ├── logParser.js
│   │   └── logPreprocessor.js
│   ├── tests/
│   │   ├── api.test.js
│   │   └── preprocessor.test.js
│   ├── utils/promptTemplate.js
│   ├── app.js
│   ├── server.js
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/api.js
│   │   └── utils/sampleScenarios.js
│   └── .env.example
├── sample-logs/
│   ├── scenario-1-db-pool-exhaustion.log
│   ├── scenario-2-deployment-regression.log
│   └── scenario-3-network-connectivity.log
└── .env.example
```

---

## Installation & Setup

### 1. Prerequisites

- Node.js 20+ (tested on Node v24)
- MongoDB running locally on `127.0.0.1:27017` (or a MongoDB Atlas connection string)
- Google Gemini API key (optional — mock fallback mode runs automatically if omitted)

### 2. Install Dependencies

```bash
cd backend
npm install

cd ../frontend
npm install
```

### 3. Configure Environment Variables

Copy `backend/.env.example` to `backend/.env` and update values as needed:

```env
PORT=5000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173
MONGODB_URI=mongodb://127.0.0.1:27017/incident-log-analyzer
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.8-flash
ALLOW_MOCK_AI=true
MAX_FILE_SIZE_MB=5
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=60
```

> **Security Note:** Never put `GEMINI_API_KEY` into `frontend/.env` or expose it to React. All AI requests run strictly on the Express backend.

---

## Running the Application

Start MongoDB, then start both backend and frontend in separate terminals:

```bash
# Terminal 1 — Backend API (http://localhost:5000)
cd backend
npm run dev

# Terminal 2 — Frontend UI (http://localhost:5173)
cd frontend
npm run dev
```

---

## Testing

### Automated Backend & API Integration Tests

```bash
cd backend
npm test
```

- `tests/preprocessor.test.js` validates log parsing, deduplication, first/last occurrence tracking, traceback extraction, time-window filtering, compression math, prompt-injection sanitization, and scenario ranking.
- `tests/api.test.js` spins up an isolated temporary `mongod` instance and verifies all REST endpoints (`/api/health`, `/api/incidents/analyze`, `/api/incidents`, `/api/incidents/stats`, `/api/incidents/:id`, file upload cleanup, validation errors, and Gemini failure handling).

### Sample Outage Scenarios

Three realistic `.log` files are included in `sample-logs/` (and also available as quick-load buttons on the **Log Analyzer** page):
1. `sample-logs/scenario-1-db-pool-exhaustion.log` — SQLAlchemy `QueuePool` exhaustion & Nginx 504 timeouts.
2. `sample-logs/scenario-2-deployment-regression.log` — Release `v2.14.0` deployment followed by `KeyError: 'tax_region_code'` 500 spikes.
3. `sample-logs/scenario-3-network-connectivity.log` — Upstream `ETIMEDOUT`, `EHOSTUNREACH`, `ENOTFOUND`, `ECONNREFUSED`, and 502/504 gateway errors.
