const MONTHS = {
  Jan: '01',
  Feb: '02',
  Mar: '03',
  Apr: '04',
  May: '05',
  Jun: '06',
  Jul: '07',
  Aug: '08',
  Sep: '09',
  Oct: '10',
  Nov: '11',
  Dec: '12',
};

const LEVEL_MAP = {
  CRITICAL: 'CRITICAL',
  CRIT: 'CRITICAL',
  FATAL: 'CRITICAL',
  EMERG: 'CRITICAL',
  ALERT: 'CRITICAL',
  PANIC: 'CRITICAL',
  ERROR: 'ERROR',
  ERR: 'ERROR',
  SEVERE: 'ERROR',
  EXCEPTION: 'ERROR',
  WARN: 'WARN',
  WARNING: 'WARN',
  INFO: 'INFO',
  NOTICE: 'INFO',
  DEBUG: 'DEBUG',
  TRACE: 'DEBUG',
};

function normalizeLevel(rawLevel) {
  if (!rawLevel) return null;
  const upper = String(rawLevel).trim().toUpperCase();
  return LEVEL_MAP[upper] || null;
}

function inferLevelFromMessage(message, statusCode = null) {
  if (typeof statusCode === 'number') {
    if (statusCode >= 500) return 'ERROR';
    if (statusCode >= 400) return 'WARN';
    if (statusCode >= 100) return 'INFO';
  }
  const text = message || '';
  if (/\b(FATAL|CRITICAL|PANIC|OOMKilled|OutOfMemoryError|SIGKILL)\b/i.test(text)) {
    return 'CRITICAL';
  }
  if (
    /\b(ERROR|Exception|Traceback|TimeoutError|OperationalError|ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|502 Bad Gateway|504 Gateway Time-out|503 Service Unavailable|failed|failure)\b/i.test(
      text
    )
  ) {
    return 'ERROR';
  }
  if (/\b(WARN|WARNING|retrying|retry|degraded|slow query|threshold exceeded|deprecated)\b/i.test(text)) {
    return 'WARN';
  }
  if (/\b(DEBUG|TRACE)\b/i.test(text)) {
    return 'DEBUG';
  }
  if (/\b(INFO|started|listening|connected|deployed|deployment|completed|healthy)\b/i.test(text)) {
    return 'INFO';
  }
  return 'UNKNOWN';
}

function toIsoTimestamp(raw) {
  if (!raw) return null;
  let cleaned = String(raw).trim();

  // Nginx error format: 2026/12/02 10:40:01
  if (/^\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}:\d{2}/.test(cleaned)) {
    cleaned = cleaned.replace(/\//g, '-').replace(' ', 'T') + 'Z';
  }

  // Nginx access format: 02/Dec/2026:10:40:01 +0000
  const nginxAccessMatch = cleaned.match(
    /^(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}:\d{2}:\d{2})\s*([+-]\d{4})?$/
  );
  if (nginxAccessMatch) {
    const [, day, mon, year, time, tz] = nginxAccessMatch;
    const monthNum = MONTHS[mon];
    if (monthNum) {
      const tzFormatted = tz ? `${tz.slice(0, 3)}:${tz.slice(3)}` : 'Z';
      cleaned = `${year}-${monthNum}-${day}T${time}${tzFormatted}`;
    }
  }

  // Python/App format: 2026-12-02 10:40:01,123 or 2026-12-02 10:40:01.123
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}(?:[.,]\d+)?/.test(cleaned)) {
    cleaned = cleaned.replace(' ', 'T').replace(',', '.');
    if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(cleaned)) {
      cleaned += 'Z';
    }
  }

  // ISO without timezone: 2026-12-02T10:40:01(.123)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(cleaned)) {
    cleaned += 'Z';
  }

  const parsed = Date.parse(cleaned);
  if (Number.isNaN(parsed)) {
    return null;
  }
  return new Date(parsed).toISOString();
}

function isStackTraceContinuation(line) {
  if (!line) return false;
  return (
    /^\s+at\s+/.test(line) ||
    /^\s+File\s+".+",\s+line\s+\d+/.test(line) ||
    /^\s+\.\.\.\s+\d+\s+more/.test(line) ||
    /^\s*Caused by:\s+/.test(line) ||
    /^\s{2,}\S+/.test(line) ||
    /^[A-Za-z_][A-Za-z0-9_.]*(Error|Exception|Warning|Panic|Fault)(:|\s*$)/.test(line.trim()) ||
    /^Traceback \(most recent call last\):/.test(line.trim())
  );
}

/**
 * Parse a single raw log line into structured fields.
 * Supports JSON logs, Nginx error & access logs, standard ISO/bracketed app logs,
 * Python logging lines, syslog-style lines, and malformed fallback lines.
 */
