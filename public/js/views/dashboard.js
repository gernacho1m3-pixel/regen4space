import { api } from '../api.js';
import {
  t,
  localizeError,
  formatBytes,
  formatPercent,
  formatDate,
  formatUptime,
  localizedStatus
} from '../i18n.js';
import {
  icon,
  escapeHtml,
  statusDot,
  badge,
  loadingBlock,
  errorState,
  emptyState
} from '../ui.js';

function clampPercent(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  return Math.max(0, Math.min(100, Number(value)));
}

function gaugeColor(percent) {
  if (percent === null) return 'var(--faint)';
  if (percent >= 90) return 'var(--error)';
  if (percent >= 75) return 'var(--warn)';
  return 'var(--accent)';
}

function metricTone(percent) {
  if (percent === null) return '';
  if (percent >= 90) return 'error';
  if (percent >= 75) return 'warn';
  return 'success';
}

function gauge(percent, color) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const value = percent === null ? 0 : percent;
  const offset = circumference - (value / 100) * circumference;
  return `<div class="gauge" style="--gauge-color:${color}">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle class="gauge-track" cx="50" cy="50" r="${radius}"></circle>
      <circle class="gauge-value" cx="50" cy="50" r="${radius}" stroke-dasharray="${circumference.toFixed(3)}" stroke-dashoffset="${offset.toFixed(3)}"></circle>
    </svg>
    <div class="gauge-center">
      <span class="gauge-percent">${percent === null ? '—' : `${Math.round(percent)}%`}</span>
      <span class="gauge-unit">${escapeHtml(t('common.used'))}</span>
    </div>
  </div>`;
}

function metricCard({ label, iconName, percent, valueHtml, sub, footLabel, stateLabel, tone }) {
  return `<div class="panel metric">
    <div class="metric-top">
      <span class="metric-label">${icon(iconName, 15)}${escapeHtml(label)}</span>
      ${tone ? badge(stateLabel, `badge-${tone}`) : badge(stateLabel)}
    </div>
    <div class="metric-main">
      ${gauge(percent, gaugeColor(percent))}
      <div class="metric-info">
        <div class="metric-value">${valueHtml}</div>
        <div class="metric-sub">${escapeHtml(sub)}</div>
      </div>
    </div>
    <div class="metric-foot">
      <span class="metric-foot-label">${escapeHtml(footLabel)}</span>
      <span class="badge ${tone ? `badge-${tone}` : ''}">${escapeHtml(stateLabel)}</span>
    </div>
  </div>`;
}

