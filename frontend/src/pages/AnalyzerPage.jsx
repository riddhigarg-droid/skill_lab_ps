import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  FileUp,
  Loader2,
  Play,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { analyzePastedLogs, analyzeUploadedLogFile } from '../services/api';
import { SAMPLE_SCENARIOS } from '../utils/sampleScenarios';

const ALLOWED_EXTENSIONS = ['.log', '.txt'];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export default function AnalyzerPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [serviceName, setServiceName] = useState('checkout-api');
  const [incidentName, setIncidentName] = useState('');
  const [timeWindow, setTimeWindow] = useState('all');
  const [rawLogs, setRawLogs] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [loading, setLoading] = useState(false);

  const lineCount = rawLogs ? rawLogs.split(/\r?\n/).filter((l) => l.trim().length > 0).length : 0;

  function validateAndSelectFile(file) {
    setValidationError('');
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const validExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!validExt) {
      clearFile();
      setValidationError('Unsupported file format. Please upload a .log or .txt file.');
      return;
    }

    if (file.size === 0) {
      clearFile();
      setValidationError('The selected file is empty.');
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      clearFile();
      setValidationError('File exceeds the 5MB upload limit.');
      return;
    }

    setSelectedFile(file);
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0];
    validateAndSelectFile(file);
  }

  function handleDragEnter(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!loading) {
      setIsDragging(true);
    }
  }

  function handleDragOver(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!loading && !isDragging) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setIsDragging(false);
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (loading) return;

    const droppedFiles = event.dataTransfer?.files;
    if (!droppedFiles || droppedFiles.length === 0) return;

    validateAndSelectFile(droppedFiles[0]);
  }

  function clearFile() {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function loadScenario(scenario) {
    setValidationError('');
    clearFile();
    setServiceName(scenario.serviceName);
    setIncidentName(scenario.label);
    setRawLogs(scenario.logs);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setValidationError('');

    if (!serviceName.trim()) {
      setValidationError('Please provide a service name.');
      return;
    }

    if (!selectedFile && !rawLogs.trim()) {
      setValidationError('Please paste raw logs or upload a .log/.txt file before analyzing.');
      return;
    }

    setLoading(true);
    try {
      const response = selectedFile
        ? await analyzeUploadedLogFile({
            file: selectedFile,
            serviceName: serviceName.trim(),
            timeWindow,
            incidentName: incidentName.trim(),
          })
        : await analyzePastedLogs({
            rawLogs,
            serviceName: serviceName.trim(),
            timeWindow,
            incidentName: incidentName.trim(),
          });

      navigate(`/incidents/${response.incident._id}`);
    } catch (err) {
      const apiMsg =
        err.response?.data?.error ||
        err.message ||
        'An unexpected error occurred while analyzing logs.';
      setValidationError(apiMsg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-100">
            Analyze Incident Logs
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Logs are parsed, deduplicated, and compressed locally before sending summarized patterns
            to Gemini AI via LangChain.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-[#232c3d] bg-[#111827] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
            <Sparkles className="h-4 w-4 text-sky-400" />
            Load Planted Test Scenario into Log Input:
          </div>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_SCENARIOS.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => loadScenario(sc)}
                className="rounded-md border border-[#334155] bg-[#151c28] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/50 hover:text-sky-300 transition-colors"
              >
                {sc.shortTitle}
              </button>
            ))}
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-xl border border-[#232c3d] bg-[#111827] p-5 sm:p-6"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="serviceName" className="block text-xs font-medium uppercase tracking-wider text-slate-400">
              Service Name *
            </label>
            <input
              id="serviceName"
              type="text"
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              placeholder="e.g. payment-api, nginx-edge"
              className="mt-1.5 w-full rounded-lg border border-[#334155] bg-[#0b0f17] px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="timeWindow" className="block text-xs font-medium uppercase tracking-wider text-slate-400">
              Time Window
            </label>
            <select
              id="timeWindow"
              value={timeWindow}
              onChange={(e) => setTimeWindow(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#334155] bg-[#0b0f17] px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="all">All logs in input</option>
              <option value="15m">Last 15 minutes (relative to latest log)</option>
              <option value="1h">Last 1 hour</option>
              <option value="6h">Last 6 hours</option>
              <option value="24h">Last 24 hours</option>
            </select>
          </div>

          <div>
            <label htmlFor="incidentName" className="block text-xs font-medium uppercase tracking-wider text-slate-400">
              Incident Label (Optional)
            </label>
            <input
              id="incidentName"
              type="text"
              value={incidentName}
              onChange={(e) => setIncidentName(e.target.value)}
              placeholder="Auto-generated if left blank"
              className="mt-1.5 w-full rounded-lg border border-[#334155] bg-[#0b0f17] px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="rawLogs" className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Raw Application / Server Logs
            </label>
            <span className="font-mono text-xs text-slate-400">
              {selectedFile ? `Using uploaded file: ${selectedFile.name}` : `${lineCount} non-empty lines`}
            </span>
          </div>
          <textarea
            id="rawLogs"
            rows={14}
            value={rawLogs}
            disabled={Boolean(selectedFile)}
            onChange={(e) => {
              setValidationError('');
              setRawLogs(e.target.value);
            }}
            placeholder="Paste Nginx logs, Python tracebacks, JSON logs, or application stdout logs here..."
            className="w-full rounded-lg border border-[#334155] bg-[#0b0f17] p-3.5 font-mono text-xs leading-relaxed text-slate-200 placeholder-slate-600 focus:border-sky-500 focus:outline-none disabled:opacity-50"
          />
        </div>

        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-lg border-2 border-dashed p-5 transition-colors ${
            isDragging
              ? 'border-sky-400 bg-sky-500/10'
              : 'border-[#334155] bg-[#0b0f17]/70 hover:border-[#475569]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".log,.txt,text/plain"
            onChange={handleFileChange}
            className="hidden"
            id="logFileInput"
          />

          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="flex items-center gap-3.5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                  isDragging
                    ? 'border-sky-400/50 bg-sky-500/20 text-sky-300'
                    : 'border-[#334155] bg-[#151c28] text-sky-400'
                }`}
              >
                <FileUp className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                  <label
                    htmlFor="logFileInput"
                    className="cursor-pointer font-medium text-sky-400 hover:text-sky-300 underline underline-offset-2"
                  >
                    Browse a .log or .txt file
                  </label>
                  <span className="text-slate-400">or drag and drop it here</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Max 5MB. Uploaded files are deleted immediately after preprocessing.
                </p>
              </div>
            </div>

            {selectedFile && (
              <div className="flex items-center gap-2 rounded-md border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-300">
                <span>
                  {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
                </span>
                <button
                  type="button"
                  onClick={clearFile}
                  className="text-slate-400 hover:text-red-400"
                  title="Remove uploaded file"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-60 transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Preprocessing &amp; Analyzing...
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                Analyze Incident
              </>
            )}
          </button>
        </div>

        {validationError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}
      </form>
    </div>
  );
}
