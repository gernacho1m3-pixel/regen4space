const crypto = require('crypto');
const fs = require('fs');
const { promisify } = require('util');
const { PATHS, ensureDirs } = require('./paths');
const { loadSettings, saveSettings, isUsername } = require('./config');

const scrypt = promisify(crypto.scrypt);
const COOKIE_NAME = 'r4_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const sessions = new Map();

function sessionHash(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function loadSessions() {
  try {
    if (!fs.existsSync(PATHS.sessionsFile)) return;
    const parsed = JSON.parse(fs.readFileSync(PATHS.sessionsFile, 'utf8'));
    const now = Date.now();
    for (const [hash, value] of Object.entries(parsed.sessions || {})) {
      if (value && value.expires > now) sessions.set(hash, value);
    }
  } catch {}
}

function persistSessions() {
  try {
    ensureDirs();
    const data = { sessions: Object.fromEntries(sessions) };
    const tmp = `${PATHS.sessionsFile}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(tmp, PATHS.sessionsFile);
    try { fs.chmodSync(PATHS.sessionsFile, 0o600); } catch {}
  } catch {}
}

function pruneSessions() {
  const now = Date.now();
  let changed = false;
  for (const [hash, value] of sessions) {
    if (!value || value.expires <= now) {
      sessions.delete(hash);
      changed = true;
    }
  }
  if (changed) persistSessions();
}

loadSessions();
pruneSessions();
setInterval(pruneSessions, 60 * 60 * 1000).unref();

function setupRequired() {
  const settings = loadSettings();
  return !settings.auth.username || !settings.auth.passwordHash;
}

function validatePassword(password) {
  if (typeof password !== 'string') return 'Password is required.';
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 256) return 'Password is too long.';
  return null;
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 64, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifyPassword(password, stored) {
  try {
    const [scheme, n, r, p, saltB64, keyB64] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(keyB64, 'base64');
    const key = await scrypt(password, salt, expected.length, {
      N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem
    });
    return key.length === expected.length && crypto.timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

async function createAccount(username, password) {
  if (!setupRequired()) {
    const error = new Error('Account already exists.');
    error.status = 409;
    throw error;
  }
  if (!isUsername(username)) {
    const error = new Error('Username must be 3-32 characters and use letters, numbers, dot, dash or underscore.');
    error.status = 400;
    error.field = 'username';
    throw error;
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    const error = new Error(passwordError);
    error.status = 400;
    error.field = 'password';
    throw error;
  }
  const settings = loadSettings();
  const now = Date.now();
  settings.auth.username = username;
  settings.auth.passwordHash = await hashPassword(password);
  settings.auth.createdAt = now;
  settings.auth.updatedAt = now;
  saveSettings(settings);
  return { username };
}

async function verifyCredentials(username, password) {
  const settings = loadSettings();
  if (!settings.auth.username || !settings.auth.passwordHash) return false;
  const usernameMatches = typeof username === 'string' &&
    username.length === settings.auth.username.length &&
    crypto.timingSafeEqual(Buffer.from(username), Buffer.from(settings.auth.username));
  const passwordMatches = await verifyPassword(String(password || ''), settings.auth.passwordHash);
  return usernameMatches && passwordMatches;
}

function createSession() {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  sessions.set(sessionHash(token), { created: now, expires: now + SESSION_TTL_MS });
  persistSessions();
  return token;
}

function verifySession(token) {
  if (!token) return null;
  const hash = sessionHash(token);
  const value = sessions.get(hash);
  if (!value) return null;
  if (value.expires <= Date.now()) {
    sessions.delete(hash);
    persistSessions();
    return null;
  }
  return { hash, ...value };
}

function destroySession(token) {
  if (!token) return;
  if (sessions.delete(sessionHash(token))) persistSessions();
}

function clearSessions() {
  sessions.clear();
  persistSessions();
}

async function changeUsername(currentPassword, newUsername) {
  const settings = loadSettings();
  if (!(await verifyPassword(String(currentPassword || ''), settings.auth.passwordHash))) {
    const error = new Error('Current password is incorrect.');
    error.status = 403;
    error.field = 'currentPassword';
    throw error;
  }
  if (!isUsername(newUsername)) {
    const error = new Error('Username must be 3-32 characters and use letters, numbers, dot, dash or underscore.');
    error.status = 400;
    error.field = 'username';
    throw error;
  }
  settings.auth.username = newUsername;
  settings.auth.updatedAt = Date.now();
  saveSettings(settings);
  return { username: newUsername };
}

async function changePassword(currentPassword, newPassword) {
  const settings = loadSettings();
  if (!(await verifyPassword(String(currentPassword || ''), settings.auth.passwordHash))) {
    const error = new Error('Current password is incorrect.');
    error.status = 403;
    error.field = 'currentPassword';
    throw error;
  }
  const passwordError = validatePassword(newPassword);
  if (passwordError) {
    const error = new Error(passwordError);
    error.status = 400;
    error.field = 'newPassword';
    throw error;
  }
  if (await verifyPassword(newPassword, settings.auth.passwordHash)) {
    const error = new Error('New password must be different from the current password.');
    error.status = 400;
    error.field = 'newPassword';
    throw error;
  }
  settings.auth.passwordHash = await hashPassword(newPassword);
  settings.auth.updatedAt = Date.now();
  saveSettings(settings);
  clearSessions();
}

function cookieOptions(req) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(secure),
    path: '/',
    maxAge: SESSION_TTL_MS
  };
}

function parseCookies(header = '') {
  const result = {};
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) result[key] = decodeURIComponent(value);
  }
  return result;
}

module.exports = {
  COOKIE_NAME,
  SESSION_TTL_MS,
  setupRequired,
  createAccount,
  verifyCredentials,
  createSession,
  verifySession,
  destroySession,
  clearSessions,
  changeUsername,
  changePassword,
  validatePassword,
  hashPassword,
  verifyPassword,
  cookieOptions,
  parseCookies
};
