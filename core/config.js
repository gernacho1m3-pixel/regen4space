const fs = require('fs');
const path = require('path');
const { PATHS, ensureDirs } = require('./paths');

const LANGUAGE_VALUES = ['en', 'id'];
const ACCESS_MODES = ['local', 'tunnel'];

function defaults() {
  return {
    version: 1,
    auth: {
      username: '',
      passwordHash: '',
      createdAt: 0,
      updatedAt: 0
    },
    appearance: {
      language: 'en',
      accent: '#A3E635',
      panel: '#18181B',
      background: '#09090B',
      blur: 8
    },
    server: {
      host: '0.0.0.0',
      port: 8787,
      accessMode: 'local',
      tunnelAutoStart: true
    },
    tunnel: {
      token: '',
      hostname: '',
      tunnelName: '',
      useConfig: false
    }
  };
}

function merge(base, extra) {
  if (!extra || typeof extra !== 'object') return base;
  const out = Array.isArray(base) ? base.slice() : { ...base };
  for (const [key, value] of Object.entries(extra)) {
    if (value && typeof value === 'object' && !Array.isArray(value) &&
        base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) {
      out[key] = merge(base[key], value);
    } else if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

function loadSettings() {
  ensureDirs();
  const fallback = defaults();
  let settings = fallback;
  if (fs.existsSync(PATHS.settingsFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(PATHS.settingsFile, 'utf8'));
      settings = merge(fallback, parsed);
    } catch {
      settings = fallback;
    }
  } else {
    saveSettings(fallback);
  }
  return settings;
}

function saveSettings(settings) {
  ensureDirs();
  const tmp = `${PATHS.settingsFile}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, PATHS.settingsFile);
  try { fs.chmodSync(PATHS.settingsFile, 0o600); } catch {}
  return settings;
}

function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

function isHost(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  if (value === 'localhost') return true;
  if (value === '::' || value === '::1') return true;
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(value) &&
    value.split('.').every((part) => Number(part) >= 0 && Number(part) <= 255);
}

function isHostname(value) {
  if (typeof value !== 'string' || value.length > 253) return false;
  if (value === '') return true;
  return /^(?=.{1,253}$)([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/.test(value) ||
    value === 'localhost';
}

function isUsername(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}$/.test(value);
}

function validateUpdate(patch, current) {
  const errors = {};
  const next = merge(current, patch);

  if (patch.appearance) {
    const a = patch.appearance;
    if (a.language !== undefined && !LANGUAGE_VALUES.includes(a.language)) {
      errors.language = 'Unsupported language.';
    }
    for (const key of ['accent', 'panel', 'background']) {
      if (a[key] !== undefined && !isHexColor(a[key])) {
        errors[key] = 'Expected a six-digit hex color.';
      }
    }
    if (a.blur !== undefined) {
      const blur = Number(a.blur);
      if (!Number.isInteger(blur) || blur < 0 || blur > 24) {
        errors.blur = 'Blur must be between 0 and 24.';
      }
    }
  }

  if (patch.server) {
    const s = patch.server;
    if (s.host !== undefined && !isHost(s.host)) errors.host = 'Unsupported bind address.';
    if (s.port !== undefined) {
      const port = Number(s.port);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) {
        errors.port = 'Port must be between 1024 and 65535.';
      }
    }
    if (s.accessMode !== undefined && !ACCESS_MODES.includes(s.accessMode)) {
      errors.accessMode = 'Unsupported access mode.';
    }
    if (s.tunnelAutoStart !== undefined && typeof s.tunnelAutoStart !== 'boolean') {
      errors.tunnelAutoStart = 'Expected a boolean.';
    }
  }

  if (patch.tunnel) {
    const t = patch.tunnel;
    if (t.hostname !== undefined && !isHostname(t.hostname)) {
      errors.hostname = 'Enter a valid public hostname.';
    }
    if (t.token !== undefined && (typeof t.token !== 'string' || t.token.length > 4096)) {
      errors.token = 'Invalid tunnel token.';
    }
    if (t.tunnelName !== undefined && (typeof t.tunnelName !== 'string' || t.tunnelName.length > 128 || /[\s]/.test(t.tunnelName))) {
      errors.tunnelName = 'Tunnel name cannot contain spaces.';
    }
    if (t.useConfig !== undefined && typeof t.useConfig !== 'boolean') {
      errors.useConfig = 'Expected a boolean.';
    }
  }

  return { ok: Object.keys(errors).length === 0, errors, next };
}

function updateSettings(patch) {
  const current = loadSettings();
  const result = validateUpdate(patch, current);
  if (!result.ok) {
    const error = new Error('Invalid settings.');
    error.status = 400;
    error.fields = result.errors;
    throw error;
  }
  return saveSettings(result.next);
}

function safeSettings(settings = loadSettings()) {
  return {
    user: { username: settings.auth.username || '' },
    appearance: { ...settings.appearance },
    server: { ...settings.server },
    tunnel: {
      hasToken: Boolean(settings.tunnel.token),
      hostname: settings.tunnel.hostname || '',
      tunnelName: settings.tunnel.tunnelName || '',
      useConfig: Boolean(settings.tunnel.useConfig)
    },
    paths: {
      project: PATHS.root,
      home: PATHS.home,
      data: PATHS.dataDir,
      logs: PATHS.logsDir,
      apps: PATHS.appsDir
    }
  };
}

module.exports = {
  defaults,
  loadSettings,
  saveSettings,
  updateSettings,
  safeSettings,
  isHexColor,
  isUsername,
  LANGUAGE_VALUES,
  ACCESS_MODES,
  settingsPath: () => path.relative(PATHS.root, PATHS.settingsFile)
};
