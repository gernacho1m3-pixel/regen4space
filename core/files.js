const crypto = require('crypto');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const { PATHS } = require('./paths');

function inside(child, parent) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function rootList() {
  const candidates = [
    { key: 'home', label: 'Home', path: os.homedir() },
    { key: 'data', label: 'Regen4 Data', path: PATHS.dataDir },
    { key: 'shared', label: 'Shared Storage', path: '/storage/emulated/0' }
  ];
  const result = [];
  for (const item of candidates) {
    try {
      const real = fs.realpathSync(item.path);
      if (!result.some((entry) => entry.path === real)) {
        result.push({ ...item, path: real });
      }
    } catch {}
  }
  return result;
}

function rootsReal() {
  return rootList().map((root) => ({ ...root, real: root.path }));
}

function startsWithPath(value, prefix) {
  return inside(value, prefix);
}

function resolveSafe(input, { mustExist = true, allowMissing = false } = {}) {
  if (typeof input !== 'string' || input.includes('\u0000')) {
    throw Object.assign(new Error('Invalid path.'), { status: 400 });
  }
  const roots = rootsReal();
  if (!roots.length) throw Object.assign(new Error('No permitted storage locations are available.'), { status: 503 });
  const requested = path.resolve(input || roots[0].real);
  const lexicalRoot = roots
    .filter((root) => startsWithPath(requested, root.real))
    .sort((a, b) => b.real.length - a.real.length)[0];
  if (!lexicalRoot) {
    throw Object.assign(new Error('Path is outside the permitted storage locations.'), { status: 403 });
  }
  let real;
  try {
    real = fs.realpathSync(requested);
  } catch (error) {
    if (error.code === 'ENOENT' && (allowMissing || !mustExist)) {
      let parent;
      try {
        parent = fs.realpathSync(path.dirname(requested));
      } catch {
        throw Object.assign(new Error('Parent directory does not exist.'), { status: 404 });
      }
      real = path.join(parent, path.basename(requested));
    } else {
      throw mapFsError(error);
    }
  }
  if (!roots.some((root) => startsWithPath(real, root.real))) {
    throw Object.assign(new Error('Path resolves outside the permitted storage locations.'), { status: 403 });
  }
  return real;
}

function mapFsError(error) {
  if (error.status) return error;
  const mapped = new Error(
    error.code === 'EACCES' || error.code === 'EPERM'
      ? 'Permission denied for this path.'
      : error.code === 'ENOENT'
        ? 'Path not found.'
        : error.code === 'ENOTDIR'
          ? 'A file was used where a directory is required.'
          : error.code === 'EEXIST'
            ? 'An item with that name already exists.'
            : error.message
  );
  mapped.status = error.code === 'EACCES' || error.code === 'EPERM' ? 403
    : error.code === 'ENOENT' ? 404
      : error.code === 'EEXIST' ? 409
        : 500;
  return mapped;
}

