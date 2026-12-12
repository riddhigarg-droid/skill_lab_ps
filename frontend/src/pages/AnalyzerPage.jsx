import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileUp, Loader2, Trash2 } from 'lucide-react';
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

  function clearFile() {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function validateAndSelectFile(file) {
    setValidationError('');
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const validExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!validExt) {
      clearFile();
      setValidationError('unsupported file format. only .log and .txt files are allowed.');
      return;
    }

    if (file.size === 0) {
      clearFile();
      setValidationError('selected file is empty.');
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      clearFile();
      setValidationError('file exceeds the 5MB upload limit.');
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
    if (!loading) setIsDragging(true);
  }

  function handleDragOver(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!loading && !isDragging) setIsDragging(true);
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
      setValidationError('service_name is required.');
      return;
    }

    if (!selectedFile && !rawLogs.trim()) {
      setValidationError('input empty: paste raw logs or drop a .log/.txt file before analyzing.');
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
        'unexpected error occurred while analyzing logs.';
      setValidationError(apiMsg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3.5">
      <div className="py-[6px]">
        <h2 className="text-base font-semibold tracking-tight text-[#e5ece7] sm:text-lg">
          <span className="text-[#a3e635]">$</span> ops --analyze
          <span className="terminal-cursor" aria-hidden="true" />
        </h2>
        <p className="mt-0.5 text-xs text-[#68786d]">
          // logs are parsed, deduplicated, and compressed locally before sending summaries to Gemini
        </p>
      </div>

      {/* Sample Scenarios Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#1f2a22] bg-[#101512] px-4 py-3">
        <span className="text-xs text-[#8a998f]">// load planted test scenario:</span>
        <div className="flex flex-wrap gap-2">
          {SAMPLE_SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => loadScenario(sc)}
              className="rounded-[4px] border border-[#2c3a30] bg-[#0b0f0d] px-2.5 py-1 text-xs text-[#c7d4cb] hover:border-[#a3e635]/60 hover:text-[#a3e635] transition-colors"
            >
              --sample={sc.id}
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-[6px] border border-[#1f2a22] bg-[#101512] p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="serviceName" className="block text-xs text-[#8a998f]">
              service_name <span className="text-[#ff5c5c]">*</span>
            </label>
            <input
              id="serviceName"
              type="text"
              value={serviceName}
              onChange={(e) => setServiceName(e.target.value)}
              placeholder="payment-api"
              className="mt-1.5 w-full rounded-[4px] border border-[#2c3a30] bg-[#090c0a] px-3 py-2 text-xs text-[#e5ece7] placeholder-[#4f5e54] focus:border-[#a3e635] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="timeWindow" className="block text-xs text-[#8a998f]">
              time_window
            </label>
            <select
              id="timeWindow"
              value={timeWindow}
              onChange={(e) => setTimeWindow(e.target.value)}
              className="mt-1.5 w-full rounded-[4px] border border-[#2c3a30] bg-[#090c0a] px-3 py-2 text-xs text-[#e5ece7] focus:border-[#a3e635] focus:outline-none"
            >
              <option value="all">all (full input)</option>
              <option value="15m">15m (from latest timestamp)</option>
              <option value="1h">1h (from latest timestamp)</option>
              <option value="6h">6h (from latest timestamp)</option>
              <option value="24h">24h (from latest timestamp)</option>
            </select>
          </div>

          <div>
            <label htmlFor="incidentName" className="block text-xs text-[#8a998f]">
              incident_label <span className="text-[#68786d]">(optional)</span>
            </label>
            <input
              id="incidentName"
              type="text"
              value={incidentName}
              onChange={(e) => setIncidentName(e.target.value)}
              placeholder="auto-generated if empty"
              className="mt-1.5 w-full rounded-[4px] border border-[#2c3a30] bg-[#090c0a] px-3 py-2 text-xs text-[#e5ece7] placeholder-[#4f5e54] focus:border-[#a3e635] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <label htmlFor="rawLogs" className="text-[#8a998f]">
              stdin / raw_logs
            </label>
            <span className="text-[#68786d]">
              {selectedFile ? `file=${selectedFile.name}` : `lines_in=${lineCount}`}
            </span>
          </div>
          <textarea
            id="rawLogs"
            rows={13}
            value={rawLogs}
            disabled={Boolean(selectedFile)}
            onChange={(e) => {
              setValidationError('');
              setRawLogs(e.target.value);
            }}
            placeholder="// paste nginx logs, python tracebacks, json logs, or stdout here..."
            className="w-full rounded-[4px] border border-[#2c3a30] bg-[#090c0a] p-3.5 text-xs leading-relaxed text-[#e5ece7] placeholder-[#4f5e54] focus:border-[#a3e635] focus:outline-none disabled:opacity-45"
          />
        </div>

        {/* Drag & Drop Upload Zone */}
        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-[6px] border border-dashed p-4 transition-colors ${
            isDragging
              ? 'border-[#a3e635] bg-[#a3e635]/10'
              : 'border-[#2c3a30] bg-[#0b0f0d] hover:border-[#3d5243]'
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

          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border ${
                  isDragging
                    ? 'border-[#a3e635] bg-[#a3e635]/15 text-[#a3e635]'
                    : 'border-[#2c3a30] bg-[#101512] text-[#a3e635]'
                }`}
              >
                <FileUp className="h-4 w-4" />
              </div>
              <div className="text-xs">
                <div>
                  <label
                    htmlFor="logFileInput"
                    className="cursor-pointer font-medium text-[#a3e635] hover:underline underline-offset-4"
                  >
                    browse .log/.txt
                  </label>{' '}
                  <span className="text-[#8a998f]">or drag &amp; drop file here</span>
                </div>
                <p className="mt-0.5 text-[11px] text-[#68786d]">
                  // max 5MB; temp upload deleted immediately after preprocessing
                </p>
              </div>
            </div>

            {selectedFile && (
              <div className="flex items-center gap-2 rounded-[4px] border border-[#a3e635]/40 bg-[#a3e635]/10 px-2.5 py-1 text-xs text-[#a3e635]">
                <span>
                  {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)}KB)
                </span>
                <button
                  type="button"
                  onClick={clearFile}
                  className="text-[#8a998f] hover:text-[#ff5c5c]"
                  title="Remove uploaded file"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-1">
          <span className="text-[11px] text-[#68786d]">
            // raw logs are never stored in MongoDB
          </span>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-[4px] bg-[#a3e635] px-4 py-2 text-xs font-semibold text-[#090c0a] hover:bg-[#b7f052] disabled:cursor-not-allowed disabled:opacity-60 transition-colors"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                preprocessing &amp; analyzing...
              </>
            ) : (
              <>
                <span>$</span> analyze --incident
              </>
            )}
          </button>
        </div>

        {validationError && (
          <div
            role="alert"
            className="rounded-[4px] border border-[#ff5c5c]/40 bg-[#ff5c5c]/10 px-3.5 py-2.5 text-xs text-[#ff5c5c]"
          >
            [ERR] {validationError}
          </div>
        )}
      </form>
    </div>
  );
}
