const os = require('os');
const path = require('path');
const { loadSettings } = require('./config');
const { commandExists, runStreaming, killTree } = require('./exec');
const logger = require('./logger');

let child = null;
let state = {
  status: 'stopped',
  error: null,
  startedAt: null,
  readyAt: null,
  pid: null,
  logTail: [],
  exitCode: null
};

function configured(settings = loadSettings()) {
  return Boolean(settings.tunnel.token || settings.tunnel.tunnelName || settings.tunnel.useConfig);
}

function pushLog(line) {
  const text = logger.redact(String(line).replace(/\r/g, '').trim());
  if (!text) return;
  for (const part of text.split('\n')) {
    if (!part.trim()) continue;
    state.logTail.push(part.slice(0, 1000));
    if (state.logTail.length > 80) state.logTail.shift();
    if (/Registered tunnel connection|Connection .* registered|Registered tunnel connection/i.test(part)) {
      state.status = 'running';
      state.readyAt = new Date().toISOString();
    }
  }
  logger.info('tunnel', text);
}

function status() {
  const settings = loadSettings();
  if (!commandExists('cloudflared')) {
    return {
      installed: false,
      running: false,
      status: 'not-installed',
      configured: configured(settings),
      hostname: settings.tunnel.hostname || null,
      error: 'cloudflared is not installed.',
      logTail: state.logTail.slice(-20)
    };
  }
  if (!configured(settings)) {
    return {
      installed: true,
      running: false,
      status: 'not-configured',
      configured: false,
      hostname: settings.tunnel.hostname || null,
      error: 'Add a Cloudflare Tunnel token or tunnel name in Settings, then start the tunnel.',
      logTail: state.logTail.slice(-20)
    };
  }
  const alive = Boolean(child && child.exitCode === null && !child.killed);
  return {
    installed: true,
    running: alive && state.status !== 'error',
    status: alive ? state.status : state.status === 'error' ? 'error' : 'stopped',
    configured: true,
    hostname: settings.tunnel.hostname || null,
    pid: alive ? child.pid : state.pid,
    startedAt: state.startedAt,
    readyAt: state.readyAt,
    error: state.error,
    exitCode: state.exitCode,
    logTail: state.logTail.slice(-30)
  };
}

function buildCommand(settings) {
  const args = ['tunnel', '--no-autoupdate'];
  if (settings.tunnel.useConfig && !settings.tunnel.token) {
    args.push('--config', path.join(os.homedir(), '.cloudflared', 'config.yml'));
  }
  args.push('run');
  if (settings.tunnel.token) {
    args.push('--token', settings.tunnel.token);
  } else if (settings.tunnel.tunnelName) {
    args.push(settings.tunnel.tunnelName);
  }
  return args;
}

async function start() {
  const settings = loadSettings();
  if (!commandExists('cloudflared')) {
    const error = new Error('cloudflared is not installed. Install the Cloudflare Tunnel client first.');
    error.status = 503;
    throw error;
  }
  if (!configured(settings)) {
    const error = new Error('Cloudflare Tunnel is not configured. Add a token or tunnel name in Settings.');
    error.status = 400;
    throw error;
  }
  if (child && child.exitCode === null) return status();

  state = {
    ...state,
    status: 'starting',
    error: null,
    startedAt: new Date().toISOString(),
    readyAt: null,
    logTail: [],
    exitCode: null
  };
  logger.info('tunnel', 'Starting Cloudflare Tunnel…');
  const args = buildCommand(settings);
  try {
    child = runStreaming('cloudflared', args, { shell: process.platform === 'win32' });
  } catch (error) {
    state.status = 'error';
    state.error = error.message;
    logger.error('tunnel', error.message);
    throw Object.assign(new Error(error.message), { status: 500 });
  }
  state.pid = child.pid;
  child.stdout?.on('data', (chunk) => pushLog(chunk.toString()));
  child.stderr?.on('data', (chunk) => pushLog(chunk.toString()));
  child.on('error', (error) => {
    state.status = 'error';
    state.error = error.message;
    logger.error('tunnel', `Tunnel error: ${error.message}`);
  });
  child.on('exit', (code, signal) => {
    state.exitCode = code;
    const expected = state.status === 'stopped';
    if (!expected) {
      state.status = 'error';
      state.error = `cloudflared exited with code ${code}${signal ? ` (${signal})` : ''}. ${state.logTail.slice(-3).join(' ')}`.trim();
      logger.error('tunnel', state.error);
    }
    child = null;
  });

  const startedAt = Date.now();
  while (Date.now() - startedAt < 15000) {
    if (state.status === 'running') {
      logger.success('tunnel', `Cloudflare Tunnel connected${settings.tunnel.hostname ? `: ${settings.tunnel.hostname}` : ''}.`);
      return status();
    }
    if (!child || child.exitCode !== null) {
      const error = state.error || 'Cloudflare Tunnel exited during startup.';
      throw Object.assign(new Error(error), { status: 502 });
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  state.status = child && child.exitCode === null ? 'running' : 'error';
  if (state.status === 'running') {
    logger.info('tunnel', 'Cloudflare Tunnel process is running. Waiting for connection confirmation in the logs.');
  }
  return status();
}

async function stop() {
  if (!child || child.exitCode !== null) {
    state.status = state.status === 'error' ? 'error' : 'stopped';
    return status();
  }
  logger.info('tunnel', 'Stopping Cloudflare Tunnel…');
  state.status = 'stopped';
  state.error = null;
  killTree(child, 'SIGTERM');
  const stoppedAt = Date.now();
  while (child && Date.now() - stoppedAt < 5000) {
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  if (child) killTree(child, 'SIGKILL');
  child = null;
  state.pid = null;
  state.status = 'stopped';
  logger.info('tunnel', 'Cloudflare Tunnel stopped.');
  return status();
}

async function restart() {
  await stop();
  return start();
}

function shutdown() {
  if (child) {
    state.status = 'stopped';
    killTree(child, 'SIGTERM');
    child = null;
  }
}

module.exports = { status, start, stop, restart, shutdown, configured };
