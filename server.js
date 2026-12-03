const crypto = require('crypto');
const http = require('http');
const path = require('path');
const express = require('express');
const Busboy = require('busboy');
const { WebSocketServer } = require('ws');

const { PATHS, ensureDirs } = require('./core/paths');
const { loadSettings, updateSettings, safeSettings, ACCESS_MODES } = require('./core/config');
const auth = require('./core/auth');
const logger = require('./core/logger');
const monitoring = require('./core/monitoring');
const apps = require('./core/apps');
const services = require('./core/services');
const files = require('./core/files');
const terminal = require('./core/terminal');
const tunnel = require('./core/tunnel');
const network = require('./core/network');
const { capture } = require('./core/exec');
const { getEntry } = require('./core/catalog');

const VERSION = '1.0.0';
const loginAttempts = new Map();
const componentsCache = { at: 0, value: null };

function wrap(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function fail(res, status, message, extra = {}) {
  res.status(status).json({ error: { message, ...extra } });
}

function statusPayload(req) {
  const settings = loadSettings();
  const session = authenticateRequest(req);
  return {
    product: 'Regen4 Space',
    version: VERSION,
    setupRequired: auth.setupRequired(),
    authenticated: Boolean(session),
    username: session ? settings.auth.username : null,
    accessMode: settings.server.accessMode,
    platform: process.platform,
    port: settings.server.port,
    uptime: Math.round(process.uptime())
  };
}

function authenticateRequest(req) {
  const cookies = auth.parseCookies(req.headers.cookie || '');
  const token = cookies[auth.COOKIE_NAME];
  return auth.verifySession(token);
}

function requireAuth(req, res, next) {
  const session = authenticateRequest(req);
  if (!session) {
    fail(res, 401, 'Authentication required.');
    return;
  }
  req.session = session;
  next();
}

function loginRate(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip) || { count: 0, resetAt: now + 10 * 60 * 1000, blockedUntil: 0 };
  if (entry.resetAt < now) {
    entry.count = 0;
    entry.resetAt = now + 10 * 60 * 1000;
  }
  if (entry.blockedUntil > now) return { blocked: true, retryAfter: Math.ceil((entry.blockedUntil - now) / 1000) };
  return { blocked: false, entry };
}

function recordLoginFailure(ip) {
  const state = loginAttempts.get(ip) || { count: 0, resetAt: Date.now() + 10 * 60 * 1000, blockedUntil: 0 };
  state.count += 1;
  if (state.count >= 8) {
    state.blockedUntil = Date.now() + 5 * 60 * 1000;
    state.count = 0;
  }
  loginAttempts.set(ip, state);
}

function setSessionCookie(req, res, token) {
  res.cookie(auth.COOKIE_NAME, token, auth.cookieOptions(req));
}

function clearSessionCookie(req, res) {
  res.clearCookie(auth.COOKIE_NAME, { ...auth.cookieOptions(req), maxAge: undefined });
}

async function componentVersions() {
  if (Date.now() - componentsCache.at < 5 * 60 * 1000 && componentsCache.value) return componentsCache.value;
  const commands = [
    { name: 'Node.js', command: 'node', args: ['-v'] },
    { name: 'npm', command: 'npm', args: ['-v'] },
    { name: 'Python', command: 'python', args: ['--version'] },
    { name: 'PHP', command: 'php', args: ['-v'] },
    { name: 'Git', command: 'git', args: ['--version'] },
    { name: 'Nginx', command: 'nginx', args: ['-v'] },
    { name: 'OpenSSH', command: 'ssh', args: ['-V'] },
    { name: 'cloudflared', command: 'cloudflared', args: ['--version'] }
  ];
  const result = {};
  await Promise.all(commands.map(async (item) => {
    const captured = await capture(item.command, item.args, {
      timeout: 4000,
      shell: process.platform === 'win32'
    });
    if (captured.ok || captured.stdout || captured.stderr) {
      const output = `${captured.stdout || ''}\n${captured.stderr || ''}`.trim();
      const match = output.match(/(\d+\.\d+(?:\.\d+)?)/);
      if (match) result[item.name] = match[1];
    }
  }));
  componentsCache.at = Date.now();
  componentsCache.value = result;
  return result;
}

