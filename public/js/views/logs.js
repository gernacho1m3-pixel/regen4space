import { api } from '../api.js';
import { t, localizeError, formatDateTime, localizedLevel } from '../i18n.js';
import {
  icon,
  escapeHtml,
  escapeAttr,
  loadingBlock,
  errorState,
  toast
} from '../ui.js';

const LEVELS = ['info', 'success', 'warn', 'error'];

export function mount(root) {
  let disposed = false;
  let entries = [];
  let sources = [];
  let source = sessionStorage.getItem('regen4.logSource') || '';
  let level = '';
  let autoFollow = true;
  let clearedAfterId = 0;
  let lastSignature = '';
  let loaded = false;
  let failed = null;
  let fetching = false;
  let requestToken = 0;
  let timer = null;

  if (source) sessionStorage.removeItem('regen4.logSource');

  root.innerHTML = `<div class="page-head">
      <div>
        <h2 class="page-title">${escapeHtml(t('logs.title'))}</h2>
        <p class="page-sub">${escapeHtml(t('logs.subtitle'))}</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-outline" data-action="clear-view">${icon('trash', 15)}${escapeHtml(t('logs.clearView'))}</button>
        <button type="button" class="btn btn-outline" data-action="refresh">${icon('refresh', 16)}${escapeHtml(t('common.refresh'))}</button>
      </div>
    </div>
    <div class="panel log-panel">
      <div class="log-toolbar">
        <select class="select" data-filter="source" aria-label="${escapeAttr(t('logs.source'))}"></select>
        <select class="select" data-filter="level" aria-label="${escapeAttr(t('logs.level'))}">
          <option value="">${escapeHtml(t('logs.allLevels'))}</option>
          ${LEVELS.map((item) => `<option value="${item}"${level === item ? ' selected' : ''}>${escapeHtml(localizedLevel(item))}</option>`).join('')}
        </select>
        <label class="switch-row">
          <span>${escapeHtml(t('logs.autoFollow'))}</span>
          <input type="checkbox" class="switch" data-follow ${autoFollow ? 'checked' : ''}>
        </label>
        <span class="log-count" data-count></span>
      </div>
      <div class="log-out" data-log-out>${loadingBlock(t('common.loading'))}</div>
    </div>
    <div class="term-status-note" style="border:0;padding-left:0">${escapeHtml(t('logs.clearHint'))}</div>`;

  const sourceSelect = root.querySelector('[data-filter="source"]');
  const levelSelect = root.querySelector('[data-filter="level"]');
  const followInput = root.querySelector('[data-follow]');
  const countEl = root.querySelector('[data-count]');
  const outEl = root.querySelector('[data-log-out]');

  renderSourceOptions();

  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="refresh"]')) {
      fetchLogs({ force: true });
      return;
    }
    if (event.target.closest('[data-action="clear-view"]')) {
      const latest = entries.reduce((max, entry) => Math.max(max, Number(entry.id) || 0), clearedAfterId);
      clearedAfterId = latest;
      lastSignature = '';
      renderEntries();
      toast(t('logs.viewCleared'), 'success');
      return;
    }
    if (event.target.closest('[data-retry]')) fetchLogs({ force: true });
  });

  sourceSelect.addEventListener('change', () => {
    source = sourceSelect.value;
    lastSignature = '';
    fetchLogs({ force: true });
  });

  levelSelect.addEventListener('change', () => {
    level = levelSelect.value;
    lastSignature = '';
    fetchLogs({ force: true });
  });

  followInput.addEventListener('change', () => {
    autoFollow = followInput.checked;
    if (autoFollow) scrollToBottom();
  });

  function renderSourceOptions() {
    const values = [...new Set([source, ...sources].filter(Boolean))];
    sourceSelect.innerHTML = `<option value="">${escapeHtml(t('logs.allSources'))}</option>${values.map((item) => `<option value="${escapeAttr(item)}"${item === source ? ' selected' : ''}>${escapeHtml(item)}</option>`).join('')}`;
    sourceSelect.value = source;
  }

  function visibleEntries() {
    return entries.filter((entry) => (Number(entry.id) || 0) > clearedAfterId);
  }

  function scrollToBottom() {
    outEl.scrollTop = outEl.scrollHeight;
  }

  function renderEntries() {
    if (!loaded) {
      outEl.innerHTML = failed ? errorState(localizeError(failed)) : loadingBlock(t('common.loading'));
      return;
    }
    const visible = visibleEntries();
    const signature = `${source}|${level}|${clearedAfterId}|${visible.length}|${visible[0]?.id || 0}|${visible[visible.length - 1]?.id || 0}`;
    countEl.textContent = t('logs.entries', { count: visible.length });
    if (signature === lastSignature) return;
    lastSignature = signature;
    if (!visible.length) {
      outEl.innerHTML = `<div class="log-empty">${escapeHtml(t('logs.empty'))}</div>`;
      return;
    }
    outEl.innerHTML = visible.map((entry) => `<div class="log-entry ${escapeAttr(entry.level)}">
      <span class="log-ts">${escapeHtml(formatDateTime(entry.ts))}</span>
      <span class="log-level ${escapeAttr(entry.level)}">${escapeHtml(localizedLevel(entry.level))}</span>
      <span class="log-source" title="${escapeAttr(entry.source)}">${escapeHtml(entry.source)}</span>
      <span class="log-msg">${escapeHtml(entry.message)}</span>
    </div>`).join('');
    if (autoFollow) scrollToBottom();
  }

  async function fetchLogs({ force = false } = {}) {
    if (disposed || fetching) return;
    if (document.hidden && !force) return;
    fetching = true;
    const token = ++requestToken;
    try {
      const query = new URLSearchParams({ limit: '300' });
      if (source) query.set('sources', source);
      if (level) query.set('levels', level);
      const result = await api.get(`/logs?${query.toString()}`);
      if (disposed || token !== requestToken) return;
      entries = Array.isArray(result.entries) ? result.entries : [];
      sources = Array.isArray(result.sources) ? result.sources : [];
      loaded = true;
      failed = null;
      renderSourceOptions();
      renderEntries();
    } catch (error) {
      if (disposed || token !== requestToken) return;
      failed = error;
      if (!loaded) renderEntries();
      else toast(localizeError(error), 'error');
    } finally {
      fetching = false;
    }
  }

  fetchLogs({ force: true });
  timer = setInterval(() => fetchLogs(), 5000);

  return () => {
    disposed = true;
    clearInterval(timer);
  };
}
