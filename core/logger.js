const fs = require('fs');
const { PATHS, ensureDirs } = require('./paths');

const MAX_BUFFER = 1200;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const buffer = [];
let sequence = 0;
let writeCount = 0;

function redact(text) {
  let value = String(text == null ? '' : text);
  const rules = [
    [/(cfut_[A-Za-z0-9_-]+)/g, 'cfut_[redacted]'],
    [/(--token[=\s]+)\S+/gi, '$1[redacted]'],
    [/("?(?:token|secret|password|authorization)"?\s*[:=]\s*"?)[^\s",}]+/gi, '$1[redacted]'],
    [/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[redacted]'],
    [/(password[=:]\s*)\S+/gi, '$1[redacted]']
  ];
  for (const [pattern, replacement] of rules) value = value.replace(pattern, replacement);
  if (value.length > 8000) value = value.slice(0, 8000) + '…';
  return value;
}

function rotateIfNeeded() {
  try {
    if (!fs.existsSync(PATHS.logFile)) return;
    const stat = fs.statSync(PATHS.logFile);
    if (stat.size < MAX_FILE_BYTES) return;
    const previous = `${PATHS.logFile}.1`;
    if (fs.existsSync(previous)) fs.unlinkSync(previous);
    fs.renameSync(PATHS.logFile, previous);
  } catch {}
}

function init() {
  ensureDirs();
  try {
    if (fs.existsSync(PATHS.logFile)) {
      const raw = fs.readFileSync(PATHS.logFile, 'utf8');
      const lines = raw.split('\n').filter(Boolean).slice(-600);
      for (const line of lines) {
        try {
          const entry = JSON.parse(line);
          if (entry && entry.message) buffer.push(normalize(entry));
        } catch {}
      }
      while (buffer.length > MAX_BUFFER) buffer.shift();
    }
  } catch {}
  rotateIfNeeded();
}

function normalize(entry) {
  return {
    id: entry.id || ++sequence,
    ts: entry.ts || new Date().toISOString(),
    level: ['info', 'warn', 'error', 'success'].includes(entry.level) ? entry.level : 'info',
    source: entry.source || 'app',
    message: redact(entry.message)
  };
}

function log(level, source, message) {
  const entry = normalize({
    id: ++sequence,
    ts: new Date().toISOString(),
    level,
    source,
    message
  });
  buffer.push(entry);
  while (buffer.length > MAX_BUFFER) buffer.shift();
  if (level === 'error' || level === 'warn') {
    // Errors remain visible in both the ring buffer and the log file.
  }
  try {
    ensureDirs();
    fs.appendFileSync(PATHS.logFile, JSON.stringify(entry) + '\n');
    writeCount += 1;
    if (writeCount % 250 === 0) rotateIfNeeded();
  } catch {}
  return entry;
}

function recent({ sources = [], levels = [], limit = 300 } = {}) {
  const sourceSet = new Set(sources.filter(Boolean));
  const levelSet = new Set(levels.filter(Boolean));
  const filtered = buffer.filter((entry) => {
    if (sourceSet.size && !sourceSet.has(entry.source)) return false;
    if (levelSet.size && !levelSet.has(entry.level)) return false;
    return true;
  });
  const safeLimit = Math.max(1, Math.min(Number(limit) || 300, 1000));
  return filtered.slice(-safeLimit);
}

function sources() {
  return [...new Set(buffer.map((entry) => entry.source))].sort();
}

module.exports = {
  init,
  log,
  recent,
  sources,
  redact,
  info: (source, message) => log('info', source, message),
  success: (source, message) => log('success', source, message),
  warn: (source, message) => log('warn', source, message),
  error: (source, message) => log('error', source, message)
};