function sparkline(values, color) {
  if (!values.length) return `<div class="spark-empty">${escapeHtml(t('dash.noHistory'))}</div>`;
  const width = 320;
  const height = 100;
  const pad = 6;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const points = values.map((value, index) => {
    const percent = clampPercent(value) ?? 0;
    const x = pad + index * step;
    const y = height - pad - (percent / 100) * (height - pad * 2);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  const line = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${point}`).join(' ');
  const area = `${line} L ${(width - pad).toFixed(1)} ${height - pad} L ${pad} ${height - pad} Z`;
  const grid = [25, 50, 75].map((y) => {
    const pos = height - pad - (y / 100) * (height - pad * 2);
    return `<line class="spark-grid" x1="${pad}" y1="${pos.toFixed(1)}" x2="${width - pad}" y2="${pos.toFixed(1)}"></line>`;
  }).join('');
  return `<svg class="spark" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
    ${grid}
    <path class="spark-area" d="${area}" fill="${color}"></path>
    <path class="spark-line" d="${line}" stroke="${color}"></path>
  </svg>`;
}

function loadStateLabel(percent, kind) {
  if (percent === null) return { label: t('common.unavailable'), tone: '' };
  if (kind === 'storage') {
    if (percent >= 90) return { label: t('dash.storageCritical'), tone: 'error' };
    if (percent >= 75) return { label: t('dash.storageLow'), tone: 'warn' };
    return { label: t('dash.storageNormal'), tone: 'success' };
  }
  if (kind === 'memory') {
    if (percent >= 90) return { label: t('dash.memoryHigh'), tone: 'error' };
    if (percent >= 75) return { label: t('dash.memoryHigh'), tone: 'warn' };
    return { label: t('dash.memoryNormal'), tone: 'success' };
  }
  if (percent >= 90) return { label: t('dash.loadCritical'), tone: 'error' };
  if (percent >= 75) return { label: t('dash.loadHigh'), tone: 'warn' };
  return { label: t('dash.loadNormal'), tone: 'success' };
}

function chartBlock({ title, values, color }) {
  const valid = values.filter((value) => value !== null && value !== undefined);
  const current = valid.length ? valid[valid.length - 1] : null;
  const peak = valid.length ? Math.max(...valid) : null;
  return `<div class="chart-block">
    <div class="chart-head">
      <div>
        <h3 class="chart-title">${escapeHtml(title)}</h3>
        <div class="chart-meta"><span>${escapeHtml(t('dash.peak'))} ${escapeHtml(formatPercent(peak))}</span><span>${escapeHtml(t('dash.current'))} ${escapeHtml(formatPercent(current))}</span></div>
      </div>
      <div class="chart-now">${escapeHtml(formatPercent(current))}</div>
    </div>
    ${sparkline(valid, color)}
  </div>`;
}

export function mount(root, ctx) {
  let disposed = false;
  let data = null;
  let failed = null;
  let timer = null;

  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-retry]')) load();
  });

  function pageHead() {
    const username = document.getElementById('user-name')?.textContent || 'admin';
    return `<div class="dash-head">
      <div>
        <h2 class="page-title">${escapeHtml(t('dash.overview'))}</h2>
        <p class="page-sub">${escapeHtml(t('dash.welcomeUser', { username }))}</p>
      </div>
      <span class="dash-date">${icon('clock', 14)}${escapeHtml(formatDate(new Date(), { weekday: 'long', month: 'short', day: 'numeric' }))}</span>
    </div>`;
  }

  function render() {
    if (disposed) return;
    if (!data) {
      root.innerHTML = pageHead() + (failed ? errorState(localizeError(failed)) : loadingBlock(t('common.loading')));
      return;
    }
    const metrics = data.metrics || {};
    const cpu = metrics.cpu || {};
    const memory = metrics.memory || {};
    const storage = metrics.storage || {};
    const battery = metrics.battery || null;
    const temperature = metrics.temperature;
    const network = data.network || {};
    const server = data.server || {};
    const uptime = metrics.uptime || {};

    const cpuPercent = clampPercent(cpu.percent);
    const memoryPercent = clampPercent(memory.percent);
    const storagePercent = clampPercent(storage.percent);
    const cpuState = loadStateLabel(cpuPercent, 'cpu');
    const memoryState = loadStateLabel(memoryPercent, 'memory');
    const storageState = loadStateLabel(storagePercent, 'storage');

    const cpuFoot = cpu.cores ? t('dash.coresCount', { count: cpu.cores }) : t('common.unavailable');
    const memoryFoot = memory.available !== null && memory.available !== undefined
      ? `${formatBytes(memory.available)} ${t('common.available')}`
      : t('common.unavailable');
    const storageFoot = storage.available !== null && storage.available !== undefined
      ? `${formatBytes(storage.available)} ${t('common.available')}`
      : t('common.unavailable');

    const running = (data.services || []).filter((service) => service.running && service.status === 'running');
    const history = metrics.history || [];
    const cpuHistory = history.map((entry) => entry.cpu);
    const memHistory = history.map((entry) => entry.mem);

    const batteryLabel = battery
      ? (battery.charging ? t('dash.charging') : t('dash.onBattery'))
      : t('dash.metricUnavailable');
    const address = network.primaryAddress || null;

    root.innerHTML = `${pageHead()}
      ${failed ? `<div class="callout error" style="margin-bottom:15px">${icon('alertCircle', 17)}<div>${escapeHtml(t('dash.refreshFailed'))}</div></div>` : ''}
      <div class="metrics-grid">
        ${metricCard({
          label: t('dash.cpu'),
          iconName: 'cpu',
          percent: cpuPercent,
          valueHtml: escapeHtml(formatPercent(cpuPercent)),
          sub: cpu.cores ? t('dash.coresCount', { count: cpu.cores }) : t('dash.metricUnavailable'),
          footLabel: cpuFoot,
          stateLabel: cpuState.label,
          tone: cpuState.tone
        })}
        ${metricCard({
          label: t('dash.memory'),
          iconName: 'memory',
          percent: memoryPercent,
          valueHtml: `${escapeHtml(formatBytes(memory.used))} <small>/ ${escapeHtml(formatBytes(memory.total))}</small>`,
          sub: memoryPercent === null ? t('dash.metricUnavailable') : `${formatPercent(memoryPercent)} ${t('common.used')}`,
          footLabel: memoryFoot,
          stateLabel: memoryState.label,
          tone: memoryState.tone
        })}
        ${metricCard({
          label: t('dash.storage'),
          iconName: 'hardDrive',
          percent: storagePercent,
          valueHtml: `${escapeHtml(formatBytes(storage.used))} <small>/ ${escapeHtml(formatBytes(storage.total))}</small>`,
          sub: storagePercent === null ? t('dash.metricUnavailable') : `${formatPercent(storagePercent)} ${t('common.used')}`,
          footLabel: storageFoot,
          stateLabel: storageState.label,
          tone: storageState.tone
        })}
      </div>

      <div class="stat-rail">
        <div class="stat">
          <div class="stat-icon">${icon('thermometer', 16)}</div>
          <div class="stat-body">
            <div class="stat-label">${escapeHtml(t('dash.temperature'))}</div>
            <div class="stat-value">${temperature === null || temperature === undefined ? '—' : `${escapeHtml(temperature)}°C`}</div>
            <div class="stat-sub">${escapeHtml(temperature === null || temperature === undefined ? t('dash.metricUnavailable') : t('common.normal'))}</div>
          </div>
        </div>
        <div class="stat">
          <div class="stat-icon">${icon('battery', 16)}</div>
          <div class="stat-body">
            <div class="stat-label">${escapeHtml(t('dash.battery'))}</div>
            <div class="stat-value">${battery ? `${escapeHtml(battery.level)}%` : '—'}</div>
            <div class="stat-sub">${escapeHtml(battery ? batteryLabel : t('dash.metricUnavailable'))}</div>
          </div>
        </div>
        <div class="stat">
          <div class="stat-icon">${icon('clock', 16)}</div>
          <div class="stat-body">
            <div class="stat-label">${escapeHtml(t('dash.uptime'))}</div>
            <div class="stat-value">${escapeHtml(formatUptime(uptime.system || 0))}</div>
            <div class="stat-sub">${escapeHtml(`${t('dash.serverUptime')} ${formatUptime(server.uptime || 0)}`)}</div>
          </div>
        </div>
        <div class="stat">
          <div class="stat-icon">${icon('wifi', 16)}</div>
          <div class="stat-body">
            <div class="stat-label">${escapeHtml(t('dash.localAddress'))}</div>
            <div class="stat-value">${address ? escapeHtml(address) : '—'}</div>
            <div class="stat-sub">${escapeHtml(address ? `Port ${network.port || server.port || ''}` : t('dash.noNetworkAddress'))}</div>
          </div>
        </div>
      </div>

      <div class="section-head">
        <h2>${escapeHtml(t('dash.systemMonitor'))}</h2>
        <span class="section-note">${escapeHtml(t(failed ? 'dash.stale' : 'dash.live'))}</span>
      </div>
      <div class="panel monitor">
        <div class="monitor-grid">
          ${chartBlock({ title: t('dash.cpuUsage'), values: cpuHistory, color: 'var(--accent)' })}
          ${chartBlock({ title: t('dash.ramUsage'), values: memHistory, color: 'var(--info)' })}
        </div>
      </div>

      <div class="section-head">
        <h2>${escapeHtml(t('dash.runningServices'))}</h2>
        <a class="panel-link" href="#/services">${escapeHtml(t('common.viewAll'))} ${icon('chevronRight', 14)}</a>
      </div>
      ${running.length
        ? `<div class="services-grid">${running.map((service) => `<a class="panel service-card" href="#/services">
            <div class="service-card-top">
              ${statusDot(service.status)}
              <span class="service-card-name">${escapeHtml(service.name)}</span>
              <span class="service-card-cat">${escapeHtml(service.category || '')}</span>
            </div>
            <div class="service-card-meta">
              <span>${icon('plug', 13)} <span class="mono">${service.port ? `:${escapeHtml(service.port)}` : t('common.notAvailable')}</span></span>
              ${service.version ? `<span class="mono">v${escapeHtml(service.version)}</span>` : ''}
            </div>
            <div class="service-card-foot">
              <span class="service-card-state">${statusDot(service.status)}${escapeHtml(localizedStatus(service.status))}</span>
              <span class="panel-link">${escapeHtml(t('common.manage'))} ${icon('chevronRight', 13)}</span>
            </div>
          </a>`).join('')}</div>`
        : emptyState({
            iconName: 'services',
            title: t('dash.noRunningServices'),
            message: t('dash.noRunningHint'),
            actionHtml: `<a class="btn btn-sm" href="#/services">${escapeHtml(t('dash.viewServices'))}</a>`
          })}
    `;
  }

  async function load() {
    if (disposed) return;
    try {
      const next = await api.get('/overview');
      if (disposed) return;
      data = next;
      failed = null;
      render();
    } catch (error) {
      if (disposed) return;
      failed = error;
      render();
    }
  }

  root.innerHTML = pageHead() + loadingBlock(t('common.loading'));
  load();
  timer = setInterval(load, 6000);

  return () => {
    disposed = true;
    if (timer) clearInterval(timer);
  };
}
