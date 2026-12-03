const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { killTree } = require('./exec');
const logger = require('./logger');

const sessions = new Map();
let counter = 0;

function shellInfo() {
  if (process.platform === 'win32') {
    return { command: process.env.ComSpec || 'cmd.exe', args: (cmd) => ['/d', '/s', '/c', cmd] };
  }
  const shell = process.env.SHELL || (fs.existsSync('/data/data/com.termux/files/usr/bin/bash') ? '/data/data/com.termux/files/usr/bin/bash' : '/bin/bash');
  return { command: shell, args: (cmd) => ['-c', cmd] };
}

function createSession(name) {
  counter += 1;
  const id = crypto.randomBytes(8).toString('base64url');
  const session = {
    id,
    name: name || `Terminal ${counter}`,
    cwd: os.homedir(),
    createdAt: new Date().toISOString(),
    clients: new Set(),
    child: null,
    buffer: [],
    bufferBytes: 0
  };
  sessions.set(id, session);
  return publicSession(session);
}

function publicSession(session) {
  return {
    id: session.id,
    name: session.name,
    cwd: session.cwd,
    createdAt: session.createdAt,
    running: Boolean(session.child)
  };
}

function listSessions() {
  return [...sessions.values()].map(publicSession);
}

function getSession(id) {
  return sessions.get(id) || null;
}

function appendBuffer(session, text) {
  if (!text) return;
  session.buffer.push(text);
  session.bufferBytes += Buffer.byteLength(text);
  while (session.bufferBytes > 300 * 1024 && session.buffer.length > 1) {
    const removed = session.buffer.shift();
    session.bufferBytes -= Buffer.byteLength(removed);
  }
}

function broadcast(session, payload) {
  const message = JSON.stringify(payload);
  for (const client of session.clients) {
    if (client.readyState === 1) {
      try { client.send(message); } catch {}
    }
  }
}

function history(session) {
  return session.buffer.join('');
}

function attach(ws, sessionId) {
  const session = sessions.get(sessionId);
  if (!session) {
    ws.send(JSON.stringify({ type: 'error', message: 'Terminal session not found.' }));
    ws.close();
    return null;
  }
  session.clients.add(ws);
  ws.send(JSON.stringify({ type: 'ready', session: publicSession(session), history: history(session) }));
  ws.on('close', () => session.clients.delete(ws));
  return session;
}

function resolveCd(session, target) {
  let value = (target || '').trim();
  if (!value) value = os.homedir();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1);
  }
  if (value === '~') value = os.homedir();
  else if (value.startsWith('~/')) value = path.join(os.homedir(), value.slice(2));
  const next = path.resolve(session.cwd, value);
  const stats = fs.statSync(next);
  if (!stats.isDirectory()) {
    const error = new Error('Not a directory.');
    error.code = 'ENOTDIR';
    throw error;
  }
  session.cwd = next;
  return next;
}

function run(session, command) {
  if (!session) return;
  if (session.child) {
    broadcast(session, { type: 'stderr', data: 'A command is still running in this session. Wait for it to finish.\r\n' });
    return;
  }
  const trimmed = String(command || '').trim();
  if (!trimmed) return;

  const cdMatch = trimmed.match(/^cd(?:\s+(.+))?$/);
  if (cdMatch) {
    try {
      const next = resolveCd(session, cdMatch[1] || '');
      broadcast(session, { type: 'stdout', data: '', cwd: next });
    } catch (error) {
      const message = error.code === 'ENOENT' ? 'Directory not found.' : error.message;
      appendBuffer(session, `cd: ${message}\r\n`);
      broadcast(session, { type: 'stderr', data: `cd: ${message}\r\n` });
      broadcast(session, { type: 'prompt', cwd: session.cwd });
    }
    return;
  }

  const shell = shellInfo();
  let child;
  try {
    child = spawn(shell.command, shell.args(trimmed), {
      cwd: session.cwd,
      env: {
        ...process.env,
        TERM: 'xterm-256color',
        COLORTERM: 'truecolor',
        REGEN4_SPACE: '1'
      },
      windowsHide: true
    });
  } catch (error) {
    broadcast(session, { type: 'stderr', data: `${error.message}\r\n` });
    broadcast(session, { type: 'exit', code: -1, cwd: session.cwd });
    return;
  }
  session.child = child;
  broadcast(session, { type: 'start', command: trimmed, cwd: session.cwd });
  child.stdout.on('data', (chunk) => {
    const data = chunk.toString();
    appendBuffer(session, data);
    broadcast(session, { type: 'stdout', data });
  });
  child.stderr.on('data', (chunk) => {
    const data = chunk.toString();
    appendBuffer(session, data);
    broadcast(session, { type: 'stderr', data });
  });
  child.on('error', (error) => {
    broadcast(session, { type: 'stderr', data: `${error.message}\r\n` });
  });
  child.on('close', (code, signal) => {
    session.child = null;
    broadcast(session, { type: 'exit', code, signal, cwd: session.cwd });
  });
}

function cancel(session) {
  if (!session?.child) return;
  killTree(session.child, 'SIGTERM');
  broadcast(session, { type: 'stderr', data: '\r\n^C\r\n' });
}

function removeSession(id) {
  const session = sessions.get(id);
  if (!session) return false;
  if (session.child) killTree(session.child, 'SIGTERM');
  for (const client of session.clients) {
    try { client.close(); } catch {}
  }
  sessions.delete(id);
  return true;
}

function shutdown() {
  for (const session of sessions.values()) {
    if (session.child) killTree(session.child, 'SIGTERM');
  }
}

module.exports = {
  createSession,
  listSessions,
  getSession,
  attach,
  run,
  cancel,
  removeSession,
  shutdown,
  publicSession
};