function createApp(runtime) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'",
      "img-src 'self' data:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self'",
      "connect-src 'self' ws: wss:",
      "font-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'"
    ].join('; '));
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  app.use((req, res, next) => {
    if (!req.path.startsWith('/api/')) return next();
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    if (req.get('x-regen4') !== '1') {
      fail(res, 403, 'Missing request verification header.');
      return;
    }
    const origin = req.get('origin');
    if (origin) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== req.get('host')) {
          fail(res, 403, 'Cross-origin request rejected.');
          return;
        }
      } catch {
        fail(res, 403, 'Invalid origin.');
        return;
      }
    }
    next();
  });

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, product: 'Regen4 Space', version: VERSION });
  });

  app.get('/api/auth/status', (req, res) => {
    res.json(statusPayload(req));
  });

  app.post('/api/auth/setup', wrap(async (req, res) => {
    if (!auth.setupRequired()) {
      fail(res, 409, 'An administrator account already exists.');
      return;
    }
    const { username, password } = req.body || {};
    const account = await auth.createAccount(username, password);
    const token = auth.createSession();
    setSessionCookie(req, res, token);
    logger.success('auth', `Administrator account created: ${account.username}`);
    res.json({ ...statusPayload(req), authenticated: true, username: account.username, setupRequired: false });
  }));

  app.post('/api/auth/login', wrap(async (req, res) => {
    if (auth.setupRequired()) {
      fail(res, 409, 'Create the administrator account first.');
      return;
    }
    const ip = req.ip || 'unknown';
    const rate = loginRate(ip);
    if (rate.blocked) {
      res.setHeader('Retry-After', String(rate.retryAfter));
      fail(res, 429, 'Too many failed attempts. Try again later.');
      return;
    }
    const { username, password } = req.body || {};
    const valid = await auth.verifyCredentials(typeof username === 'string' ? username : '', password);
    if (!valid) {
      recordLoginFailure(ip);
      logger.warn('auth', `Failed login attempt from ${ip}`);
      fail(res, 401, 'Invalid username or password.');
      return;
    }
    loginAttempts.delete(ip);
    const token = auth.createSession();
    setSessionCookie(req, res, token);
    logger.info('auth', 'Administrator signed in.');
    const payload = statusPayload(req);
    res.json({ ...payload, authenticated: true, username: loadSettings().auth.username, setupRequired: false });
  }));

  app.post('/api/auth/logout', requireAuth, (req, res) => {
    const cookies = auth.parseCookies(req.headers.cookie || '');
    auth.destroySession(cookies[auth.COOKIE_NAME]);
    clearSessionCookie(req, res);
    logger.info('auth', 'Administrator signed out.');
    res.json({ ok: true });
  });

  app.post('/api/auth/username', requireAuth, wrap(async (req, res) => {
    const { username, currentPassword } = req.body || {};
    const result = await auth.changeUsername(currentPassword, username);
    logger.success('auth', 'Administrator username changed.');
    res.json({ ok: true, username: result.username });
  }));

  app.post('/api/auth/password', requireAuth, wrap(async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    await auth.changePassword(currentPassword, newPassword);
    const token = auth.createSession();
    setSessionCookie(req, res, token);
    logger.success('auth', 'Administrator password changed. Other sessions were signed out.');
    res.json({ ok: true });
  }));

  app.use('/api', requireAuth);

  app.get('/api/settings', (req, res) => {
    res.json(safeSettings());
  });

  app.put('/api/settings', wrap(async (req, res) => {
    const body = req.body || {};
    const current = loadSettings();
    const patch = {};
    if (body.appearance && typeof body.appearance === 'object') {
      patch.appearance = {};
      for (const key of ['language', 'accent', 'panel', 'background', 'blur']) {
        if (body.appearance[key] !== undefined) patch.appearance[key] = body.appearance[key];
      }
    }
    if (body.server && typeof body.server === 'object') {
      patch.server = {};
      for (const key of ['host', 'port', 'accessMode', 'tunnelAutoStart']) {
        if (body.server[key] !== undefined) patch.server[key] = body.server[key];
      }
    }
    if (body.tunnel && typeof body.tunnel === 'object') {
      patch.tunnel = {};
      for (const key of ['hostname', 'tunnelName', 'useConfig']) {
        if (body.tunnel[key] !== undefined) patch.tunnel[key] = body.tunnel[key];
      }
      if (typeof body.tunnel.token === 'string' && body.tunnel.token && !body.tunnel.token.startsWith('•')) {
        patch.tunnel.token = body.tunnel.token;
      }
      if (body.tunnel.clearToken === true) patch.tunnel.token = '';
    }
    if (!Object.keys(patch).length) {
      fail(res, 400, 'No settings supplied.');
      return;
    }
    const saved = updateSettings(patch);
    const restartRequired = Boolean(
      (patch.server?.host !== undefined && patch.server.host !== current.server.host) ||
      (patch.server?.port !== undefined && Number(patch.server.port) !== Number(current.server.port)) ||
      (patch.server?.accessMode !== undefined && patch.server.accessMode !== current.server.accessMode)
    );
    const tunnelRestartRequired = Boolean(
      patch.tunnel?.token !== undefined ||
      patch.tunnel?.hostname !== undefined ||
      patch.tunnel?.tunnelName !== undefined ||
      patch.tunnel?.useConfig !== undefined
    );
    const changed = Object.keys(patch).filter((key) => Object.keys(patch[key]).length);
    logger.info('settings', `Settings updated: ${changed.join(', ')}`);
    res.json({
      settings: safeSettings(saved),
      restartRequired,
      tunnelRestartRequired
    });
  }));

  app.get('/api/monitoring', wrap(async (req, res) => {
    res.json(await monitoring.getMetrics());
  }));

  app.get('/api/overview', wrap(async (req, res) => {
    const [metrics, list] = await Promise.all([
      monitoring.getMetrics(),
      services.listServices()
    ]);
    const networkInfo = await network.getNetwork(runtime);
    const settings = loadSettings();
    res.json({
      metrics,
      services: list,
      network: networkInfo,
      server: {
        version: VERSION,
        mode: settings.server.accessMode,
        host: runtime.host,
        port: runtime.port,
        uptime: Math.round(process.uptime()),
        startedAt: runtime.startedAt
      },
      tunnel: tunnel.status()
    });
  }));

  app.get('/api/services', wrap(async (req, res) => {
    res.json({ services: await services.listServices() });
  }));

  app.get('/api/services/:id', wrap(async (req, res) => {
    res.json(await services.detail(req.params.id));
  }));

  app.get('/api/services/:id/logs', (req, res) => {
    res.json({
      entries: logger.recent({ sources: [req.params.id], limit: req.query.limit || 200 })
    });
  });

  app.put('/api/services/:id/config', wrap(async (req, res) => {
    const result = await services.setConfig(req.params.id, req.body || {});
    logger.info('services', `Configuration updated for ${req.params.id}.`);
    res.json({ service: result.service, services: await services.listServices(), restartRequired: result.restartRequired });
  }));

  app.post('/api/services/:id/:action', wrap(async (req, res) => {
    const action = req.params.action;
    if (!['start', 'stop', 'restart'].includes(action)) {
      fail(res, 400, 'Unsupported action.');
      return;
    }
    const result = await services.action(req.params.id, action);
    res.json({ service: result, services: await services.listServices() });
  }));

  app.get('/api/apps', wrap(async (req, res) => {
    res.json({ apps: await apps.listApps() });
  }));

  app.get('/api/apps/jobs/active', (req, res) => {
    res.json({ jobs: apps.activeJobs() });
  });

  app.get('/api/apps/jobs/:jobId', (req, res) => {
    const job = apps.getJob(req.params.jobId);
    if (!job) {
      fail(res, 404, 'Job not found.');
      return;
    }
    res.json({ job });
  });

  app.get('/api/apps/:id', wrap(async (req, res) => {
    const entry = getEntry(req.params.id);
    if (!entry) {
      fail(res, 404, 'Unknown application.');
      return;
    }
    res.json({ app: await apps.describe(entry) });
  }));

  app.post('/api/apps/:id/install', (req, res) => {
    const entry = getEntry(req.params.id);
    if (!entry) {
      fail(res, 404, 'Unknown application.');
      return;
    }
    const active = apps.activeJobs().find((job) => job.appId === entry.id);
    if (active) {
      fail(res, 409, 'An operation for this application is already running.', { jobId: active.id });
      return;
    }
    const job = apps.startJob(entry, 'install');
    logger.info('app-center', `Install started for ${entry.name}.`);
    res.status(202).json({ job });
  });

  app.post('/api/apps/:id/update', (req, res) => {
    const entry = getEntry(req.params.id);
    if (!entry) {
      fail(res, 404, 'Unknown application.');
      return;
    }
    const active = apps.activeJobs().find((job) => job.appId === entry.id);
    if (active) {
      fail(res, 409, 'An operation for this application is already running.', { jobId: active.id });
      return;
    }
    const job = apps.startJob(entry, 'update');
    logger.info('app-center', `Update started for ${entry.name}.`);
    res.status(202).json({ job });
  });

  app.get('/api/logs', (req, res) => {
    const sources = String(req.query.sources || '').split(',').filter(Boolean);
    const levels = String(req.query.levels || '').split(',').filter(Boolean);
    res.json({
      entries: logger.recent({ sources, levels, limit: req.query.limit || 300 }),
      sources: logger.sources()
    });
  });

  app.get('/api/files', wrap(async (req, res) => {
    res.json(await files.list(req.query.path));
  }));

  app.post('/api/files/mkdir', wrap(async (req, res) => {
    const { path: parent, name } = req.body || {};
    res.json(await files.createFolder(parent, name));
  }));

  app.post('/api/files/touch', wrap(async (req, res) => {
    const { path: parent, name, content } = req.body || {};
    res.json(await files.createFile(parent, name, content || ''));
  }));

  app.post('/api/files/rename', wrap(async (req, res) => {
    const { path: target, name } = req.body || {};
    res.json(await files.rename(target, name));
  }));

  app.post('/api/files/delete', wrap(async (req, res) => {
    const { path: target, confirm } = req.body || {};
    res.json(await files.remove(target, confirm));
  }));

  app.post('/api/files/paste', wrap(async (req, res) => {
    const { source, destination, mode } = req.body || {};
    res.json(await files.paste(source, destination, mode === 'cut' ? 'cut' : 'copy'));
  }));

  app.get('/api/files/download', wrap(async (req, res) => {
    const target = files.resolveSafe(req.query.path);
    const stat = await require('fs').promises.stat(target);
    if (!stat.isFile()) {
      fail(res, 400, 'Only files can be downloaded.');
      return;
    }
    res.download(target, path.basename(target), { dotfiles: 'allow' }, (error) => {
      if (!error) return;
      logger.warn('files', `Download failed for ${target}: ${error.message}`);
      if (!res.headersSent) fail(res, 500, 'Download failed.');
    });
  }));

  app.post('/api/files/upload', wrap(async (req, res) => {
    const targetDir = files.resolveSafe(req.query.path);
    const targetStat = await require('fs').promises.stat(targetDir);
    if (!targetStat.isDirectory()) {
      fail(res, 400, 'Upload target is not a directory.');
      return;
    }
    if (!req.headers['content-type'] || !req.headers['content-type'].includes('multipart/form-data')) {
      fail(res, 400, 'Expected a multipart upload.');
      return;
    }
    const uploaded = [];
    const errors = [];
    const tasks = [];
    let busboy;
    try {
      busboy = Busboy({
        headers: req.headers,
        limits: { files: 20, fileSize: 4 * 1024 * 1024 * 1024, fields: 10 }
      });
    } catch (error) {
      fail(res, 400, 'Invalid upload request.');
      return;
    }
    busboy.on('file', (field, stream, info) => {
      const filename = info.filename || 'upload';
      stream.on('limit', () => errors.push(`${filename}: file exceeds the 4 GB limit.`));
      tasks.push(
        files.storeUpload(targetDir, stream, filename, busboy)
          .then((result) => uploaded.push(result))
          .catch((error) => {
            errors.push(`${filename}: ${error.message}`);
            stream.resume();
          })
      );
    });
    busboy.on('filesLimit', () => errors.push('Too many files in one upload (maximum 20).'));
    busboy.on('error', (error) => errors.push(error.message));
    busboy.on('close', () => {
      Promise.all(tasks).then(() => {
        logger.info('files', `Uploaded ${uploaded.length} file(s) to ${targetDir}${errors.length ? ` (${errors.length} failed)` : ''}.`);
        res.json({ uploaded, errors });
      });
    });
    req.pipe(busboy);
  }));

  app.get('/api/terminal/sessions', (req, res) => {
    res.json({ sessions: terminal.listSessions() });
  });

  app.post('/api/terminal/sessions', (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 40) : '';
    res.json({ session: terminal.createSession(name || undefined) });
  });

  app.delete('/api/terminal/sessions/:id', (req, res) => {
    const removed = terminal.removeSession(req.params.id);
    if (!removed) {
      fail(res, 404, 'Terminal session not found.');
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/terminal/sessions/:id/cancel', (req, res) => {
    const session = terminal.getSession(req.params.id);
    if (!session) {
      fail(res, 404, 'Terminal session not found.');
      return;
    }
    terminal.cancel(session);
    res.json({ ok: true });
  });

  app.get('/api/network', wrap(async (req, res) => {
    res.json(await network.getNetwork(runtime));
  }));

  app.put('/api/network/mode', wrap(async (req, res) => {
    const mode = req.body?.mode;
    if (!ACCESS_MODES.includes(mode)) {
      fail(res, 400, 'Unsupported access mode.');
      return;
    }
    const current = loadSettings();
    updateSettings({ server: { accessMode: mode } });
    res.json({
      ok: true,
      mode,
      restartRequired: current.server.accessMode !== mode,
      settings: safeSettings()
    });
  }));

  app.post('/api/network/tunnel/start', wrap(async (req, res) => {
    const result = await tunnel.start();
    network.clearReachabilityCache();
    res.json({ tunnel: result });
  }));

  app.post('/api/network/tunnel/stop', wrap(async (req, res) => {
    const result = await tunnel.stop();
    network.clearReachabilityCache();
    res.json({ tunnel: result });
  }));

  app.post('/api/network/tunnel/restart', wrap(async (req, res) => {
    const result = await tunnel.restart();
    network.clearReachabilityCache();
    res.json({ tunnel: result });
  }));

  app.get('/api/about', wrap(async (req, res) => {
    const settings = loadSettings();
    res.json({
      product: 'Regen4 Space',
      version: VERSION,
      description: 'Android Server Platform',
      repository: null,
      license: null,
      runtime: {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        pid: process.pid,
        hostname: require('os').hostname()
      },
      paths: {
        project: PATHS.root,
        home: PATHS.home,
        data: PATHS.dataDir,
        logs: PATHS.logsDir
      },
      components: await componentVersions(),
      uptime: Math.round(process.uptime()),
      accessMode: settings.server.accessMode,
      credits: [
        'Built for Termux on Android.',
        'Powered by Node.js, Express and ws.'
      ]
    });
  }));

  app.use('/api', (req, res) => fail(res, 404, 'API route not found.'));

  app.use(express.static(PATHS.publicDir, {
    index: 'index.html',
    extensions: ['html'],
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    }
  }));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(PATHS.publicDir, 'index.html'));
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status || (error.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) logger.error('app', `${req.method} ${req.path}: ${error.message}`);
    res.status(status).json({
      error: {
        message: status >= 500 ? 'The request could not be completed.' : error.message,
        fields: error.fields || (error.field ? { [error.field]: error.message } : undefined)
      }
    });
  });

  return app;
}

