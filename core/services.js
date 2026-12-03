const fs = require('fs');
const net = require('net');
const path = require('path');
const { PATHS, ensureDirs } = require('./paths');
const { catalog } = require('./catalog');
const { commandExists, runStreaming, capture, killTree } = require('./exec');
const apps = require('./apps');
const logger = require('./logger');

const children = new Map();
const starting = new Set();
const statusCache = new Map();
let state = null;
let runtimeInfo = { port: 8787, host: '0.0.0.0' };

function loadState() {
  if (state) return state;
  ensureDirs();
  try {
    state = JSON.parse(fs.readFileSync(PATHS.servicesFile, 'utf8'));
  } catch {
    state = { services: {} };
  }
  if (!state.services || typeof state.services !== 'object') state.services = {};
  return state;
}

function saveState() {
  ensureDirs();
  try {
    fs.writeFileSync(PATHS.servicesFile, JSON.stringify(state, null, 2), { mode: 0o600 });
  } catch {}
}

function setRuntimeInfo(info) {
  runtimeInfo = { ...runtimeInfo, ...info };
}

function serviceEntries() {
  return catalog.filter((entry) => entry.service);
}

function pidAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function probePort(port, host = '127.0.0.1', timeout = 700) {
  return new Promise((resolve) => {
    if (!port) {
      resolve(false);
      return;
    }
    const socket = new net.Socket();
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(timeout);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    try {
      socket.connect(port, host);
    } catch {
      finish(false);
    }
  });
}

async function baseStatus(entry) {
  if (!entry.service) {
    return { installed: false, running: false, status: 'unsupported' };
  }
  const detection = await apps.detect(entry);
  if (!detection.installed) {
    return { installed: false, running: false, status: 'not-installed', version: null };
  }
  const persisted = loadState().services[entry.id] || {};
  const listening = entry.service.port ? await probePort(entry.service.port) : false;
  const alive = pidAlive(persisted.pid);
  const child = children.get(entry.id);
  const childAlive = Boolean(child && child.exitCode === null && !child.killed);
  if (starting.has(entry.id)) {
    return { installed: true, running: false, status: 'starting', version: detection.version, port: entry.service.port };
  }
  // A port-based service is only "running" when it is actually listening or
  // was started by this process. A recycled PID alone must not mark it up.
  const processAlive = Boolean(childAlive || (!entry.service.port && alive));
  if (listening || processAlive) {
    return {
      installed: true,
      running: true,
      status: 'running',
      version: detection.version,
      port: entry.service.port,
      startedAt: persisted.startedAt || null,
      pid: child?.pid || (processAlive ? persisted.pid : null) || null
    };
  }
  if (persisted.pid && !alive && persisted.lastError == null) {
    persisted.pid = null;
    saveState();
  }
  if (persisted.lastError) {
    return {
      installed: true,
      running: false,
      status: 'error',
      version: detection.version,
      port: entry.service.port,
      error: persisted.lastError
    };
  }
  return { installed: true, running: false, status: 'stopped', version: detection.version, port: entry.service.port };
}

function describeService(entry, status) {
  return {
    id: entry.id,
    name: entry.name,
    description: entry.description,
    category: entry.category,
    kind: entry.kind,
    installed: status.installed,
    running: status.running,
    status: status.status,
    version: status.version || null,
    port: entry.service?.port || null,
    protocol: entry.id === 'ssh' ? 'ssh' : entry.id === 'nginx' ? 'http' : 'http',
    url: entry.service?.port ? `http://127.0.0.1:${entry.service.port}` : null,
    startedAt: status.startedAt || null,
    pid: status.pid || null,
    error: status.error || null,
    note: entry.service?.note || entry.notice || null,
    dataPath: entry.dataPath || null,
    repoUrl: entry.repo ? `https://github.com/${entry.repo}` : null,
    managed: true,
    restartable: true,
    mode: entry.service?.mode || null
  };
}

function dashboardService() {
  return {
    id: 'dashboard',
    name: 'Regen4 Dashboard',
    description: 'The authenticated management interface and API gateway.',
    category: 'System',
    kind: 'system',
    installed: true,
    running: true,
    status: 'running',
    version: '1.0.0',
    port: runtimeInfo.port,
    protocol: 'http',
    url: `http://127.0.0.1:${runtimeInfo.port}`,
    startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
    pid: process.pid,
    error: null,
    note: 'This service is managed by Regen4 itself.',
    dataPath: PATHS.dataDir,
    repoUrl: null,
    managed: false,
    restartable: false,
    mode: 'system'
  };
}

async function listServices() {
  const dashboard = dashboardService();
  const entries = serviceEntries();
  const described = await Promise.all(entries.map(async (entry) => {
    const cached = statusCache.get(entry.id);
    if (cached && Date.now() - cached.at < 8000) return cached.service;
    const status = await baseStatus(entry);
    const service = describeService(entry, status);
    statusCache.set(entry.id, { at: Date.now(), service });
    return service;
  }));
  return [dashboard, ...described];
}

