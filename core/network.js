const os = require('os');
const { loadSettings } = require('./config');
const services = require('./services');
const tunnel = require('./tunnel');

function getAddresses() {
  const addresses = [];
  const interfaces = os.networkInterfaces();
  for (const [name, items] of Object.entries(interfaces)) {
    for (const item of items || []) {
      if (item.family !== 'IPv4' || item.internal) continue;
      addresses.push({ name, address: item.address });
    }
  }
  return addresses;
}

function primaryAddress() {
  return getAddresses()[0]?.address || null;
}

let reachabilityCache = new Map();

async function checkReachability(port, lanAddress) {
  if (!port) return { local: false, lan: false };
  const key = `${port}:${lanAddress || ''}`;
  const cached = reachabilityCache.get(key);
  if (cached && Date.now() - cached.at < 8000) return cached.value;
  const [local, lan] = await Promise.all([
    services.probePort(Number(port), '127.0.0.1', 400),
    lanAddress ? services.probePort(Number(port), lanAddress, 500) : Promise.resolve(false)
  ]);
  const value = { local, lan };
  reachabilityCache.set(key, { at: Date.now(), value });
  return value;
}

async function getNetwork(runtime = {}) {
  const settings = loadSettings();
  const addresses = getAddresses();
  const lan = primaryAddress();
  const port = runtime.port || settings.server.port;
  const list = await services.listServices();
  const [checked, lanReachable] = await Promise.all([
    Promise.all(list.map(async (service) => {
      const reachability = service.running
        ? await checkReachability(service.port, lan)
        : { local: false, lan: false };
      return {
        id: service.id,
        name: service.name,
        port: service.port,
        status: service.status,
        running: service.running,
        localReachable: reachability.local,
        lanReachable: reachability.lan
      };
    })),
    lan ? services.probePort(Number(port), lan, 500) : Promise.resolve(false)
  ]);
  const tunnelStatus = tunnel.status();
  return {
    hostname: os.hostname(),
    mode: settings.server.accessMode,
    bind: runtime.host || settings.server.host,
    port,
    addresses,
    primaryAddress: lan,
    localUrls: [`http://127.0.0.1:${port}`],
    networkUrls: lan ? [`http://${lan}:${port}`] : [],
    dashboard: {
      localReachable: true,
      lanReachable
    },
    tunnel: tunnelStatus,
    publicUrl: tunnelStatus.hostname && tunnelStatus.running ? `https://${tunnelStatus.hostname}` : null,
    services: checked,
    tunnelExposureNote: 'Regen4 does not expose services through the tunnel automatically. Only hostnames configured in your Cloudflare Tunnel ingress rules are reachable remotely.'
  };
}

function clearReachabilityCache() {
  reachabilityCache = new Map();
}

module.exports = { getAddresses, primaryAddress, getNetwork, clearReachabilityCache };
