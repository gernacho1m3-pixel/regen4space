import { api } from '../api.js';
import {
  t,
  localizeError,
  localizeMessage,
  localizedStatus,
  formatDateTime,
  localizedLevel,
  catalogText
} from '../i18n.js';

function serviceDescription(service) {
  return catalogText(service.id, 'description', service.description || '');
}

function serviceNote(service) {
  return catalogText(service.id, 'note', service.note || '');
}
import {
  icon,
  escapeHtml,
  escapeAttr,
  statusDot,
  badge,
  loadingBlock,
  errorState,
  emptyState,
  toast,
  openModal,
  setBusy
} from '../ui.js';

function runtimeChip(app) {
  return `<div class="runtime-chip">
    ${statusDot(app.installed ? 'running' : 'not-installed')}
    <div class="runtime-chip-body">
      <div class="runtime-chip-name">${escapeHtml(app.name)}</div>
      <div class="runtime-chip-ver">${escapeHtml(app.installed ? `v${app.version || t('apps.versionUnknown')}` : t('services.runtimeMissing'))}</div>
    </div>
    ${app.installed
      ? badge(t('services.runtimeInstalled'), 'success')
      : `<a class="btn btn-sm btn-outline" href="#/apps">${escapeHtml(t('apps.installApp'))}</a>`}
  </div>`;
}

function serviceCard(service) {
  const installed = service.installed !== false && service.status !== 'not-installed';
  const running = service.running && service.status === 'running';
  const starting = service.status === 'starting';
  const actions = [];
  if (service.managed && service.restartable) {
    if (running || starting) {
      actions.push(`<button type="button" class="icon-btn" data-service-action="stop" data-service-id="${escapeAttr(service.id)}" title="${escapeAttr(t('services.stop'))}" aria-label="${escapeAttr(t('services.stop'))}">${icon('square', 15)}</button>`);
      actions.push(`<button type="button" class="icon-btn" data-service-action="restart" data-service-id="${escapeAttr(service.id)}" title="${escapeAttr(t('services.restart'))}" aria-label="${escapeAttr(t('services.restart'))}">${icon('rotate', 15)}</button>`);
    } else {
      actions.push(`<button type="button" class="btn btn-sm btn-outline" data-service-action="start" data-service-id="${escapeAttr(service.id)}">${icon('play', 13)}${escapeHtml(t('services.start'))}</button>`);
    }
  }
  actions.push(`<button type="button" class="icon-btn" data-service-details="${escapeAttr(service.id)}" title="${escapeAttr(t('services.detailsTitle'))}" aria-label="${escapeAttr(t('services.detailsTitle'))}">${icon('info', 16)}</button>`);

  return `<div class="panel service-card${running ? '' : ' is-down'}">
    <div class="service-card-top">
      ${statusDot(service.status)}
      <span class="service-card-name">${escapeHtml(service.name)}</span>
      <span class="service-card-cat">${escapeHtml(service.category || '')}</span>
    </div>
    <div class="service-card-meta">
      <span>${icon('plug', 13)} <span class="mono">${service.port ? `:${escapeHtml(service.port)}` : escapeHtml(t('common.notAvailable'))}</span></span>
      ${service.version ? `<span class="mono">v${escapeHtml(service.version)}</span>` : ''}
      ${service.pid ? `<span class="mono">PID ${escapeHtml(service.pid)}</span>` : ''}
      ${running && service.url ? `<span class="mono service-card-url" title="${escapeAttr(service.url)}">${escapeHtml(service.url)}</span>` : ''}
    </div>
    ${service.error ? `<div class="callout error" style="padding:8px 12px;font-size:11.5px">${icon('alertCircle', 15)}<div>${escapeHtml(localizeMessage(service.error))}</div></div>` : ''}
    <div class="service-card-foot">
      <span class="service-card-state">${statusDot(service.status)}${escapeHtml(localizedStatus(service.status))}</span>
      <div class="service-actions">
        ${installed || service.id === 'dashboard' ? '' : `<a class="btn btn-sm btn-outline" href="#/apps">${escapeHtml(t('services.installViaAppCenter'))}</a>`}
        ${actions.join('')}
      </div>
    </div>
  </div>`;
}

function actionMessage(verb, name) {
  if (verb === 'start') return t('services.startedMsg', { name });
  if (verb === 'stop') return t('services.stoppedMsg', { name });
  return t('services.restartedMsg', { name });
}