function killPersistedPid(pid) {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      runStreaming('taskkill', ['/pid', String(pid), '/T', '/F']);
      return;
    }
    process.kill(-pid, 'SIGTERM');
  } catch {
    try { process.kill(pid, 'SIGTERM'); } catch {}
  }
}

function waitForPort(port, timeout = 6000) {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = async () => {
      if (!port) {
        resolve(true);
        return;
      }
      if (await probePort(port, '127.0.0.1', 500)) {
        resolve(true);
        return;
      }
      if (Date.now() - started > timeout) {
        resolve(false);
        return;
      }
      setTimeout(tick, 500);
    };
    tick();
  });
}

function spawnService(entry) {
  const svc = entry.service;
  const overrides = loadState().services[entry.id]?.env || {};
  const env = { ...process.env, ...(svc.env || {}), ...overrides };
  return runStreaming(svc.command, svc.args || [], {
    env,
    shell: process.platform === 'win32',
    cwd: PATHS.home
  });
}

const ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function normalizeEnv(env) {
  if (env === undefined) return undefined;
  if (env === null || typeof env !== 'object' || Array.isArray(env)) {
    throw Object.assign(new Error('Environment overrides must be an object.'), { status: 400, field: 'env' });
  }
  const entries = Object.entries(env);
  if (entries.length > 50) {
    throw Object.assign(new Error('Too many environment overrides (maximum 50).'), { status: 400, field: 'env' });
  }
  const result = {};
  for (const [key, value] of entries) {
    if (!ENV_NAME_RE.test(key) || key.length > 128) {
      throw Object.assign(new Error(`Invalid environment variable name: ${key}.`), { status: 400, field: 'env' });
    }
    const text = String(value == null ? '' : value);
    if (text.length > 4096) {
      throw Object.assign(new Error(`Value for ${key} is too long.`), { status: 400, field: 'env' });
    }
    result[key] = text;
  }
  return result;
}

async function startService(entry) {
  if (!entry?.service) throw Object.assign(new Error('Service does not support starting.'), { status: 400 });
  if (starting.has(entry.id)) throw Object.assign(new Error('Service is already starting.'), { status: 409 });
  const status = await baseStatus(entry);
  if (!status.installed) throw Object.assign(new Error('Service is not installed.'), { status: 400 });
  if (status.status === 'running') return status;
  starting.add(entry.id);
  statusCache.delete(entry.id);
  const persisted = loadState().services[entry.id] || {};
  delete persisted.lastError;
  persisted.startedAt = new Date().toISOString();
  loadState().services[entry.id] = persisted;
  saveState();
  logger.info(entry.id, `Starting ${entry.name}…`);

  let child;
  try {
    child = spawnService(entry);
  } catch (error) {
    starting.delete(entry.id);
    persisted.lastError = error.message;
    saveState();
    logger.error(entry.id, `Failed to start: ${error.message}`);
    throw Object.assign(new Error(error.message), { status: 500 });
  }

  child.stdout?.on('data', (chunk) => logger.info(entry.id, chunk.toString()));
  child.stderr?.on('data', (chunk) => logger.warn(entry.id, chunk.toString()));

  if (entry.service.mode === 'process') {
    children.set(entry.id, child);
    persisted.pid = child.pid;
    saveState();
    child.on('exit', (code, signal) => {
      children.delete(entry.id);
      const current = loadState().services[entry.id] || {};
      current.pid = null;
      current.lastExitCode = code;
      if (code !== 0 && code !== null) {
        current.lastError = `Process exited with code ${code}${signal ? ` (${signal})` : ''}.`;
        logger.error(entry.id, current.lastError);
      } else {
        logger.info(entry.id, `Process stopped${code === 0 ? '' : ` (code ${code})`}.`);
      }
      saveState();
      statusCache.delete(entry.id);
    });
    const ready = await waitForPort(entry.service.port, 12000);
    starting.delete(entry.id);
    statusCache.delete(entry.id);
    if (!ready) {
      if (child.exitCode === null) {
        killTree(child, 'SIGTERM');
        persisted.lastError = 'Service did not open its port in time. Check the service logs.';
      } else {
        persisted.lastError = `Service exited before it became ready (code ${child.exitCode}).`;
      }
      saveState();
      logger.error(entry.id, persisted.lastError);
      throw Object.assign(new Error(persisted.lastError), { status: 500 });
    }
    persisted.lastError = null;
    saveState();
    logger.success(entry.id, `${entry.name} is running on port ${entry.service.port}.`);
    return baseStatus(entry);
  }

  const result = await new Promise((resolve) => {
    child.on('error', (error) => resolve({ code: -1, error }));
    child.on('close', (code) => resolve({ code }));
  });
  const ready = await waitForPort(entry.service.port, 5000);
  starting.delete(entry.id);
  statusCache.delete(entry.id);
  if (!ready) {
    persisted.lastError = result.error?.message || `Service failed to start (exit code ${result.code}).`;
    saveState();
    logger.error(entry.id, persisted.lastError);
    throw Object.assign(new Error(persisted.lastError), { status: 500 });
  }
  persisted.lastError = null;
  persisted.startedAt = new Date().toISOString();
  saveState();
  logger.success(entry.id, `${entry.name} is running on port ${entry.service.port}.`);
  return baseStatus(entry);
}

