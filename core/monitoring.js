const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const { PATHS } = require('./paths');
const { commandExists, capture } = require('./exec');

const history = [];
const MAX_HISTORY = 90;
let lastCpuSample = null;
let lastHistoryPush = 0;
let tempCache = { at: 0, value: null };
let batteryCache = { at: 0, value: null };
let hasTermuxBattery = null;

function readCpuSample() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const times = cpu.times;
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { idle, total, cores: cpus.length };
}

function sampleCpu() {
  const current = readCpuSample();
  let percent = null;
  if (lastCpuSample) {
    const totalDelta = current.total - lastCpuSample.total;
    const idleDelta = current.idle - lastCpuSample.idle;
    if (totalDelta > 0) {
      percent = Math.max(0, Math.min(100, Math.round((1 - idleDelta / totalDelta) * 100)));
    }
  }
  lastCpuSample = current;
  return { percent, cores: current.cores };
}

function readMemory() {
  let total = os.totalmem();
  let available = os.freemem();
  try {
    const info = fs.readFileSync('/proc/meminfo', 'utf8');
    const values = {};
    for (const line of info.split('\n')) {
      const match = line.match(/^(\w+):\s+(\d+)\s+kB/);
      if (match) values[match[1]] = Number(match[2]) * 1024;
    }
    if (values.MemTotal) total = values.MemTotal;
    if (values.MemAvailable) available = values.MemAvailable;
    else if (values.MemFree) available = values.MemFree;
  } catch {}
  const used = Math.max(0, total - available);
  return {
    total,
    used,
    available,
    percent: total > 0 ? Math.round((used / total) * 100) : null
  };
}

async function readStorage() {
  const target = PATHS.home;
  try {
    const stats = await fsp.statfs(target);
    const blockSize = Number(stats.bsize);
    const total = Number(stats.blocks) * blockSize;
    const available = Number(stats.bavail) * blockSize;
    const used = Math.max(0, total - available);
    return {
      path: target,
      total,
      used,
      available,
      percent: total > 0 ? Math.round((used / total) * 100) : null
    };
  } catch {
    return { path: target, total: null, used: null, available: null, percent: null };
  }
}

async function readTemperature() {
  const now = Date.now();
  if (now - tempCache.at < 15000) return tempCache.value;
  let value = null;
  try {
    const base = '/sys/class/thermal';
    const zones = await fsp.readdir(base);
    const readings = [];
    for (const zone of zones) {
      if (!zone.startsWith('thermal_zone')) continue;
      try {
        const raw = (await fsp.readFile(path.join(base, zone, 'temp'), 'utf8')).trim();
        let celsius = Number(raw);
        if (!Number.isFinite(celsius)) continue;
        if (Math.abs(celsius) > 1000) celsius = celsius / 1000;
        if (celsius > -20 && celsius < 150) readings.push(celsius);
      } catch {}
    }
    if (readings.length) value = Math.round(Math.max(...readings) * 10) / 10;
  } catch {}
  tempCache = { at: now, value };
  return value;
}

async function readBatteryFromSysfs() {
  const candidates = [
    '/sys/class/power_supply/battery/capacity',
    '/sys/class/power_supply/Battery/capacity'
  ];
  for (const file of candidates) {
    try {
      const level = Number((await fsp.readFile(file, 'utf8')).trim());
      if (!Number.isFinite(level)) continue;
      let charging = null;
      for (const statusFile of ['/sys/class/power_supply/battery/status', '/sys/class/power_supply/Battery/status']) {
        try {
          const status = (await fsp.readFile(statusFile, 'utf8')).trim().toLowerCase();
          charging = ['charging', 'full'].includes(status);
          break;
        } catch {}
      }
      return { level: Math.max(0, Math.min(100, Math.round(level))), charging, source: 'sysfs' };
    } catch {}
  }
  return null;
}

async function readBattery() {
  const now = Date.now();
  if (now - batteryCache.at < 30000) return batteryCache.value;
  let value = null;
  if (hasTermuxBattery === null) hasTermuxBattery = commandExists('termux-battery-status');
  if (hasTermuxBattery) {
    const result = await capture('termux-battery-status', [], { timeout: 5000 });
    if (result.ok && result.stdout.trim()) {
      try {
        const data = JSON.parse(result.stdout.trim());
        if (Number.isFinite(Number(data.percentage))) {
          const status = String(data.status || '').toUpperCase();
          value = {
            level: Math.max(0, Math.min(100, Math.round(Number(data.percentage)))),
            charging: ['CHARGING', 'FULL'].includes(status),
            status,
            temperature: Number.isFinite(Number(data.temperature)) ? Number(data.temperature) : null,
            source: 'termux-api'
          };
        }
      } catch {}
    }
  }
  if (!value) value = await readBatteryFromSysfs();
  batteryCache = { at: now, value };
  return value;
}

function pushHistory(cpu, memory) {
  const now = Date.now();
  if (cpu === null || memory.percent === null) return;
  if (now - lastHistoryPush < 2500) return;
  lastHistoryPush = now;
  history.push({ ts: now, cpu, mem: memory.percent });
  while (history.length > MAX_HISTORY) history.shift();
}

async function getMetrics() {
  const cpu = sampleCpu();
  const memory = readMemory();
  const [storage, temperature, battery] = await Promise.all([
    readStorage(),
    readTemperature(),
    readBattery()
  ]);
  pushHistory(cpu.percent, memory);
  return {
    sampledAt: new Date().toISOString(),
    cpu: { percent: cpu.percent, cores: cpu.cores },
    memory,
    storage,
    temperature,
    battery,
    uptime: { process: Math.round(process.uptime()), system: Math.round(os.uptime()) },
    history: history.slice()
  };
}

function seed() {
  lastCpuSample = readCpuSample();
}

seed();

module.exports = { getMetrics, history };
