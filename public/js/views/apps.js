import { api } from '../api.js';
import { t, localizeError, catalogText } from '../i18n.js';
import {
  icon,
  escapeHtml,
  escapeAttr,
  statusDot,
  loadingBlock,
  errorState,
  emptyState,
  toast,
  openModal,
  confirmDialog
} from '../ui.js';

function appSummary(app) {
  return catalogText(app.id, 'summary', app.summary || app.description || '');
}

function appDescription(app) {
  return catalogText(app.id, 'description', app.description || app.summary || '');
}

function appCategory(app) {
  return catalogText(app.id, 'category', app.category || '');
}

function appNotice(app) {
  return catalogText(app.id, 'notice', app.notice || '');
}

function appCard(app) {
  const statusText = app.installed
    ? (app.updateAvailable ? t('apps.updateAvailable') : t('apps.statusInstalled'))
    : t('apps.statusAvailable');
  return `<button type="button" class="panel app-card" data-app-id="${escapeAttr(app.id)}">
    <div class="app-card-top">
      ${app.installed ? '<span class="app-dot"></span>' : ''}
      <span class="app-name">${escapeHtml(app.name)}</span>
      <span class="app-cat">${escapeHtml(appCategory(app))}</span>
    </div>
    <p class="app-summary">${escapeHtml(appSummary(app))}</p>
    <div class="app-meta">
      <span>${app.installed ? `${icon('check', 11)} v${escapeHtml(app.version || t('apps.versionUnknown'))}` : t('common.notInstalled')}</span>
      ${app.updateAvailable ? `<span class="app-badge-experimental">${escapeHtml(t('apps.updateAvailable'))}</span>` : ''}
      ${app.experimental ? `<span>${escapeHtml(t('common.experimental'))}</span>` : ''}
      ${app.port ? `<span>${escapeHtml(t('common.port'))} ${escapeHtml(app.port)}</span>` : ''}
    </div>
    <div class="app-card-foot">
      <span class="app-status">${app.installed ? statusDot('running') : statusDot('not-installed')}${escapeHtml(statusText)}</span>
      <span class="panel-link">${escapeHtml(t('common.details'))} ${icon('chevronRight', 13)}</span>
    </div>
  </button>`;
}

function aiComing() {
  return `<div class="ai-coming">
    <div class="ai-coming-icon">${icon('zap', 21)}</div>
    <div>
      <h3>${escapeHtml(t('apps.aiGatewayTitle'))}</h3>
      <p>${escapeHtml(t('apps.aiGatewayBody'))}</p>
    </div>
    <span class="badge badge-accent">${escapeHtml(t('common.comingSoon'))}</span>
  </div>`;
}

