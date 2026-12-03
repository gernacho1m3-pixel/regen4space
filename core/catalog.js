const catalog = [
  {
    id: 'nodejs',
    name: 'Node.js',
    kind: 'runtime',
    category: 'Runtime',
    summary: 'JavaScript runtime for server applications.',
    description: 'Node.js powers Regen4 Space and most of the applications in the App Center.',
    install: { type: 'pkg', package: 'nodejs-lts', fallback: 'nodejs' },
    update: { type: 'pkg', package: 'nodejs-lts' },
    check: { command: 'node' },
    version: { command: 'node', args: ['-v'] },
    repo: 'nodejs/node',
    notice: 'Regen4 Space itself requires Node.js 18 or newer.'
  },
  {
    id: 'python',
    name: 'Python',
    kind: 'runtime',
    category: 'Runtime',
    summary: 'Python interpreter for scripts and web services.',
    description: 'Run Python applications, tools and quick HTTP servers directly from Termux.',
    install: { type: 'pkg', package: 'python' },
    update: { type: 'pkg', package: 'python' },
    check: { command: 'python' },
    version: { command: 'python', args: ['--version'] },
    repo: 'python/cpython'
  },
  {
    id: 'php',
    name: 'PHP',
    kind: 'runtime',
    category: 'Runtime',
    summary: 'PHP runtime for classic web applications.',
    description: 'Run PHP applications and the PHP built-in development server.',
    install: { type: 'pkg', package: 'php' },
    update: { type: 'pkg', package: 'php' },
    check: { command: 'php' },
    version: { command: 'php', args: ['-v'] },
    repo: 'php/php-src'
  },
  {
    id: 'ssh',
    name: 'SSH Server',
    kind: 'service',
    category: 'Access',
    summary: 'Secure shell access to the device.',
    description: 'OpenSSH server for remote terminal access. The Termux SSH server listens on port 8022 by default.',
    install: { type: 'pkg', package: 'openssh' },
    update: { type: 'pkg', package: 'openssh' },
    check: { command: 'sshd' },
    repo: 'openssh/openssh-portable',
    service: {
      port: 8022,
      bind: '0.0.0.0',
      mode: 'daemon',
      command: 'sshd',
      args: [],
      stop: { command: 'pkill', args: ['sshd'] },
      note: 'Termux may require you to set a password with the passwd command before SSH login works.'
    }
  },
  {
    id: 'nginx',
    name: 'Nginx',
    kind: 'service',
    category: 'Web',
    summary: 'Lightweight web server and reverse proxy.',
    description: 'Nginx can serve static files or proxy local applications. Termux typically configures port 8080.',
    install: { type: 'pkg', package: 'nginx' },
    update: { type: 'pkg', package: 'nginx' },
    check: { command: 'nginx' },
    repo: 'nginx/nginx',
    service: {
      port: 8080,
      bind: '0.0.0.0',
      mode: 'daemon',
      command: 'nginx',
      args: [],
      stop: { command: 'nginx', args: ['-s', 'stop'] }
    }
  },
  {
    id: '9router',
    name: '9Router',
    kind: 'app',
    category: 'AI',
    summary: 'AI model router with an OpenAI-compatible API.',
    description: 'Run 9Router locally and connect coding assistants to supported AI providers. Its dashboard and API run on port 20128.',
    install: { type: 'npm', package: '9router' },
    update: { type: 'npm', package: '9router' },
    check: { command: '9router' },
    repo: 'decolua/9router',
    port: 20128,
    dataPath: '.9router',
    notice: 'Requires Node.js 20 or newer. The first login is managed inside the 9Router dashboard.',
    service: {
      port: 20128,
      bind: '0.0.0.0',
      mode: 'process',
      command: '9router',
      args: ['--port', '20128'],
      env: { HOSTNAME: '0.0.0.0', PORT: '20128' }
    }
  },
  {
    id: 'n8n',
    name: 'n8n',
    kind: 'app',
    category: 'Automation',
    summary: 'Workflow automation with a visual editor.',
    description: 'Self-hosted workflow automation. n8n listens on port 5678 and stores its data in the user home directory.',
    install: { type: 'npm', package: 'n8n' },
    update: { type: 'npm', package: 'n8n' },
    check: { command: 'n8n' },
    repo: 'n8n-io/n8n',
    port: 5678,
    dataPath: '.n8n',
    notice: 'Requires Node.js 20 or newer. Workflows are preserved in ~/.n8n across updates.',
    service: {
      port: 5678,
      bind: '0.0.0.0',
      mode: 'process',
      command: 'n8n',
      args: ['start'],
      env: { N8N_PORT: '5678', N8N_HOST: '0.0.0.0', N8N_LISTEN_ADDRESS: '0.0.0.0' }
    }
  },
  {
    id: 'nextcloud',
    name: 'Nextcloud',
    kind: 'app',
    category: 'Cloud',
    summary: 'Self-hosted file sync and collaboration suite.',
    description: 'Fetch the Nextcloud server source into the Regen4 apps directory. A working Nextcloud installation still requires PHP, a database and a web server configuration.',
    install: { type: 'git', repo: 'nextcloud/server', dir: 'nextcloud' },
    update: { type: 'git', dir: 'nextcloud' },
    check: { dir: 'nextcloud' },
    repo: 'nextcloud/server',
    port: 8080,
    experimental: true,
    notice: 'Advanced setup: Regen4 only retrieves the source. Complete the Nextcloud installation with PHP, a database and nginx or Apache.',
    service: null
  }
];

function getEntry(id) {
  return catalog.find((entry) => entry.id === id) || null;
}

module.exports = { catalog, getEntry };