export function mount(root, ctx) {
  let disposed = false;
  let services = [];
  let runtimes = [];
  let loaded = false;
  let failed = null;
  let actionsInFlight = 0;
  let timer = null;

  root.innerHTML = `<div class="page-head">
      <div>
        <h2 class="page-title">${escapeHtml(t('services.title'))}</h2>
        <p class="page-sub">${escapeHtml(t('services.subtitle'))}</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-outline" data-action="refresh">${icon('refresh', 16)}${escapeHtml(t('common.refresh'))}</button>
      </div>
    </div>
    <div data-services-body>${loadingBlock(t('common.loading'))}</div>`;

  const body = root.querySelector('[data-services-body]');

  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="refresh"]')) {
      load();
      return;
    }
    if (event.target.closest('[data-retry]')) {
      load();
      return;
    }
    const actionButton = event.target.closest('[data-service-action]');
    if (actionButton) {
      runAction(actionButton.dataset.serviceId, actionButton.dataset.serviceAction, actionButton);
      return;
    }
    const detailButton = event.target.closest('[data-service-details]');
    if (detailButton) {
      openDetails(detailButton.dataset.serviceDetails);
    }
  });

  function render() {
    if (!loaded) {
      body.innerHTML = failed ? errorState(localizeError(failed)) : loadingBlock(t('common.loading'));
      return;
    }
    body.innerHTML = `<div class="section-head">
        <h2>${escapeHtml(t('services.runtimes'))}</h2>
        <a class="panel-link" href="#/apps">${escapeHtml(t('apps.title'))} ${icon('chevronRight', 13)}</a>
      </div>
      <p class="page-sub" style="margin:-5px 0 13px">${escapeHtml(t('services.runtimeHint'))}</p>
      ${runtimes.length
        ? `<div class="runtime-strip">${runtimes.map(runtimeChip).join('')}</div>`
        : emptyState({ iconName: 'apps', title: t('apps.noInstalled'), message: t('apps.noInstalledHint') })}
      <div class="section-head">
        <h2>${escapeHtml(t('services.servicesSection'))}</h2>
        <span class="section-note">${services.length}</span>
      </div>
      ${services.length
        ? `<div class="services-grid">${services.map(serviceCard).join('')}</div>`
        : emptyState({ iconName: 'services', title: t('services.noServices') })}
      <div class="callout mt-24">${icon('info', 17)}<div>${escapeHtml(t('services.appServiceNote'))}</div></div>`;
  }

  async function load() {
    if (disposed || actionsInFlight > 0) return;
    if (!loaded) render();
    try {
      const [serviceData, appData] = await Promise.all([
        api.get('/services'),
        api.get('/apps').catch(() => null)
      ]);
      if (disposed) return;
      services = Array.isArray(serviceData.services) ? serviceData.services : [];
      runtimes = (appData?.apps || []).filter((app) => app.kind === 'runtime');
      loaded = true;
      failed = null;
      render();
    } catch (error) {
      if (disposed) return;
      failed = error;
      render();
    }
  }

  async function runAction(id, verb, button) {
    if (!id || !verb || actionsInFlight > 0) return;
    const service = services.find((item) => item.id === id);
    const name = service?.name || id;
    actionsInFlight += 1;
    setBusy(button, true, '');
    try {
      const result = await api.post(`/services/${encodeURIComponent(id)}/${verb}`);
      if (disposed) return;
      if (Array.isArray(result.services)) services = result.services;
      render();
      toast(actionMessage(verb, name), 'success');
    } catch (error) {
      if (!disposed) {
        setBusy(button, false);
        toast(localizeError(error), 'error');
        load();
      }
    } finally {
      actionsInFlight = Math.max(0, actionsInFlight - 1);
    }
  }

  function logLines(entries) {
    if (!entries || !entries.length) return escapeHtml(t('services.noLogs'));
    return entries.map((entry) => `<div class="${entry.level === 'error' ? 'log-err' : ''}">${escapeHtml(formatDateTime(entry.ts))}  ${escapeHtml(localizedLevel(entry.level))}  ${escapeHtml(entry.message)}</div>`).join('');
  }

  async function openDetails(id) {
    const modal = openModal({
      title: t('services.detailsTitle'),
      width: 660,
      body: loadingBlock(t('common.loading')),
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${escapeHtml(t('common.close'))}</button>`
    });
    try {
      const service = await api.get(`/services/${encodeURIComponent(id)}`);
      if (!modal || !modal.el.isConnected) return;
      const url = service.protocol === 'ssh'
        ? (service.port ? `ssh://127.0.0.1:${service.port}` : null)
        : service.url;
      const config = service.configuration;
      const overrides = config?.overrides || {};
      const envText = Object.entries(overrides).map(([key, value]) => `${key}=${value}`).join('\n');
      const envLines = Object.entries(service.environment || {}).map(([key, value]) => `${escapeHtml(key)}=${escapeHtml(value)}`).join('\n');
      const args = Array.isArray(config?.args) ? config.args.join(' ') : '';
      const configHtml = config
        ? `<div class="section-head"><h2>${escapeHtml(t('services.configuration'))}</h2></div>
          <div class="info-grid">
            <div class="kv"><dt>${escapeHtml(t('services.command'))}</dt><dd class="mono">${escapeHtml(config.command || '—')}</dd></div>
            <div class="kv"><dt>${escapeHtml(t('services.arguments'))}</dt><dd class="mono">${escapeHtml(args || '—')}</dd></div>
            <div class="kv"><dt>${escapeHtml(t('services.mode'))}</dt><dd class="mono">${escapeHtml(config.mode || '—')}</dd></div>
            <div class="kv"><dt>${escapeHtml(t('services.dataPath'))}</dt><dd class="mono">${escapeHtml(config.dataPath || '—')}</dd></div>
          </div>
          ${config.editable
            ? `<form class="settings-form mt-16" data-service-config>
                <div class="field" data-field="env">
                  <label for="service-env-${escapeAttr(service.id)}">${escapeHtml(t('services.envOverrides'))}</label>
                  <textarea class="textarea mono" id="service-env-${escapeAttr(service.id)}" name="env" rows="4" spellcheck="false" placeholder="KEY=value">${escapeHtml(envText)}</textarea>
                  <p class="faint" style="margin:6px 0 0;font-size:11px">${escapeHtml(t('services.envHint'))}</p>
                </div>
                <div class="form-actions"><button type="submit" class="btn btn-sm btn-primary">${escapeHtml(t('services.saveConfig'))}</button></div>
              </form>`
            : ''}`
        : '';
      modal.body.innerHTML = `
        <p class="service-detail-note">${escapeHtml(serviceDescription(service))}</p>
        <div class="info-grid mt-16">
          <div class="kv"><dt>${escapeHtml(t('common.status'))}</dt><dd>${statusDot(service.status)} ${escapeHtml(localizedStatus(service.status))}</dd></div>
          <div class="kv"><dt>${escapeHtml(t('services.listenPort'))}</dt><dd class="mono">${service.port ? escapeHtml(service.port) : '—'}</dd></div>
          <div class="kv"><dt>${escapeHtml(t('common.version'))}</dt><dd>${escapeHtml(service.version || t('common.notAvailable'))}</dd></div>
          <div class="kv"><dt>${escapeHtml(t('services.processId'))}</dt><dd class="mono">${service.pid ? escapeHtml(service.pid) : '—'}</dd></div>
          <div class="kv"><dt>${escapeHtml(t('services.startedAt'))}</dt><dd>${service.startedAt ? escapeHtml(formatDateTime(service.startedAt)) : '—'}</dd></div>
          <div class="kv"><dt>${escapeHtml(t('services.localUrl'))}</dt><dd>${url ? (service.protocol === 'http' && service.running ? `<a class="panel-link" href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}${icon('external', 12)}</a>` : `<span class="mono">${escapeHtml(url)}</span>`) : '—'}</dd></div>
        </div>
        ${serviceNote(service) ? `<div class="callout mt-16">${icon('info', 17)}<div>${escapeHtml(serviceNote(service))}</div></div>` : ''}
        ${service.error ? `<div class="callout error mt-16">${icon('alertCircle', 17)}<div>${escapeHtml(localizeMessage(service.error))}</div></div>` : ''}
        ${configHtml}
        ${envLines ? `<div class="section-head"><h2>${escapeHtml(t('services.environment'))}</h2></div><div class="operation-log">${envLines}</div>` : ''}
        <div class="section-head"><h2>${escapeHtml(t('services.serviceLogs'))}</h2></div>
        <div class="operation-log">${logLines(service.logs)}</div>`;

      const configForm = modal.body.querySelector('[data-service-config]');
      if (configForm) {
        configForm.addEventListener('submit', async (event) => {
          event.preventDefault();
          const textarea = configForm.querySelector('[name="env"]');
          const env = {};
          let invalid = null;
          for (const raw of textarea.value.split('\n')) {
            const line = raw.trim();
            if (!line || line.startsWith('#')) continue;
            const index = line.indexOf('=');
            if (index <= 0) {
              invalid = raw;
              break;
            }
            const key = line.slice(0, index).trim();
            const value = line.slice(index + 1);
            if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
              invalid = raw;
              break;
            }
            env[key] = value;
          }
          if (invalid !== null) {
            toast(t('services.envInvalid', { line: invalid }), 'error');
            return;
          }
          const button = configForm.querySelector('button[type="submit"]');
          setBusy(button, true, '');
          try {
            const result = await api.put(`/services/${encodeURIComponent(id)}/config`, { env });
            setBusy(button, false);
            toast(result.restartRequired ? t('services.configSavedRestart') : t('services.configSaved'), result.restartRequired ? 'warn' : 'success');
          } catch (error) {
            setBusy(button, false);
            toast(localizeError(error), 'error');
          }
        });
      }
      modal.footer.innerHTML = `<button type="button" class="btn btn-ghost" data-modal-close>${escapeHtml(t('common.close'))}</button>
        <button type="button" class="btn btn-outline" data-open-logs>${icon('logs', 15)}${escapeHtml(t('services.openLogs'))}</button>`;
      modal.footer.querySelector('[data-open-logs]').addEventListener('click', () => {
        modal.close();
        ctx.openLogs(id);
      });
    } catch (error) {
      if (modal && modal.el.isConnected) {
        modal.body.innerHTML = errorState(localizeError(error), { retry: false });
      }
    }
  }

  load();
  timer = setInterval(() => {
    if (!disposed && loaded) load();
  }, 8000);

  return () => {
    disposed = true;
    if (timer) clearInterval(timer);
  };
}