function setupWebSocket(server) {
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    let pathname;
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname !== '/ws/terminal') {
      socket.destroy();
      return;
    }
    const cookies = auth.parseCookies(req.headers.cookie || '');
    const session = auth.verifySession(cookies[auth.COOKIE_NAME]);
    if (!session) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    const origin = req.headers.origin;
    if (origin) {
      try {
        if (new URL(origin).host !== req.headers.host) {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }
      } catch {
        socket.destroy();
        return;
      }
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, session);
    });
  });

  wss.on('connection', (ws, req) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      ws.close();
      return;
    }
    const sessionId = url.searchParams.get('session');
    const session = terminal.attach(ws, sessionId);
    if (!session) return;
    ws.on('message', (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (message.type === 'run') {
        if (typeof message.command !== 'string' || message.command.length > 8192) {
          ws.send(JSON.stringify({ type: 'stderr', data: 'Command is too long.\r\n' }));
          return;
        }
        terminal.run(session, message.command);
      } else if (message.type === 'cancel') {
        terminal.cancel(session);
      } else if (message.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong' }));
      }
    });
  });

  return wss;
}

async function start(options = {}) {
  ensureDirs();
  logger.init();
  const settings = loadSettings();
  const mode = options.mode || settings.server.accessMode || 'local';
  const port = Number(options.port || settings.server.port || 8787);
  const host = options.host || (mode === 'tunnel' ? '127.0.0.1' : settings.server.host || '0.0.0.0');
  const runtime = {
    mode,
    host,
    port,
    startedAt: new Date().toISOString()
  };
  services.setRuntimeInfo({ host, port });
  const app = createApp(runtime);
  const server = http.createServer(app);
  const wss = setupWebSocket(server);

  await new Promise((resolve, reject) => {
    server.once('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        const wrapped = new Error(`Port ${port} is already in use. Stop the other process or choose a different port.`);
        wrapped.code = error.code;
        reject(wrapped);
      } else {
        reject(error);
      }
    });
    server.listen(port, host, () => {
      server.removeAllListeners('error');
      resolve();
    });
  });

  logger.success('app', `Regen4 Space started in ${mode} mode on ${host}:${port}.`);

  if (mode === 'tunnel' && settings.server.tunnelAutoStart) {
    try {
      await tunnel.start();
    } catch (error) {
      logger.error('tunnel', `Tunnel did not start: ${error.message}`);
    }
  }

  return {
    server,
    wss,
    runtime,
    async close() {
      tunnel.shutdown();
      terminal.shutdown();
      for (const client of wss.clients) {
        try { client.close(); } catch {}
      }
      await new Promise((resolve) => server.close(resolve));
    }
  };
}

if (require.main === module) {
  start().then(({ runtime }) => {
    const addresses = network.getAddresses();
    console.log(`\nRegen4 Space is running at http://127.0.0.1:${runtime.port}`);
    for (const item of addresses) console.log(`  Local network: http://${item.address}:${runtime.port} (${item.name})`);
    const shutdown = async () => {
      console.log('\nShutting down Regen4 Space…');
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }).catch((error) => {
    console.error(`Regen4 Space failed to start: ${error.message}`);
    process.exit(1);
  });
}

module.exports = { start, createApp, VERSION };
