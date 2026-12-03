const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const HOME = os.homedir();
const TERMUX_HOME = process.env.PREFIX && process.env.PREFIX.includes('com.termux')
  ? path.dirname(path.dirname(process.env.PREFIX))
  : null;

const PATHS = {
  root: ROOT,
  home: HOME,
  configDir: path.join(ROOT, 'config'),
  settingsFile: path.join(ROOT, 'config', 'settings.json'),
  publicDir: path.join(ROOT, 'public'),
  dataDir: path.join(ROOT, 'data'),
  logsDir: path.join(ROOT, 'data', 'logs'),
  logFile: path.join(ROOT, 'data', 'logs', 'app.log'),
  cacheDir: path.join(ROOT, 'data', 'cache'),
  stateDir: path.join(ROOT, 'data', 'state'),
  appsDir: path.join(ROOT, 'data', 'apps'),
  sessionsFile: path.join(ROOT, 'data', 'state', 'sessions.json'),
  servicesFile: path.join(ROOT, 'data', 'state', 'services.json'),
  appsStateFile: path.join(ROOT, 'data', 'state', 'apps.json'),
  terminalHintFile: path.join(ROOT, 'data', 'state', 'terminal.json'),
  termuxHome: TERMUX_HOME
};

function ensureDirs() {
  for (const dir of [PATHS.configDir, PATHS.logsDir, PATHS.cacheDir, PATHS.stateDir, PATHS.appsDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

module.exports = { PATHS, ensureDirs };
