import { api } from '../api.js';
import { t, localizeError, localizedStatus, formatDateTime } from '../i18n.js';
import {
  icon,
  escapeHtml,
  escapeAttr,
  statusDot,
  statusBadge,
  badge,
  loadingBlock,
  errorState,
  toast,
  copyText,
  setBusy
} from '../ui.js';

const MODE_INFO = {
  local: {
    icon: 'wifi',
    titleKey: 'network.modeLocal',
    descKey: 'network.localModeDesc'
  },
  tunnel: {
    icon: 'cloud',
    titleKey: 'network.modeTunnel',
    descKey: 'network.tunnelModeDesc'
  }
};

export function mount(root) {
  let disposed = false;
  let data = null;
  let loaded = false;
  let failed = null;
  let modeSaving = false;
  let polling = false;
  let timer = null;
  let lastSignature = '';
  let pendingMode = null;

  root.innerHTML = `<div class="page-head">
      <div>
        <h2 class="page-title">${escapeHtml(t('network.title'))}</h2>
        <p class="page-sub">${escapeHtml(t('network.subtitle'))}</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-outline" data-action="refresh">${icon('refresh', 16)}${escapeHtml(t('common.refresh'))}</button>
      </div>
    </div>
    <div data-network-body>${loadingBlock(t('common.loading'))}</div>`;

  const body = root.querySelector('[data-network-body]');

  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="refresh"]')) {
      load(true);
      return;
    }
    if (event.target.closest('[data-retry]')) {
      load();
      return;
    }
    const copyButton = event.target.closest('[data-copy]');
    if (copyButton) {
      copyText(copyButton.dataset.copy);
      return;
    }
    const modeCard = event.target.closest('[data-mode]');
    if (modeCard) {
      switchMode(modeCard.dataset.mode);
      return;
    }
    const tunnelAction = event.target.closest('[data-tunnel-action]');
    if (tunnelAction) {
      runTunnelAction(tunnelAction.dataset.tunnelAction, tunnelAction);
    }
  });

  function reachCell(reachable) {
    return `<span class="cell-state">${statusDot(reachable ? 'online' : 'offline')}${escapeHtml(t(reachable ? 'network.accessible' : 'network.notAccessible'))}</span>`;
  }

  function tunnelCell(tunnel) {
    if (!tunnel || !tunnel.running) {
      return `<span class="cell-state">${statusDot('offline')}${escapeHtml(t('network.notAccessible'))}</span>`;
    }
    return `<span class="cell-state">${statusDot('not-configured')}${escapeHtml(t('network.requiresIngress'))}</span>`;
  }

  function linkRow(label, url, tone = '') {
    return `<div class="addr-row">
      <div style="min-width:0">
        <div class="faint" style="font-size:10px;letter-spacing:.08em;text-transform:uppercase">${escapeHtml(label)}</div>
        <a class="mono" href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer" style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block">${escapeHtml(url)}</a>
      </div>
      ${tone ? badge(tone, 'success') : ''}
      <button type="button" class="icon-btn" data-copy="${escapeAttr(url)}" title="${escapeAttr(t('common.copy'))}" aria-label="${escapeAttr(t('common.copy'))}">${icon('copy', 15)}</button>
    </div>`;
  }

  function render() {
    if (!loaded) {
      body.innerHTML = failed ? errorState(localizeError(failed)) : loadingBlock(t('common.loading'));
      return;
    }
    const signature = JSON.stringify(data);
    if (signature === lastSignature) return;
    lastSignature = signature;
    const previousLog = body.querySelector('.tunnel-log');
    const logScroll = previousLog?.scrollTop || 0;
    const tunnel = data.tunnel || {};
    const running = Boolean(tunnel.running);
    const tunnelError = tunnel.status === 'error' ? tunnel.error : null;
    const canStart = tunnel.installed && tunnel.configured && !running;
    const canStop = running || tunnel.status === 'starting';
    const localUrls = data.localUrls || [];
    const networkUrls = data.networkUrls || [];
    const addresses = data.addresses || [];
    const services = data.services || [];

    body.innerHTML = `<div class="panel">
        <div class="panel-head">
          <div>
            <h2 class="panel-title">${escapeHtml(t('network.accessMode'))}</h2>
            <p class="panel-hint">${escapeHtml(t('network.accessModeHint'))}</p>
          </div>
          ${badge(pendingMode ? t('network.pendingMode') : data.mode === 'tunnel' ? t('network.modeTunnel') : t('network.modeLocal'), pendingMode ? 'warn' : 'success')}
        </div>
        <div class="panel-body">
          <div class="mode-cards">
            ${Object.entries(MODE_INFO).map(([mode, info]) => `<button type="button" class="mode-card${data.mode === mode ? ' active' : ''}" data-mode="${mode}"${modeSaving ? ' aria-busy="true"' : ''}>
              <span class="mode-radio"></span>
              <span style="min-width:0">
                <h3>${icon(info.icon, 15)} ${escapeHtml(t(info.titleKey))}</h3>
                <p>${escapeHtml(t(info.descKey))}</p>
                ${data.mode === mode ? badge(t(pendingMode === mode ? 'network.pendingMode' : 'network.currentMode'), pendingMode === mode ? 'warn' : 'success') : ''}
              </span>
            </button>`).join('')}
          </div>
          <div class="callout mt-16">${icon('info', 17)}<div>${escapeHtml(t('network.modeRestartNote'))}</div></div>
        </div>
      </div>

      <div class="network-grid mt-16">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">${escapeHtml(t('network.accessUrls'))}</h2>
              <p class="panel-hint">${escapeHtml(t('network.accessUrlsHint'))}</p>
            </div>
          </div>
          <div class="panel-body" style="padding-top:8px">
            <div class="addr-list">
              ${localUrls.map((url) => linkRow(t('network.local'), url)).join('')}
              ${networkUrls.map((url) => linkRow(t('network.localNetwork'), url, t('network.primary'))).join('')}
              ${data.publicUrl ? linkRow(t('network.publicTunnel'), data.publicUrl) : ''}
            </div>
            ${!localUrls.length && !networkUrls.length && !data.publicUrl ? `<div class="faint" style="font-size:12px">${escapeHtml(t('network.noUrls'))}</div>` : ''}
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">${escapeHtml(t('network.interfaces'))}</h2>
              <p class="panel-hint">${escapeHtml(t('network.interfacesHint'))}</p>
            </div>
          </div>
          <div class="panel-body" style="padding-top:8px">
            <div class="info-grid">
              <div class="kv"><dt>${escapeHtml(t('network.hostname'))}</dt><dd class="mono">${escapeHtml(data.hostname || '—')}</dd></div>
              <div class="kv"><dt>${escapeHtml(t('network.bind'))}</dt><dd class="mono">${escapeHtml(data.bind || '—')}:${escapeHtml(data.port || '—')}</dd></div>
            </div>
            ${addresses.length
              ? `<div class="addr-list mt-16">${addresses.map((item) => `<div class="addr-row"><div><div class="faint" style="font-size:10px;letter-spacing:.06em">${escapeHtml(item.name)}</div><span class="mono" style="font-size:12px">${escapeHtml(item.address)}</span></div><button type="button" class="icon-btn" data-copy="${escapeAttr(item.address)}" title="${escapeAttr(t('common.copy'))}" aria-label="${escapeAttr(t('common.copy'))}">${icon('copy', 15)}</button></div>`).join('')}</div>`
              : `<div class="faint mt-16" style="font-size:12px">${escapeHtml(t('network.noInterfaces'))}</div>`}
          </div>
        </div>
      </div>

      <div class="panel mt-16">
        <div class="panel-head">
          <div>
            <h2 class="panel-title">${escapeHtml(t('network.reachability'))}</h2>
            <p class="panel-hint">${escapeHtml(t('network.reachabilityHint'))}</p>
          </div>
        </div>
        ${services.length
          ? `<div class="table-wrap" style="border-left:0;border-right:0;border-bottom:0;border-radius:0">
              <table class="data-table">
                <thead><tr><th>${escapeHtml(t('network.service'))}</th><th>${escapeHtml(t('network.port'))}</th><th>${escapeHtml(t('network.local'))}</th><th>${escapeHtml(t('network.localNetwork'))}</th>${data.mode === 'tunnel' ? `<th>${escapeHtml(t('network.tunnel'))}</th>` : ''}<th>${escapeHtml(t('common.status'))}</th></tr></thead>
                <tbody>${services.map((service) => `<tr>
                  <td><strong>${escapeHtml(service.name)}</strong></td>
                  <td class="mono">${service.port ? escapeHtml(service.port) : '—'}</td>
                  <td>${reachCell(service.localReachable)}</td>
                  <td>${reachCell(service.lanReachable)}</td>
                  ${data.mode === 'tunnel' ? `<td>${tunnelCell(tunnel)}</td>` : ''}
                  <td><span class="cell-state">${statusDot(service.status)}${escapeHtml(localizedStatus(service.status))}</span></td>
                </tr>`).join('')}</tbody>
              </table>
            </div>`
          : `<div class="panel-body"><div class="faint" style="font-size:12px">${escapeHtml(t('network.noServices'))}</div></div>`}
      </div>

      <div class="panel mt-16">
        <div class="panel-head">
          <div>
            <h2 class="panel-title">${escapeHtml(t('network.tunnel'))}</h2>
            <p class="panel-hint">${escapeHtml(t('network.tunnelHint'))}</p>
          </div>
          <div class="page-actions">
            ${statusBadge(tunnel.status || 'stopped')}
            <button type="button" class="btn btn-sm btn-outline" data-tunnel-action="start"${canStart ? '' : ' disabled'}>${icon('play', 13)}${escapeHtml(t('services.start'))}</button>
            <button type="button" class="btn btn-sm btn-outline" data-tunnel-action="restart"${tunnel.installed && tunnel.configured ? '' : ' disabled'}>${icon('rotate', 13)}${escapeHtml(t('services.restart'))}</button>
            <button type="button" class="btn btn-sm btn-danger" data-tunnel-action="stop"${canStop ? '' : ' disabled'}>${icon('square', 12)}${escapeHtml(t('services.stop'))}</button>
          </div>
        </div>
        <div class="panel-body">
          ${!tunnel.installed
            ? `<div class="callout error">${icon('alertTriangle', 17)}<div>${escapeHtml(t('network.tunnelNotInstalled'))}</div></div>`
            : !tunnel.configured
              ? `<div class="callout warn">${icon('alertTriangle', 17)}<div>${escapeHtml(t('network.tunnelNotConfigured'))} <a class="panel-link" href="#/settings">${escapeHtml(t('settings.title'))} ${icon('chevronRight', 12)}</a></div></div>`
              : ''}
          ${tunnelError ? `<div class="callout error mt-16">${icon('alertCircle', 17)}<div><strong>${escapeHtml(t('network.tunnelErrorLabel'))}</strong><div class="mono" style="font-size:11.5px;margin-top:4px">${escapeHtml(tunnelError)}</div></div></div>` : ''}
          <div class="info-grid mt-16">
            <div class="kv"><dt>${escapeHtml(t('common.status'))}</dt><dd>${statusBadge(tunnel.status || 'stopped')}</dd></div>
            <div class="kv"><dt>${escapeHtml(t('network.hostname'))}</dt><dd class="mono">${escapeHtml(tunnel.hostname || '—')}</dd></div>
            <div class="kv"><dt>${escapeHtml(t('services.processId'))}</dt><dd class="mono">${tunnel.pid ? escapeHtml(tunnel.pid) : '—'}</dd></div>
            <div class="kv"><dt>${escapeHtml(t('network.readyAt'))}</dt><dd>${tunnel.readyAt ? escapeHtml(formatDateTime(tunnel.readyAt)) : '—'}</dd></div>
          </div>
          ${data.publicUrl ? `<div class="addr-list mt-16">${linkRow(t('network.publicTunnel'), data.publicUrl)}</div>` : ''}
          <div class="callout mt-16">${icon('info', 17)}<div>${escapeHtml(t('network.tunnelNote'))}</div></div>
        </div>
        <div class="tunnel-log">${tunnel.logTail?.length ? escapeHtml(tunnel.logTail.join('\n')) : escapeHtml(t('network.noTunnelLogs'))}</div>
      </div>`;

    const nextLog = body.querySelector('.tunnel-log');
    if (nextLog && logScroll) nextLog.scrollTop = logScroll;
  }

  async function load(showError = false) {
    if (disposed || polling) return;
    polling = true;
    try {
      const next = await api.get('/network');
      if (disposed) return;
      data = next;
      loaded = true;
      failed = null;
      render();
    } catch (error) {
      if (disposed) return;
      failed = error;
      if (!loaded) render();
      else if (showError) toast(localizeError(error), 'error');
    } finally {
      polling = false;
    }
  }

  async function switchMode(mode) {
    if (!data || modeSaving || mode === data.mode) return;
    modeSaving = true;
    try {
      const result = await api.put('/network/mode', { mode });
      if (disposed) return;
      data.mode = result.mode;
      pendingMode = result.restartRequired ? result.mode : null;
      lastSignature = '';
      render();
      if (result.restartRequired) toast(t('network.restartRequired'), 'warn', 5600);
      else toast(t('network.modeSaved'), 'success');
      if (mode === 'tunnel' && !data.tunnel?.configured) toast(t('network.tunnelNeedsConfig'), 'warn', 5600);
    } catch (error) {
      if (!disposed) toast(localizeError(error), 'error');
    } finally {
      modeSaving = false;
    }
  }

  async function runTunnelAction(action, button) {
    if (!action) return;
    setBusy(button, true, '');
    try {
      const result = await api.post(`/network/tunnel/${encodeURIComponent(action)}`);
      if (disposed) return;
      if (result.tunnel) data.tunnel = result.tunnel;
      lastSignature = '';
      render();
      toast(t(action === 'stop' ? 'network.tunnelStopped' : action === 'restart' ? 'network.tunnelRestarted' : 'network.tunnelStarted'), 'success');
      await load();
    } catch (error) {
      if (!disposed) {
        setBusy(button, false);
        toast(localizeError(error), 'error');
        load();
      }
    }
  }

  load();
  timer = setInterval(() => {
    if (!document.hidden) load();
  }, 8000);

  return () => {
    disposed = true;
    clearInterval(timer);
  };
}

