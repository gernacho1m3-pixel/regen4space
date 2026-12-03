const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { PATHS, ensureDirs } = require('./paths');
const { catalog, getEntry } = require('./catalog');
const { commandExists, capture, runStreaming, killTree } = require('./exec');
const logger = require('./logger');

const jobs = new Map();
const releaseCache = new Map();
const versionCache = new Map();
let npmCache = { at: 0, data: null };
let state = null;

const APP_ID_RE = /^[a-z0-9-]+$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function loadState() {
  if (state) return state;
  ensureDirs();
  try {
    state = JSON.parse(fs.readFileSync(PATHS.appsStateFile, 'utf8'));
  } catch {
    state = { apps: {} };
  }
  if (!state.apps || typeof state.apps !== 'object') state.apps = {};
  return state;
}

function saveState() {
  ensureDirs();
  try {
    fs.writeFileSync(PATHS.appsStateFile, JSON.stringify(state, null, 2), { mode: 0o600 });
  } catch {}
}

function invalidateCaches() {
  npmCache = { at: 0, data: null };
  versionCache.clear();
}

async function npmGlobals() {
  if (Date.now() - npmCache.at < 30000 && npmCache.data) return npmCache.data;
  if (!commandExists('npm')) {
    npmCache = { at: Date.now(), data: {} };
    return npmCache.data;
  }
  const result = await capture('npm', ['ls', '-g', '--depth=0', '--json'], {
    timeout: 15000,
    shell: process.platform === 'win32'
  });
  let data = {};
  try {
    const parsed = JSON.parse(result.stdout || '{}');
    data = parsed.dependencies || {};
  } catch {}
  npmCache = { at: Date.now(), data };
  return data;
}

async function commandVersion(entry) {
  if (!entry.version) return null;
  const key = entry.id;
  const cached = versionCache.get(key);
  if (cached && Date.now() - cached.at < 60000) return cached.value;
  const result = await capture(entry.version.command, entry.version.args || [], {
    timeout: 5000,
    shell: process.platform === 'win32'
  });
  const output = `${result.stdout || ''}\n${result.stderr || ''}`.trim();
  const match = output.match(/(\d+\.\d+(?:\.\d+)?)/);
  const value = match ? match[1] : null;
  versionCache.set(key, { at: Date.now(), value });
  return value;
}

async function gitAppVersion(entry) {
  const dir = path.join(PATHS.appsDir, entry.install.dir || entry.id);
  let version = null;
  try {
    const pkg = JSON.parse(await fs.promises.readFile(path.join(dir, 'package.json'), 'utf8'));
    if (pkg.version) version = pkg.version;
  } catch {}
  if (!version) {
    const saved = loadState().apps[entry.id];
    version = saved?.version || null;
  }
  return version;
}

async function detect(entry) {
  let installed = false;
  let version = null;
  if (entry.check?.command) {
    installed = commandExists(entry.check.command);
    if (installed) {
      if (entry.install?.type === 'npm') {
        const npm = await npmGlobals();
        if (npm[entry.install.package]?.version) version = npm[entry.install.package].version;
      }
      if (!version) version = await commandVersion(entry);
    }
  } else if (entry.check?.dir) {
    const dir = path.join(PATHS.appsDir, entry.check.dir);
    try {
      const items = await fs.promises.readdir(dir);
      installed = items.length > 0;
    } catch {
      installed = false;
    }
    if (installed) version = await gitAppVersion(entry);
  }
  const saved = loadState().apps[entry.id];
  if (installed && !version && saved?.version) version = saved.version;
  return { installed, version };
}

function normalizeVersion(value) {
  if (!value) return null;
  const match = String(value).match(/(\d+(?:\.\d+){0,3})/);
  return match ? match[1] : String(value).replace(/^v/i, '');
}

function compareVersions(a, b) {
  const left = String(a || '').split('.').map((part) => Number(part.replace(/\D.*$/, '')) || 0);
  const right = String(b || '').split('.').map((part) => Number(part.replace(/\D.*$/, '')) || 0);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const l = left[i] || 0;
    const r = right[i] || 0;
    if (l !== r) return l > r ? 1 : -1;
  }
  return 0;
}

