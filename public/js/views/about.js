import { api } from '../api.js';
import { t, localizeError, formatUptime } from '../i18n.js';
import {
  icon,
  escapeHtml,
  escapeAttr,
  badge,
  loadingBlock,
  errorState
} from '../ui.js';

function infoRow(label, value, mono = false) {
  return `<div class="component-row"><span>${escapeHtml(label)}</span><span class="${mono ? 'mono' : ''}">${escapeHtml(value || '—')}</span></div>`;
}

export function mount(root) {
  let disposed = false;
  let data = null;
  let loaded = false;
  let failed = null;

  root.innerHTML = `<div class="page-head">
      <div>
        <h2 class="page-title">${escapeHtml(t('about.title'))}</h2>
        <p class="page-sub">${escapeHtml(t('about.subtitle'))}</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-outline" data-action="refresh">${icon('refresh', 16)}${escapeHtml(t('common.refresh'))}</button>
      </div>
    </div>
    <div data-about-body>${loadingBlock(t('common.loading'))}</div>`;

  const body = root.querySelector('[data-about-body]');

  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="refresh"]') || event.target.closest('[data-retry]')) load();
  });

  function render() {
    if (!loaded) {
      body.innerHTML = failed ? errorState(localizeError(failed)) : loadingBlock(t('common.loading'));
      return;
    }
    const runtime = data.runtime || {};
    const paths = data.paths || {};
    const components = data.components || {};
    const componentEntries = Object.entries(components);
    const accessMode = data.accessMode === 'tunnel' ? t('network.modeTunnel') : t('network.modeLocal');
    const repository = data.repository
      ? `<a class="panel-link" href="${escapeAttr(data.repository)}" target="_blank" rel="noopener noreferrer">${escapeHtml(data.repository)}${icon('external', 12)}</a>`
      : escapeHtml(t('about.repositoryNotConfigured'));

    body.innerHTML = `<div class="panel about-hero">
      <div class="about-mark"><img src="logo.png" alt="" width="52" height="52"></div>
      <div style="min-width:0;flex:1">
        <h1 class="about-title">${escapeHtml(data.product || t('common.appName'))}</h1>
        <p class="about-desc">${escapeHtml(t('about.descriptionValue'))}</p>
        <div class="about-badges">
          ${badge(`v${data.version || '—'}`, 'success')}
          ${badge(accessMode)}
          ${badge(runtime.node || t('about.notDetected'))}
        </div>
      </div>
      <div style="text-align:right;flex:none">
        <div class="faint" style="font-size:10px;letter-spacing:.09em;text-transform:uppercase">${escapeHtml(t('about.uptime'))}</div>
        <div class="mono" style="font-size:14px;margin-top:3px">${escapeHtml(formatUptime(data.uptime || 0))}</div>
      </div>
    </div>

    <div class="about-grid">
      <div class="panel"><div class="panel-head"><h2 class="panel-title">${escapeHtml(t('about.productInfo'))}</h2></div><div class="panel-body" style="padding-top:12px">
        ${infoRow(t('about.product'), data.product || t('common.appName'))}
        ${infoRow(t('about.version'), data.version || '—', true)}
        ${infoRow(t('about.description'), t('about.descriptionValue'))}
        ${infoRow(t('about.license'), data.license || t('about.licenseNotSpecified'))}
        ${infoRow(t('about.accessMode'), accessMode)}
        <div class="component-row"><span>${escapeHtml(t('about.repository'))}</span><span>${repository}</span></div>
      </div></div>

      <div class="panel"><div class="panel-head"><h2 class="panel-title">${escapeHtml(t('about.runtimeInfo'))}</h2></div><div class="panel-body" style="padding-top:12px">
        ${infoRow(t('about.nodeRuntime'), runtime.node, true)}
        ${infoRow(t('about.platform'), runtime.platform, true)}
        ${infoRow(t('about.architecture'), runtime.arch, true)}
        ${infoRow(t('about.hostname'), runtime.hostname, true)}
        ${infoRow(t('about.processId'), runtime.pid, true)}
      </div></div>

      <div class="panel"><div class="panel-head"><h2 class="panel-title">${escapeHtml(t('about.componentVersions'))}</h2></div><div class="panel-body" style="padding-top:12px">
        ${componentEntries.length
          ? componentEntries.map(([name, version]) => infoRow(name, version, true)).join('')
          : `<p class="faint" style="font-size:12px;margin:0">${escapeHtml(t('about.notDetected'))}</p>`}
      </div></div>

      <div class="panel"><div class="panel-head"><h2 class="panel-title">${escapeHtml(t('about.paths'))}</h2></div><div class="panel-body" style="padding-top:12px">
        ${infoRow(t('about.projectPath'), paths.project, true)}
        ${infoRow(t('about.homePath'), paths.home, true)}
        ${infoRow(t('about.dataPath'), paths.data, true)}
        ${infoRow(t('settings.logPath'), paths.logs, true)}
      </div></div>

      <div class="panel" style="grid-column:1/-1"><div class="panel-head"><h2 class="panel-title">${escapeHtml(t('about.credits'))}</h2></div><div class="panel-body">
        <p style="margin:0 0 13px;color:var(--muted);font-size:12.5px">${escapeHtml(t('about.creditsBody'))}</p>
        <div class="credits">
          ${[t('about.creditOpenSource'), t('about.creditTermux'), t('about.creditLocal')].map((credit) => `<div class="credit">${icon('checkCircle', 15)}<span>${escapeHtml(credit)}</span></div>`).join('')}
        </div>
      </div></div>
    </div>`;
  }

  async function load() {
    try {
      const next = await api.get('/about');
      if (disposed) return;
      data = next;
      loaded = true;
      failed = null;
      render();
    } catch (error) {
      if (disposed) return;
      failed = error;
      loaded = false;
      render();
    }
  }

  load();

  return () => {
    disposed = true;
  };
}
