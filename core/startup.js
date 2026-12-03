#!/usr/bin/env node
const readline = require('readline');
const packageJson = require('../package.json');

const color = process.env.NO_COLOR || !process.stdout.isTTY
  ? { accent: (s) => s, dim: (s) => s, bold: (s) => s, red: (s) => s, yellow: (s) => s, green: (s) => s }
  : {
      accent: (s) => `\x1b[38;2;163;230;53m${s}\x1b[0m`,
      dim: (s) => `\x1b[2m${s}\x1b[0m`,
      bold: (s) => `\x1b[1m${s}\x1b[0m`,
      red: (s) => `\x1b[31m${s}\x1b[0m`,
      yellow: (s) => `\x1b[33m${s}\x1b[0m`,
      green: (s) => `\x1b[32m${s}\x1b[0m`
    };

function banner() {
  console.log('');
  console.log(`  ${color.accent('▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄')}`);
  console.log(`  ${color.accent('█')} ${color.bold('REGEN4 SPACE')}  ${color.dim('Android Server Platform')}`);
  console.log(`  ${color.accent('▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀')}`);
  console.log('');
}

function parseArgs(argv) {
  const options = { mode: null, host: null, port: null, help: false, version: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--mode' || arg === '-m') options.mode = argv[++i];
    else if (arg.startsWith('--mode=')) options.mode = arg.slice(7);
    else if (arg === '--host') options.host = argv[++i];
    else if (arg.startsWith('--host=')) options.host = arg.slice(7);
    else if (arg === '--port' || arg === '-p') options.port = argv[++i];
    else if (arg.startsWith('--port=')) options.port = arg.slice(7);
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--version' || arg === '-v') options.version = true;
    else if (arg === '--local') options.mode = 'local';
    else if (arg === '--tunnel') options.mode = 'tunnel';
  }
  return options;
}

function usage() {
  console.log(`Usage: Regen4 [options]

Start Regen4 Space and choose how services are exposed.

Options:
  -m, --mode <local|tunnel>   Start directly in the selected access mode
      --host <address>        Override the bind address
  -p, --port <port>           Override the dashboard port
      --local                 Same as --mode local
      --tunnel                Same as --mode tunnel
  -h, --help                  Show this help
  -v, --version               Show the version

Without options, Regen4 opens the interactive access-mode menu.`);
}

function question(rl, prompt) {
  return new Promise((resolve) => rl.question(prompt, resolve));
}

async function selectMode() {
  banner();
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    if (!process.stdin.isTTY) {
      throw new Error('No interactive terminal detected. Use --mode local or --mode tunnel.');
    }
    while (true) {
      console.log('  Select access mode:\n');
      console.log(`  ${color.accent('[1]')} Local Network`);
      console.log(`  ${color.accent('[2]')} Cloudflare Tunnel`);
      console.log('');
      console.log(`  ${color.accent('[0]')} Exit`);
      console.log('');
      const answer = (await question(rl, '  Select: ')).trim();
      if (answer === '1') return 'local';
      if (answer === '2') return 'tunnel';
      if (answer === '0' || answer.toLowerCase() === 'q') return null;
      console.log(`  ${color.yellow('Please select 1, 2 or 0.')}\n`);
    }
  } finally {
    rl.close();
  }
}

function printStarted(result, mode) {
  const { runtime } = result;
  const { getAddresses } = require('./network');
  const { loadSettings } = require('./config');
  const auth = require('./auth');
  const tunnel = require('./tunnel');
  console.log('');
  console.log(`  ${color.green('● Regen4 Space is running')}  ${color.dim(`v${packageJson.version}`)}`);
  console.log(`  ${color.dim('Mode:')} ${mode === 'tunnel' ? 'Cloudflare Tunnel' : 'Local Network'}`);
  console.log('');
  console.log(`  Dashboard   ${color.accent(`http://127.0.0.1:${runtime.port}`)}`);
  if (mode === 'local') {
    const addresses = getAddresses();
    if (addresses.length) {
      for (const item of addresses) {
        console.log(`  LAN         ${color.accent(`http://${item.address}:${runtime.port}`)} ${color.dim(`(${item.name})`)}`);
      }
    } else {
      console.log(`  LAN         ${color.yellow('No local IPv4 address detected.')}`);
    }
    console.log(`  ${color.dim('Services are exposed only when they listen on a network interface.')}`);
  } else {
    const settings = loadSettings();
    const now = tunnel.status();
    if (!now.installed) {
      console.log(`  Tunnel      ${color.red('cloudflared is not installed.')}`);
      console.log(`  ${color.dim('Install cloudflared, then start the tunnel from the Network page.')}`);
    } else if (!tunnel.configured(settings)) {
      console.log(`  Tunnel      ${color.yellow('Not configured.')}`);
      console.log(`  ${color.dim('Add a Cloudflare Tunnel token in Settings → Security or Server.')}`);
    } else if (now.running && now.hostname) {
      console.log(`  Public      ${color.accent(`https://${now.hostname}`)}`);
    } else if (now.running) {
      console.log(`  Tunnel      ${color.green('Connected')} ${color.dim('(public hostname not recorded in settings)')}`);
    } else {
      console.log(`  Tunnel      ${color.red(now.error || 'Not connected.')}`);
    }
    console.log(`  ${color.dim('Only services configured in your Cloudflare ingress rules are exposed.')}`);
  }
  if (auth.setupRequired()) {
    console.log('');
    console.log(`  ${color.yellow('First run:')} open the dashboard to create the administrator account.`);
  }
  console.log('');
  console.log(`  ${color.dim('Press Ctrl+C to stop Regen4 Space.')}`);
  console.log('');
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    usage();
    return;
  }
  if (options.version) {
    console.log(`Regen4 Space ${packageJson.version}`);
    return;
  }
  if (options.mode && !['local', 'tunnel'].includes(options.mode)) {
    console.error(`Unknown mode "${options.mode}". Use local or tunnel.`);
    process.exitCode = 1;
    return;
  }

  const mode = options.mode || await selectMode();
  if (!mode) {
    console.log('  Bye.');
    return;
  }

  if (mode === 'tunnel' && process.stdin.isTTY) banner();

  const { start } = require('../server');
  let result;
  try {
    result = await start({
      mode,
      host: options.host || undefined,
      port: options.port || undefined
    });
  } catch (error) {
    console.error('');
    console.error(`  ${color.red('Unable to start Regen4 Space:')} ${error.message}`);
    console.error('');
    process.exitCode = 1;
    return;
  }

  printStarted(result, mode);

  let closing = false;
  const shutdown = async (signal) => {
    if (closing) return;
    closing = true;
    console.log(`\n  ${color.dim(`Received ${signal}. Shutting down…`)}`);
    try {
      await result.close();
    } catch {}
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error(`Regen4 Space failed: ${error.message}`);
  process.exit(1);
});