function safeName(name) {
  if (typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (!trimmed || trimmed === '.' || trimmed === '..') return false;
  if (trimmed.length > 255) return false;
  if (trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('\u0000')) return false;
  return true;
}

function currentRoot(realPath) {
  const roots = rootsReal();
  return roots
    .filter((root) => startsWithPath(realPath, root.real))
    .sort((a, b) => b.real.length - a.real.length)[0] || roots[0] || null;
}

async function list(inputPath) {
  const roots = rootList();
  const requested = inputPath || (roots[0] && roots[0].path) || os.homedir();
  const realPath = resolveSafe(requested);
  const stat = await fsp.stat(realPath);
  if (!stat.isDirectory()) {
    throw Object.assign(new Error('Path is not a directory.'), { status: 400 });
  }
  const entries = await fsp.readdir(realPath, { withFileTypes: true });
  const items = [];
  for (const entry of entries) {
    const full = path.join(realPath, entry.name);
    try {
      const info = await fsp.lstat(full);
      const isDir = info.isDirectory();
      let writable = true;
      try { await fsp.access(full, fs.constants.W_OK); } catch { writable = false; }
      items.push({
        name: entry.name,
        path: full,
        type: entry.isSymbolicLink() ? 'link' : isDir ? 'directory' : 'file',
        size: isDir ? null : info.size,
        mtime: info.mtime.toISOString(),
        writable,
        hidden: entry.name.startsWith('.')
      });
    } catch (error) {
      items.push({
        name: entry.name,
        path: full,
        type: 'unknown',
        size: null,
        mtime: null,
        writable: false,
        hidden: entry.name.startsWith('.'),
        error: mapFsError(error).message
      });
    }
  }
  items.sort((a, b) => {
    const aDir = a.type === 'directory' ? 0 : 1;
    const bDir = b.type === 'directory' ? 0 : 1;
    if (aDir !== bDir) return aDir - bDir;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
  const root = currentRoot(realPath);
  const parentCandidate = path.dirname(realPath);
  const parent = rootsReal().some((item) => startsWithPath(parentCandidate, item.real)) && parentCandidate !== realPath
    ? parentCandidate
    : null;
  return {
    path: realPath,
    parent,
    root: root ? { key: root.key, label: root.label, path: root.path } : null,
    roots,
    items
  };
}

async function createFolder(parentPath, name) {
  if (!safeName(name)) throw Object.assign(new Error('Invalid folder name.'), { status: 400 });
  const parent = resolveSafe(parentPath);
  const target = path.join(parent, name.trim());
  try {
    await fsp.mkdir(target);
  } catch (error) {
    throw mapFsError(error);
  }
  return { path: target };
}

async function createFile(parentPath, name, content = '') {
  if (!safeName(name)) throw Object.assign(new Error('Invalid file name.'), { status: 400 });
  if (typeof content !== 'string' || content.length > 256 * 1024) {
    throw Object.assign(new Error('File content is too large.'), { status: 400 });
  }
  const parent = resolveSafe(parentPath);
  const target = path.join(parent, name.trim());
  try {
    await fsp.writeFile(target, content, { flag: 'wx' });
  } catch (error) {
    throw mapFsError(error);
  }
  return { path: target };
}

async function rename(inputPath, newName) {
  if (!safeName(newName)) throw Object.assign(new Error('Invalid name.'), { status: 400 });
  const source = resolveSafe(inputPath);
  const root = currentRoot(source);
  if (root && source === root.real) throw Object.assign(new Error('Cannot rename a storage root.'), { status: 400 });
  const target = path.join(path.dirname(source), newName.trim());
  if (target === source) return { path: source };
  if (fs.existsSync(target)) throw Object.assign(new Error('An item with that name already exists.'), { status: 409 });
  try {
    await fsp.rename(source, target);
  } catch (error) {
    throw mapFsError(error);
  }
  return { path: target };
}

async function remove(inputPath, confirm) {
  if (confirm !== true) {
    throw Object.assign(new Error('Deletion requires explicit confirmation.'), { status: 400 });
  }
  const target = resolveSafe(inputPath);
  const root = currentRoot(target);
  if (root && target === root.real) throw Object.assign(new Error('Cannot delete a storage root.'), { status: 400 });
  try {
    const stat = await fsp.lstat(target);
    if (stat.isDirectory()) await fsp.rm(target, { recursive: true, force: true });
    else await fsp.unlink(target);
  } catch (error) {
    throw mapFsError(error);
  }
  return { path: target };
}

async function paste(sourcePath, destDir, mode = 'copy') {
  const source = resolveSafe(sourcePath);
  const dest = resolveSafe(destDir);
  const destStat = await fsp.stat(dest);
  if (!destStat.isDirectory()) throw Object.assign(new Error('Destination is not a directory.'), { status: 400 });
  const target = path.join(dest, path.basename(source));
  if (target === source) throw Object.assign(new Error('Source and destination are the same.'), { status: 400 });
  if (inside(dest, source)) throw Object.assign(new Error('Cannot paste a folder into itself.'), { status: 400 });
  if (!safeName(path.basename(target))) throw Object.assign(new Error('Invalid destination name.'), { status: 400 });
  if (fs.existsSync(target)) throw Object.assign(new Error('An item with that name already exists in the destination.'), { status: 409 });
  try {
    if (mode === 'cut') {
      try {
        await fsp.rename(source, target);
      } catch (error) {
        if (error.code !== 'EXDEV') throw error;
        await fsp.cp(source, target, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
        const stat = await fsp.lstat(source);
        if (stat.isDirectory()) await fsp.rm(source, { recursive: true, force: true });
        else await fsp.unlink(source);
      }
    } else {
      await fsp.cp(source, target, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true });
    }
  } catch (error) {
    throw mapFsError(error);
  }
  return { path: target, mode };
}

function uniqueName(dir, filename) {
  const base = path.basename(filename).replace(/[\u0000-\u001f]/g, '').trim() || 'upload';
  const ext = path.extname(base);
  const stem = ext ? base.slice(0, -ext.length) : base;
  let candidate = base;
  let index = 1;
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${stem} (${index})${ext}`;
    index += 1;
    if (index > 9999) throw Object.assign(new Error('Could not allocate an upload filename.'), { status: 409 });
  }
  return candidate;
}

async function storeUpload(directory, fileStream, filename, busboy) {
  const dir = resolveSafe(directory);
  const stat = await fsp.stat(dir);
  if (!stat.isDirectory()) throw Object.assign(new Error('Upload target is not a directory.'), { status: 400 });
  if (!safeName(path.basename(filename))) throw Object.assign(new Error('Invalid upload filename.'), { status: 400 });
  const finalName = uniqueName(dir, filename);
  const target = path.join(dir, finalName);
  const temp = path.join(dir, `.${finalName}.${crypto.randomBytes(4).toString('hex')}.part`);
  await new Promise((resolve, reject) => {
    const output = fs.createWriteStream(temp, { flags: 'wx', mode: 0o600 });
    let aborted = false;
    const cleanup = () => { try { fs.unlinkSync(temp); } catch {} };
    fileStream.on('limit', () => {
      aborted = true;
      output.destroy();
      cleanup();
      reject(Object.assign(new Error('The uploaded file is too large.'), { status: 413 }));
    });
    fileStream.on('error', (error) => {
      aborted = true;
      output.destroy();
      cleanup();
      reject(mapFsError(error));
    });
    output.on('error', (error) => {
      aborted = true;
      cleanup();
      reject(mapFsError(error));
    });
    output.on('finish', () => {
      if (!aborted) resolve();
    });
    fileStream.pipe(output);
  });
  await fsp.rename(temp, target);
  return { name: finalName, path: target };
}

module.exports = {
  rootList,
  list,
  createFolder,
  createFile,
  rename,
  remove,
  paste,
  resolveSafe,
  storeUpload,
  safeName,
  mapFsError
};