export function mount(root, ctx) {
  let disposed = false;
  let apps = [];
  let query = '';
  let loaded = false;
  let failed = null;
  let resultsEl = null;
  let jobModal = null;
  let jobTimer = null;
  let resumed = false;

  root.innerHTML = `<div class="page-head">
      <div>
        <h2 class="page-title">${escapeHtml(t('apps.title'))}</h2>
        <p class="page-sub">${escapeHtml(t('apps.subtitle'))}</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-outline" data-action="refresh">${icon('refresh', 16)}${escapeHtml(t('common.refresh'))}</button>
        <button type="button" class="btn btn-primary" data-action="install-picker">${icon('plus', 16)}${escapeHtml(t('apps.installApp'))}</button>
      </div>
    </div>
    <div class="apps-toolbar">
      <div class="search">${icon('search', 16)}<input class="input" type="search" data-search placeholder="${escapeAttr(t('apps.searchPlaceholder'))}" aria-label="${escapeAttr(t('common.search'))}"></div>
    </div>
    ${aiComing()}
    <div data-results class="mt-16"></div>`;

  resultsEl = root.querySelector('[data-results]');
  const searchInput = root.querySelector('[data-search]');

  root.addEventListener('click', (event) => {
    const appCardEl = event.target.closest('[data-app-id]');
    if (appCardEl) {
      openDetails(appCardEl.dataset.appId);
      return;
    }
    if (event.target.closest('[data-action="refresh"]')) {
      load(true);
      return;
    }
    if (event.target.closest('[data-action="install-picker"]')) {
      openInstallPicker();
      return;
    }
    if (event.target.closest('[data-retry]')) load();
  });

  searchInput.addEventListener('input', () => {
    query = searchInput.value.trim().toLowerCase();
    renderResults();
  });

  function matches(app) {
    if (!query) return true;
    return [app.name, app.category, appSummary(app), appDescription(app), appCategory(app)]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(query));
  }

  function renderResults() {
    if (!resultsEl) return;
    if (!loaded) {
      resultsEl.innerHTML = failed ? errorState(localizeError(failed)) : loadingBlock(t('common.loading'));
      return;
    }
    const installed = apps.filter((app) => app.installed && matches(app));
    const discover = apps.filter((app) => !app.installed && matches(app));
    const anyMatch = installed.length || discover.length;
    let html = '';
    if (installed.length) {
      html += `<div class="section-head"><h2>${escapeHtml(t('apps.installedSection'))}</h2><span class="section-note">${installed.length}</span></div>
        <div class="apps-grid">${installed.map(appCard).join('')}</div>`;
    } else if (!query) {
      html += `<div class="section-head"><h2>${escapeHtml(t('apps.installedSection'))}</h2></div>
        ${emptyState({ iconName: 'apps', title: t('apps.noInstalled'), message: t('apps.noInstalledHint') })}`;
    }
    if (discover.length) {
      html += `<div class="section-head"><h2>${escapeHtml(t('apps.discoverSection'))}</h2><span class="section-note">${discover.length}</span></div>
        <div class="apps-grid">${discover.map(appCard).join('')}</div>`;
    } else if (!query) {
      html += `<div class="section-head"><h2>${escapeHtml(t('apps.discoverSection'))}</h2></div>
        ${emptyState({ iconName: 'checkCircle', title: t('apps.noDiscover') })}`;
    }
    if (!anyMatch && query) {
      html = emptyState({ iconName: 'search', title: t('apps.noResults'), message: t('apps.noResultsHint') });
    }
    resultsEl.innerHTML = html;
  }

  function appById(id) {
    return apps.find((app) => app.id === id) || null;
  }

  async function load(showToast = false) {
    if (disposed) return;
    if (!loaded) renderResults();
    try {
      const data = await api.get('/apps');
      if (disposed) return;
      apps = Array.isArray(data.apps) ? data.apps : [];
      loaded = true;
      failed = null;
      renderResults();
      if (showToast) toast(t('common.refresh'), 'success', 1600);
      if (!resumed) {
        resumed = true;
        resumeJobs();
      }
    } catch (error) {
      if (disposed) return;
      failed = error;
      renderResults();
    }
  }

  async function resumeJobs() {
    try {
      const data = await api.get('/apps/jobs/active');
      const job = (data.jobs || [])[0];
      if (job) openJob(job.id);
    } catch {}
  }

  function detailValue(label, valueHtml) {
    return `<div class="kv"><dt>${escapeHtml(label)}</dt><dd>${valueHtml}</dd></div>`;
  }

  function renderDetails(modal, app) {
    if (!modal.el.isConnected) return;
    const statusText = app.installed ? t('apps.statusInstalled') : t('apps.statusAvailable');
    const repo = app.repoUrl
      ? `<a class="panel-link" href="${escapeAttr(app.repoUrl)}" target="_blank" rel="noopener noreferrer">${icon('github', 14)}${escapeHtml(app.repo || app.repoUrl)}${icon('external', 12)}</a>`
      : escapeHtml(t('common.notConfigured'));
    const release = app.release
      ? `<a class="panel-link" href="${escapeAttr(app.release.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(app.release.name || app.release.tag)}${icon('external', 12)}</a>`
      : escapeHtml(t('common.notAvailable'));
    const notice = appNotice(app);
    modal.body.innerHTML = `
      <p>${escapeHtml(appDescription(app))}</p>
      <div class="info-grid mt-16">
        ${detailValue(t('common.category'), escapeHtml(appCategory(app) || '—'))}
        ${detailValue(t('common.status'), `${statusDot(app.installed ? 'running' : 'not-installed')} ${escapeHtml(statusText)}`)}
        ${detailValue(t('apps.installedVersion'), app.installed ? escapeHtml(app.version || t('apps.versionUnknown')) : '—')}
        ${detailValue(t('apps.latestVersion'), escapeHtml(app.latest || t('common.notAvailable')))}
        ${detailValue(t('apps.port'), app.port ? escapeHtml(app.port) : escapeHtml(t('common.notAvailable')))}
        ${detailValue(t('apps.dataDirectory'), app.dataPath ? `<span class="mono">${escapeHtml(app.dataPath)}</span>` : escapeHtml(t('common.notAvailable')))}
        ${detailValue(t('apps.sourceRepository'), repo)}
        ${detailValue(t('apps.release'), release)}
      </div>
      ${app.updateAvailable ? `<div class="callout accent mt-16">${icon('arrowUp', 17)}<div>${escapeHtml(t('apps.updateAvailable'))}</div></div>` : ''}
      ${notice ? `<div class="callout mt-16">${icon('info', 17)}<div>${escapeHtml(notice)}</div></div>` : ''}
      ${app.experimental ? `<div class="callout warn mt-16">${icon('alertTriangle', 17)}<div>${escapeHtml(t('apps.manualNote'))}</div></div>` : ''}
      ${app.installType === 'git' ? `<div class="callout warn mt-16">${icon('alertTriangle', 17)}<div>${escapeHtml(t('apps.experimentalNote'))}</div></div>` : ''}
    `;

    const actions = [`<button type="button" class="btn btn-ghost" data-modal-close>${escapeHtml(t('common.close'))}</button>`];
    if (app.installed && app.port) {
      actions.push(`<a class="btn btn-outline" href="http://${escapeAttr(location.hostname)}:${escapeAttr(app.port)}" target="_blank" rel="noopener noreferrer">${icon('external', 15)}${escapeHtml(t('apps.openApp'))}</a>`);
    }
    if (app.installed && app.canService) {
      actions.push(`<button type="button" class="btn btn-outline" data-detail-service>${icon('services', 15)}${escapeHtml(t('apps.manageService'))}</button>`);
    }
    if (!app.installed && app.canInstall) {
      actions.push(`<button type="button" class="btn btn-primary" data-detail-install>${icon('download', 15)}${escapeHtml(t('common.install'))}</button>`);
    } else if (app.installed && app.updateAvailable) {
      actions.push(`<button type="button" class="btn btn-primary" data-detail-update>${icon('refresh', 15)}${escapeHtml(t('common.update'))}</button>`);
    }
    if (modal.footer) modal.footer.innerHTML = actions.join('');

    modal.footer?.querySelector('[data-detail-install]')?.addEventListener('click', () => {
      modal.close();
      startOperation(app, 'install');
    });
    modal.footer?.querySelector('[data-detail-update]')?.addEventListener('click', () => {
      modal.close();
      startOperation(app, 'update');
    });
    modal.footer?.querySelector('[data-detail-service]')?.addEventListener('click', () => {
      modal.close();
      ctx.navigate('services');
    });
  }

  async function openDetails(id) {
    const app = appById(id);
    if (!app) return;
    const modal = openModal({
      title: app.name,
      description: app.summary || '',
      width: 640,
      body: loadingBlock(t('common.loading')),
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${escapeHtml(t('common.close'))}</button>`
    });
    try {
      const data = await api.get(`/apps/${encodeURIComponent(id)}`);
      renderDetails(modal, data.app || app);
    } catch (error) {
      if (modal && modal.el.isConnected) {
        modal.body.innerHTML = errorState(localizeError(error), { retry: false });
      }
    }
  }

  function openInstallPicker() {
    const available = apps.filter((app) => !app.installed && app.canInstall);
    const body = available.length
      ? `<div class="picker-list">${available.map((app) => `<div class="picker-item">
          <div class="picker-item-body">
            <div class="picker-item-name">${escapeHtml(app.name)}</div>
            <div class="picker-item-meta">${escapeHtml(app.category || '')} · ${escapeHtml(app.installType || '')}</div>
          </div>
          <button type="button" class="btn btn-sm btn-primary" data-pick-install="${escapeAttr(app.id)}">${escapeHtml(t('common.install'))}</button>
        </div>`).join('')}</div>`
      : emptyState({ iconName: 'checkCircle', title: t('apps.installPickerEmpty') });
    const modal = openModal({
      title: t('apps.installPickerTitle'),
      width: 520,
      body,
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${escapeHtml(t('common.close'))}</button>`
    });
    modal.body.addEventListener('click', (event) => {
      const button = event.target.closest('[data-pick-install]');
      if (!button) return;
      const app = appById(button.dataset.pickInstall);
      modal.close();
      if (app) startOperation(app, 'install');
    });
  }

  async function startOperation(app, type) {
    const isUpdate = type === 'update';
    const confirmed = await confirmDialog({
      title: t(isUpdate ? 'apps.updateTitle' : 'apps.installTitle', { name: app.name }),
      message: isUpdate
        ? t('apps.updateBody', { name: app.name })
        : `${t('apps.installBody', { name: app.name })} ${t('apps.installConfirm')}`,
      confirmLabel: isUpdate ? t('common.update') : t('common.install'),
      danger: false
    });
    if (!confirmed || disposed) return;
    try {
      const result = await api.post(`/apps/${encodeURIComponent(app.id)}/${type}`);
      toast(t(isUpdate ? 'apps.updateStarted' : 'apps.installStarted'), 'success');
      if (result.job) openJob(result.job.id);
      load();
    } catch (error) {
      if (error.jobId) {
        openJob(error.jobId);
        toast(t('apps.jobAlreadyRunning'), 'warn');
        return;
      }
      toast(localizeError(error), 'error');
    }
  }

  function closeJobModal() {
    if (jobTimer) {
      clearInterval(jobTimer);
      jobTimer = null;
    }
    if (jobModal) {
      const modal = jobModal;
      jobModal = null;
      modal.close();
    }
  }

  function openJob(jobId) {
    closeJobModal();
    const body = document.createElement('div');
    body.innerHTML = `<div class="operation-status">${icon('clock', 16)}<span data-job-status>${escapeHtml(t('apps.operationRunning'))}</span></div>
      <div class="upload-progress" data-job-progress hidden>
        <div class="upload-progress-top"><span>${escapeHtml(t('apps.operationRunning'))}</span><span data-job-progress-pct></span></div>
        <div class="progress"><span data-job-progress-bar style="width:0%"></span></div>
      </div>
      <div class="operation-log" data-job-log>${escapeHtml(t('apps.jobLogEmpty'))}</div>`;
    const modal = openModal({
      title: t('apps.operationRunning'),
      width: 640,
      body,
      footer: `<button type="button" class="btn btn-outline" data-modal-close>${escapeHtml(t('apps.closeLog'))}</button>`,
      onClose: () => {
        if (jobTimer) {
          clearInterval(jobTimer);
          jobTimer = null;
        }
        if (jobModal === modal) jobModal = null;
      }
    });
    jobModal = modal;
    const statusEl = body.querySelector('[data-job-status]');
    const logEl = body.querySelector('[data-job-log]');
    const progressEl = body.querySelector('[data-job-progress]');
    const progressBar = body.querySelector('[data-job-progress-bar]');
    const progressPct = body.querySelector('[data-job-progress-pct]');
    let finished = false;
    let lastLogSignature = '';

    const update = async () => {
      try {
        const data = await api.get(`/apps/jobs/${encodeURIComponent(jobId)}`);
        const job = data.job;
        if (!job || !modal.el.isConnected) {
          if (jobTimer) clearInterval(jobTimer);
          jobTimer = null;
          return;
        }
        const app = appById(job.appId);
        const name = app?.name || job.appId;
        modal.modal.querySelector('.modal-title').textContent = t(
          job.type === 'update' ? 'apps.jobTitleUpdate' : 'apps.jobTitle',
          { name }
        );
        const tail = `${job.revision || 0}:${job.log.length}`;
        if (tail !== lastLogSignature) {
          lastLogSignature = tail;
          logEl.innerHTML = job.log.length
            ? job.log.map((entry) => `<div class="${/error|failed|fail/i.test(entry.line) ? 'log-err' : ''}">${escapeHtml(entry.line)}</div>`).join('')
            : escapeHtml(t('apps.jobLogEmpty'));
          logEl.scrollTop = logEl.scrollHeight;
        }
        if (job.status === 'running') {
          statusEl.innerHTML = `<span class="spin"></span>${escapeHtml(t('apps.operationRunning'))}`;
          if (typeof job.progress === 'number' && job.progress !== null) {
            const pct = Math.max(0, Math.min(100, Math.round(job.progress)));
            progressEl.hidden = false;
            progressBar.style.width = `${pct}%`;
            progressPct.textContent = `${pct}%`;
          } else {
            progressEl.hidden = true;
          }
          return;
        }
        if (typeof job.progress === 'number') {
          const pct = Math.max(0, Math.min(100, Math.round(job.progress)));
          progressEl.hidden = false;
          progressBar.style.width = `${pct}%`;
          progressPct.textContent = `${pct}%`;
        } else {
          progressEl.hidden = true;
        }
        if (finished) return;
        finished = true;
        if (jobTimer) clearInterval(jobTimer);
        jobTimer = null;
        if (job.status === 'success') {
          statusEl.innerHTML = `${icon('checkCircle', 16)}${escapeHtml(t('apps.operationSuccess'))}`;
          statusEl.style.color = 'var(--success)';
          toast(t('apps.operationSuccess'), 'success');
        } else {
          statusEl.innerHTML = `${icon('alertCircle', 16)}${escapeHtml(t('apps.operationFailed'))}`;
          statusEl.style.color = 'var(--error)';
          toast(t('apps.operationFailed'), 'error');
        }
        load();
      } catch (error) {
        if (jobTimer) clearInterval(jobTimer);
        jobTimer = null;
        if (modal.el.isConnected) {
          statusEl.innerHTML = `${icon('alertCircle', 16)}${escapeHtml(localizeError(error))}`;
          statusEl.style.color = 'var(--error)';
        }
      }
    };

    update();
    jobTimer = setInterval(update, 1000);
  }

  load();

  return () => {
    disposed = true;
    closeJobModal();
  };
}
