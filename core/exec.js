const { spawn, spawnSync } = require('child_process');

function commandExists(command) {
  try {
    if (process.platform === 'win32') {
      const result = spawnSync('where', [command], { stdio: 'ignore', windowsHide: true });
      return result.status === 0;
    }
    const result = spawnSync('sh', ['-c', `command -v ${command}`], { stdio: 'ignore' });
    return result.status === 0;
  } catch {
    return false;
  }
}

function capture(command, args = [], options = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd: options.cwd,
        env: { ...process.env, ...(options.env || {}) },
        windowsHide: true,
        shell: options.shell || false
      });
    } catch (error) {
      resolve({ ok: false, code: -1, stdout: '', stderr: error.message });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = options.timeout
      ? setTimeout(() => {
          if (!settled) {
            try { child.kill('SIGKILL'); } catch {}
          }
        }, options.timeout)
      : null;
    child.stdout?.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr?.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', (error) => {
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({ ok: false, code: -1, stdout, stderr: error.message });
    });
    child.on('close', (code) => {
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({ ok: code === 0, code, stdout, stderr });
    });
  });
}

function runStreaming(command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: { ...process.env, ...(options.env || {}) },
    detached: process.platform !== 'win32',
    windowsHide: true,
    shell: options.shell || false,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  return child;
}

function killTree(child, signal = 'SIGTERM') {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      return;
    }
    if (child.pid) process.kill(-child.pid, signal);
  } catch {
    try { child.kill(signal); } catch {}
  }
}

module.exports = { commandExists, capture, runStreaming, killTree };