async function githubRelease(repo) {
  if (!repo || !REPO_RE.test(repo)) return null;
  const cached = releaseCache.get(repo);
  if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.value;
  let value = null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        'User-Agent': 'Regen4-Space/1.0',
        Accept: 'application/vnd.github+json'
      },
      signal: controller.signal
    });
    if (response.ok) {
      const data = await response.json();
      value = {
        tag: data.tag_name || data.name || null,
        name: data.name || data.tag_name || null,
        url: data.html_url || `https://github.com/${repo}/releases`,
        publishedAt: data.published_at || null
      };
    } else if (response.status === 404) {
      value = null;
    }
  } catch {}
  clearTimeout(timer);
  releaseCache.set(repo, { at: Date.now(), value });
  return value;
}

async function describe(entry) {
  const detection = await detect(entry);
  const release = await githubRelease(entry.repo);
  const latest = release?.tag ? normalizeVersion(release.tag) : null;
  const installedVersion = normalizeVersion(detection.version);
  const updateAvailable = Boolean(
    detection.installed && latest && installedVersion && compareVersions(latest, installedVersion) > 0
  );
  const saved = loadState().apps[entry.id];
  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    category: entry.category,
    summary: entry.summary,
    description: entry.description,
    repo: entry.repo,
    repoUrl: entry.repo ? `https://github.com/${entry.repo}` : null,
    installed: detection.installed,
    version: detection.version || null,
    installedAt: saved?.installedAt || null,
    latest,
    release,
    updateAvailable,
    canInstall: !detection.installed && Boolean(entry.install?.type),
    canUpdate: updateAvailable,
    canService: Boolean(entry.service),
    installType: entry.install?.type || null,
    port: entry.port || entry.service?.port || null,
    dataPath: entry.dataPath || null,
    notice: entry.notice || null,
    experimental: Boolean(entry.experimental)
  };
}

async function listApps() {
  return Promise.all(catalog.map((entry) => describe(entry)));
}

function append(job, line) {
  const text = String(line).replace(/\r/g, '').trimEnd();
  if (!text) return;
  job.revision = (job.revision || 0) + 1;
  for (const part of text.split('\n')) {
    if (!part.trim()) continue;
    job.log.push({ ts: new Date().toISOString(), line: part.slice(0, 2000) });
  }
  if (job.log.length > 2000) job.log.splice(0, job.log.length - 2000);
}

function progress(job, value) {
  job.progress = Math.max(0, Math.min(100, Number(value) || 0));
}

function streamJob(job, command, args, options = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = runStreaming(command, args, options);
    } catch (error) {
      append(job, `Failed to start: ${error.message}`);
      resolve({ ok: false, code: -1 });
      return;
    }
    job.child = child;
    child.stdout?.on('data', (chunk) => append(job, chunk.toString()));
    child.stderr?.on('data', (chunk) => append(job, chunk.toString()));
    child.on('error', (error) => {
      append(job, error.message);
      resolve({ ok: false, code: -1 });
    });
    child.on('close', (code) => resolve({ ok: code === 0, code }));
    if (options.timeout) {
      setTimeout(() => {
        if (job.status === 'running') {
          append(job, 'Operation timed out.');
          killTree(child, 'SIGKILL');
        }
      }, options.timeout).unref();
    }
  });
}

function pkgCommand() {
  return commandExists('pkg') ? 'pkg' : null;
}

async function installPackage(job, entry) {
  const pkg = pkgCommand();
  if (!pkg) {
    append(job, 'The Termux package manager (pkg) is not available on this system.');
    return false;
  }
  const primary = entry.install.package;
  progress(job, 20);
  append(job, `Installing ${primary} with pkg…`);
  let result = await streamJob(job, 'pkg', ['install', '-y', primary], { timeout: 20 * 60 * 1000 });
  if (!result.ok && entry.install.fallback) {
    append(job, `Package ${primary} failed, trying ${entry.install.fallback}…`);
    progress(job, 45);
    result = await streamJob(job, 'pkg', ['install', '-y', entry.install.fallback], { timeout: 20 * 60 * 1000 });
  }
  if (!result.ok) {
    append(job, `Installation failed with exit code ${result.code}.`);
    return false;
  }
  progress(job, 80);
  append(job, 'Package installation finished.');
  return true;
}