async function stopService(entry) {
  if (!entry?.service) throw Object.assign(new Error('Service does not support stopping.'), { status: 400 });
  const persisted = loadState().services[entry.id] || {};
  const child = children.get(entry.id);
  const status = await baseStatus(entry);
  if (!status.running && !status.status.startsWith('starting')) {
    return status;
  }
  logger.info(entry.id, `Stopping ${entry.name}…`);
  if (entry.service.mode === 'daemon') {
    if (entry.service.stop) {
      const result = await capture(entry.service.stop.command, entry.service.stop.args || [], {
        timeout: 10000,
        shell: process.platform === 'win32'
      });
      if (!result.ok) logger.warn(entry.id, `Stop command exited with code ${result.code}.`);
    }
  } else if (child) {
    killTree(child, 'SIGTERM');
  } else if (persisted.pid) {
    killPersistedPid(persisted.pid);
  } else {
    throw Object.assign(new Error('This process was started outside Regen4. Stop it from the terminal.'), { status: 409 });
  }
  const stopped = await waitForStop(entry.service.port, 6000);
  if (!stopped) {
    persisted.lastError = 'Service is still listening after the stop request.';
    saveState();
    logger.error(entry.id, persisted.lastError);
    throw Object.assign(new Error(persisted.lastError), { status: 500 });
  }
  persisted.pid = null;
  persisted.lastError = null;
  loadState().services[entry.id] = persisted;
  saveState();
  statusCache.delete(entry.id);
  logger.info(entry.id, `${entry.name} stopped.`);
  return baseStatus(entry);
}

function waitForStop(port, timeout) {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = async () => {
      if (!port) {
        resolve(true);
        return;
      }
      const listening = await probePort(port, '127.0.0.1', 400);
      if (!listening) {
        resolve(true);
        return;
      }
      if (Date.now() - started > timeout) {
        resolve(false);
        return;
      }
      setTimeout(tick, 400);
    };
    tick();
  });
}

async function action(id, verb) {
  const entry = serviceEntries().find((item) => item.id === id);
  if (!entry) throw Object.assign(new Error('Unknown service.'), { status: 404 });
  if (verb === 'start') return startService(entry);
  if (verb === 'stop') return stopService(entry);
  if (verb === 'restart') {
    const status = await baseStatus(entry);
    if (status.running) await stopService(entry);
    return startService(entry);
  }
  throw Object.assign(new Error('Unsupported action.'), { status: 400 });
}

async function detail(id) {
  if (id === 'dashboard') {
    return {
      ...dashboardService(),
      installType: null,
      logs: logger.recent({ limit: 120 }),
      environment: {},
      configuration: {
        command: 'node',
        args: ['core/startup.js'],
        port: runtimeInfo.port,
        bind: runtimeInfo.host,
        mode: 'system',
        dataPath: PATHS.dataDir,
        env: {},
        overrides: {},
        editable: false
      }
    };
  }
  const entry = serviceEntries().find((item) => item.id === id);
  if (!entry) throw Object.assign(new Error('Unknown service.'), { status: 404 });
  const status = await baseStatus(entry);
  const service = describeService(entry, status);
  const overrides = loadState().services[entry.id]?.env || {};
  const environment = { ...(entry.service.env || {}), ...overrides };
  return {
    ...service,
    installType: entry.install?.type || null,
    logs: logger.recent({ sources: [entry.id], limit: 120 }),
    environment,
    configuration: {
      command: entry.service.command,
      args: entry.service.args || [],
      port: entry.service.port || null,
      bind: entry.service.bind || null,
      mode: entry.service.mode || 'process',
      dataPath: entry.dataPath || null,
      env: entry.service.env || {},
      overrides,
      editable: true
    }
  };
}

async function setConfig(id, patch) {
  const entry = serviceEntries().find((item) => item.id === id);
  if (!entry) throw Object.assign(new Error('Unknown service.'), { status: 404 });
  const persisted = loadState().services[id] || {};
  if (patch && Object.prototype.hasOwnProperty.call(patch, 'env')) {
    const env = normalizeEnv(patch.env);
    if (env && Object.keys(env).length) persisted.env = env;
    else delete persisted.env;
  }
  loadState().services[id] = persisted;
  saveState();
  statusCache.delete(id);
  const status = await baseStatus(entry);
  return {
    service: await detail(id),
    restartRequired: status.running
  };
}

module.exports = {
  setRuntimeInfo,
  listServices,
  action,
  detail,
  setConfig,
  serviceEntries,
  probePort
};