function parseLogLine(rawLine, lineNumber = 1, defaultService = 'unknown-service') {
  const trimmed = String(rawLine ?? '').trim();
  if (!trimmed) return null;

  // 1. JSON structured log line
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const obj = JSON.parse(trimmed);
      const timestamp = toIsoTimestamp(obj.timestamp || obj.time || obj.ts || obj['@timestamp']);
      const level =
        normalizeLevel(obj.level || obj.severity || obj.lvl) ||
        inferLevelFromMessage(obj.message || obj.msg || obj.error || trimmed, Number(obj.status));
      const service = obj.service || obj.app || obj.logger || obj.component || defaultService;
      const message = obj.message || obj.msg || obj.error || JSON.stringify(obj);
      return {
        lineNumber,
        raw: rawLine,
        timestamp,
        level,
        service: String(service),
        message: String(message),
        format: 'json',
      };
    } catch {
      // Fall through to text parsers if JSON is malformed
    }
  }

  // 2. Nginx error log:
  // 2026/12/02 10:40:01 [error] 1234#1234: *5678 upstream timed out...
  const nginxErrorMatch = trimmed.match(
    /^(\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}:\d{2})\s+\[([a-zA-Z]+)\]\s+\d+#\d+:\s*(?:\*\d+\s+)?(.+)$/
  );
  if (nginxErrorMatch) {
    const [, ts, lvl, msg] = nginxErrorMatch;
    return {
      lineNumber,
      raw: rawLine,
      timestamp: toIsoTimestamp(ts),
      level: normalizeLevel(lvl) || inferLevelFromMessage(msg),
      service: 'nginx',
      message: msg.trim(),
      format: 'nginx-error',
    };
  }

  // 3. Nginx / Apache combined access log:
  // 10.0.0.12 - - [02/Dec/2026:10:40:01 +0000] "POST /api/pay HTTP/1.1" 502 157 "-" "curl/8.0"
  const nginxAccessMatch = trimmed.match(
    /^(\S+)\s+\S+\s+\S+\s+\[([^\]]+)\]\s+"([^"]+)"\s+(\d{3})\s+(\d+|-)(.*)$/
  );
  if (nginxAccessMatch) {
    const [, ip, ts, request, statusStr, bytes, tail] = nginxAccessMatch;
    const status = Number(statusStr);
    const level = inferLevelFromMessage(request, status);
    const message = `${request} -> HTTP ${status} (${bytes}B) from ${ip}${tail ? ` ${tail.trim()}` : ''}`.trim();
    return {
      lineNumber,
      raw: rawLine,
      timestamp: toIsoTimestamp(ts),
      level,
      service: 'nginx-access',
      message,
      format: 'nginx-access',
    };
  }

  // 4. Standard ISO / App / Python log lines:
  // Examples:
  // [2026-12-02T10:40:01.123Z] [ERROR] [payment-service] Message...
  // 2026-12-02T10:40:01Z ERROR payment-service: Message...
  // 2026-12-02 10:40:01,123 - auth-service - ERROR - Message...
  const tsMatch = trimmed.match(
    /^\[?(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\]?\s*[-|:]?\s*(.+)$/
  );
  if (tsMatch) {
    const [, rawTs, rest] = tsMatch;
    const timestamp = toIsoTimestamp(rawTs);
    let working = rest.trim();

    let level = null;
    let service = defaultService;

    // Try: [LEVEL] [service] message  OR  LEVEL [service] message  OR  LEVEL - service - message
    const bracketPattern = working.match(
      /^\[?([A-Za-z]+)\]?\s*(?:-|::|:)?\s*\[([A-Za-z0-9_.:/-]+)\]\s*(?:-|::|:)?\s*(.+)$/
    );
    const dashPattern = working.match(
      /^([A-Za-z0-9_.:/-]+)\s+-\s+([A-Za-z]+)\s+-\s+(.+)$/
    );
    const levelThenServiceColon = working.match(
      /^\[?([A-Za-z]+)\]?\s+([A-Za-z0-9_.-]+):\s+(.+)$/
    );
    const levelOnlyPattern = working.match(/^\[?([A-Za-z]+)\]?(?:\s*[-:|]\s*|\s+)(.+)$/);

    if (bracketPattern && normalizeLevel(bracketPattern[1])) {
      level = normalizeLevel(bracketPattern[1]);
      service = bracketPattern[2];
      working = bracketPattern[3];
    } else if (dashPattern && normalizeLevel(dashPattern[2])) {
      service = dashPattern[1];
      level = normalizeLevel(dashPattern[2]);
      working = dashPattern[3];
    } else if (levelThenServiceColon && normalizeLevel(levelThenServiceColon[1])) {
      level = normalizeLevel(levelThenServiceColon[1]);
      service = levelThenServiceColon[2];
      working = levelThenServiceColon[3];
    } else if (levelOnlyPattern && normalizeLevel(levelOnlyPattern[1])) {
      level = normalizeLevel(levelOnlyPattern[1]);
      working = levelOnlyPattern[2];
    }

    if (!level) {
      level = inferLevelFromMessage(working);
    }

    return {
      lineNumber,
      raw: rawLine,
      timestamp,
      level,
      service,
      message: working.trim(),
      format: 'standard',
    };
  }

  // 5. Syslog-style without year: Dec 02 10:40:01 host service[123]: message
  const syslogMatch = trimmed.match(
    /^([A-Za-z]{3}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})\s+\S+\s+([A-Za-z0-9_.-]+)(?:\[\d+\])?:\s+(.+)$/
  );
  if (syslogMatch) {
    const [, rawTs, svc, msg] = syslogMatch;
    const year = new Date().getUTCFullYear();
    const parsed = Date.parse(`${rawTs} ${year} UTC`);
    return {
      lineNumber,
      raw: rawLine,
      timestamp: Number.isNaN(parsed) ? null : new Date(parsed).toISOString(),
      level: inferLevelFromMessage(msg),
      service: svc,
      message: msg.trim(),
      format: 'syslog',
    };
  }

  // 6. Malformed or unstructured line fallback
  return {
    lineNumber,
    raw: rawLine,
    timestamp: null,
    level: inferLevelFromMessage(trimmed),
    service: defaultService,
    message: trimmed,
    format: 'unstructured',
  };
}