async function installNpm(job, entry) {
  if (!commandExists('npm')) {
    append(job, 'npm is not available. Install Node.js first from the App Center.');
    return false;
  }
  progress(job, 25);
  append(job, `Installing ${entry.install.package} globally with npm…`);
  const result = await streamJob(job, 'npm', ['install', '-g', entry.install.package, '--no-audit', '--no-fund'], {
    shell: process.platform === 'win32',
    timeout: 20 * 60 * 1000
  });
  if (!result.ok) {
    append(job, `Installation failed with exit code ${result.code}.`);
    return false;
  }
  progress(job, 80);
  append(job, 'npm installation finished.');
  return true;
}

function validateRepo(repo) {
  return typeof repo === 'string' && REPO_RE.test(repo);
}

async function installGit(job, entry) {
  if (!validateRepo(entry.install.repo)) {
    append(job, 'Refusing to install from an unvalidated repository.');
    return false;
  }
  if (!commandExists('git')) {
    append(job, 'git is not available. Install git with pkg install git.');
    return false;
  }
  const dirName = entry.install.dir || entry.id;
  if (!/^[a-z0-9-]+$/.test(dirName)) {
    append(job, 'Invalid application directory.');
    return false;
  }
  const dir = path.join(PATHS.appsDir, dirName);
  if (fs.existsSync(dir)) {
    append(job, `${dir} already exists. Use update instead of install.`);
    return false;
  }
  progress(job, 25);
  append(job, `Cloning ${entry.repo}…`);
  const result = await streamJob(job, 'git', [
    'clone', '--depth', '1', `https://github.com/${entry.install.repo}.git`, dir
  ], { timeout: 20 * 60 * 1000 });
  if (!result.ok) {
    append(job, `Clone failed with exit code ${result.code}.`);
    return false;
  }
  progress(job, 80);
  append(job, 'Source downloaded.');
  if (entry.experimental) append(job, entry.notice || 'This application needs additional manual setup.');
  return true;
}

async function afterInstall(entry) {
  invalidateCaches();
  const detection = await detect(entry);
  const apps = loadState().apps;
  apps[entry.id] = {
    installedAt: new Date().toISOString(),
    version: detection.version || null
  };
  saveState();
}

async function validateGitRemote(job, entry, dir) {
  const result = await capture('git', ['-C', dir, 'remote', 'get-url', 'origin'], {
    timeout: 8000,
    shell: process.platform === 'win32'
  });
  const remote = (result.stdout || '').trim();
  if (!remote) {
    append(job, 'Refusing to update: the local source has no origin remote.');
    return false;
  }
  const normalized = remote
    .replace(/\.git$/i, '')
    .replace(/^git@github\.com:/i, 'https://github.com/')
    .replace(/^ssh:\/\/git@github\.com\//i, 'https://github.com/')
    .toLowerCase();
  const expected = `https://github.com/${String(entry.repo || '').toLowerCase()}`;
  if (!validateRepo(entry.repo) || !normalized.startsWith(expected)) {
    append(job, `Refusing to update: origin remote (${remote}) does not match ${expected}.`);
    return false;
  }
  return true;
}

async function updateGit(job, entry) {
  if (!validateRepo(entry.repo)) {
    append(job, 'Refusing to update from an unvalidated repository.');
    return false;
  }
  const dirName = entry.update.dir || entry.id;
  if (!/^[a-z0-9-]+$/.test(dirName)) {
    append(job, 'Invalid application directory.');
    return false;
  }
  const dir = path.join(PATHS.appsDir, dirName);
  if (!fs.existsSync(dir)) {
    append(job, 'Application source is missing. Reinstall it from the App Center.');
    return false;
  }
  if (!(await validateGitRemote(job, entry, dir))) return false;
  const release = await githubRelease(entry.repo);
  if (release?.tag) {
    if (!/^[A-Za-z0-9._\/-]{1,128}$/.test(release.tag)) {
      append(job, 'Refusing to update: the upstream release tag is not valid.');
      return false;
    }
    append(job, `Latest upstream release: ${release.tag}`);
  }
  progress(job, 35);
  append(job, 'Fetching upstream changes…');
  let result = await streamJob(job, 'git', ['-C', dir, 'pull', '--ff-only'], { timeout: 10 * 60 * 1000 });
  if (!result.ok) {
    append(job, 'Update failed. Local changes may conflict with the upstream release.');
    return false;
  }
  progress(job, 85);
  append(job, 'Source updated. Existing configuration and data were kept.');
  if (entry.dataPath) append(job, `User data in ${entry.dataPath} was not modified.`);
  return true;
}

async function runJob(job, entry) {
  let ok = false;
  try {
    progress(job, 10);
    if (job.type === 'install') {
      if (entry.install.type === 'pkg') ok = await installPackage(job, entry);
      else if (entry.install.type === 'npm') ok = await installNpm(job, entry);
      else if (entry.install.type === 'git') ok = await installGit(job, entry);
    } else if (job.type === 'update') {
      if (entry.update?.type === 'npm') {
        if (!entry.update.package || !/^[a-z0-9@/._-]+$/i.test(entry.update.package)) {
          append(job, 'Refusing to update an unvalidated npm package.');
        } else {
          append(job, `Updating ${entry.update.package}…`);
          const result = await streamJob(job, 'npm', ['install', '-g', `${entry.update.package}@latest`, '--no-audit', '--no-fund'], {
            shell: process.platform === 'win32',
            timeout: 20 * 60 * 1000
          });
          ok = result.ok;
        }
      } else if (entry.update?.type === 'git') {
        ok = await updateGit(job, entry);
      } else if (entry.update?.type === 'pkg') {
        ok = await installPackage(job, { install: entry.update });
      }
    }
    if (ok) {
      progress(job, 90);
      await afterInstall(entry);
      progress(job, 100);
    }
  } catch (error) {
    append(job, error.message);
    ok = false;
  }
  job.status = ok ? 'success' : 'error';
  job.endedAt = new Date().toISOString();
  if (!ok) job.progress = null;
  append(job, ok ? 'Operation completed successfully.' : 'Operation failed.');
  const level = ok ? 'success' : 'error';
  logger.log(level, 'app-center', `${job.type} ${entry.name}: ${ok ? 'completed' : 'failed'}`);
}

function startJob(entry, type) {
  if (!entry) {
    const error = new Error('Unknown application.');
    error.status = 404;
    throw error;
  }
  if (type === 'install' && !entry.install?.type) {
    const error = new Error('This application has no supported installation method.');
    error.status = 400;
    throw error;
  }
  if (type === 'update' && !entry.update?.type) {
    const error = new Error('This application has no supported update method.');
    error.status = 400;
    throw error;
  }
  const job = {
    id: crypto.randomBytes(9).toString('base64url'),
    appId: entry.id,
    type,
    status: 'running',
    progress: null,
    startedAt: new Date().toISOString(),
    endedAt: null,
    revision: 0,
    log: []
  };
  jobs.set(job.id, job);
  append(job, `${type === 'install' ? 'Installing' : 'Updating'} ${entry.name}…`);
  runJob(job, entry).catch((error) => {
    append(job, error.message);
    job.status = 'error';
    job.endedAt = new Date().toISOString();
  });
  return job;
}

function getJob(id) {
  const job = jobs.get(id);
  if (!job) return null;
  const { child, ...safe } = job;
  return safe;
}

function activeJobs() {
  return [...jobs.values()]
    .filter((job) => job.status === 'running')
    .map(({ child, ...safe }) => safe);
}

module.exports = {
  listApps,
  describe,
  getEntry,
  detect,
  startJob,
  getJob,
  activeJobs,
  invalidateCaches,
  APP_ID_RE
};