/**
 * Parse raw log text into structured entries, grouping multi-line stack traces
 * (Python tracebacks, JS/Java stack frames) with their parent log entry.
 */
function parseLogs(rawText, defaultService = 'unknown-service') {
  if (typeof rawText !== 'string') {
    return { entries: [], rawLineCount: 0 };
  }

  const allLines = rawText.split(/\r?\n/);
  const nonEmptyLines = [];
  for (let i = 0; i < allLines.length; i += 1) {
    if (allLines[i].trim().length > 0) {
      nonEmptyLines.push({ text: allLines[i], lineNumber: i + 1 });
    }
  }

  const entries = [];
  let inPythonTraceback = false;

  for (const { text, lineNumber } of nonEmptyLines) {
    const trimmed = text.trim();
    const parsedLine = parseLogLine(text, lineNumber, defaultService);

    // Detect start of a Python traceback block
    if (/^Traceback \(most recent call last\):/.test(trimmed)) {
      inPythonTraceback = true;
      const lastEntry = entries[entries.length - 1];
      // Attach to immediately preceding ERROR/CRITICAL entry if it has no trace yet, or create one
      if (lastEntry && !lastEntry.timestamp && lastEntry.format === 'unstructured') {
        lastEntry.stackTraceLines.push(trimmed);
      } else if (
        lastEntry &&
        (lastEntry.level === 'ERROR' || lastEntry.level === 'CRITICAL') &&
        lastEntry.stackTraceLines.length === 0
      ) {
        lastEntry.stackTraceLines.push(trimmed);
      } else {
        entries.push({
          ...parsedLine,
          level: 'ERROR',
          format: 'python-traceback',
          stackTraceLines: [trimmed],
        });
      }
      continue;
    }

    // Continuation of Python traceback
    if (inPythonTraceback) {
      const lastEntry = entries[entries.length - 1];
      if (/^\s+/.test(text) && lastEntry) {
        lastEntry.stackTraceLines.push(text.trimEnd());
        continue;
      }
      // Final exception line of Python traceback (e.g. "sqlalchemy.exc.TimeoutError: ...")
      if (
        lastEntry &&
        !parsedLine.timestamp &&
        /^[A-Za-z_][A-Za-z0-9_.]*(Error|Exception|Exit|Interrupt|Warning)(:|\s*$)/.test(trimmed)
      ) {
        lastEntry.stackTraceLines.push(trimmed);
        lastEntry.level = lastEntry.level === 'CRITICAL' ? 'CRITICAL' : 'ERROR';
        if (lastEntry.format === 'python-traceback' || lastEntry.message.startsWith('Traceback')) {
          lastEntry.message = trimmed;
        } else {
          lastEntry.message = `${lastEntry.message} | ${trimmed}`;
        }
        inPythonTraceback = false;
        continue;
      }
      inPythonTraceback = false;
    }

    // Continuation of JS/Java stack trace (e.g. "    at ...", "Caused by: ...")
    if (entries.length > 0 && !parsedLine.timestamp && isStackTraceContinuation(text)) {
      const lastEntry = entries[entries.length - 1];
      lastEntry.stackTraceLines.push(text.trimEnd());
      if (lastEntry.level === 'INFO' || lastEntry.level === 'UNKNOWN') {
        lastEntry.level = 'ERROR';
      }
      continue;
    }

    entries.push({
      ...parsedLine,
      stackTraceLines: [],
    });
  }

  return {
    entries,
    rawLineCount: nonEmptyLines.length,
  };
}

module.exports = {
  parseLogLine,
  parseLogs,
  normalizeLevel,
  inferLevelFromMessage,
  toIsoTimestamp,
};
