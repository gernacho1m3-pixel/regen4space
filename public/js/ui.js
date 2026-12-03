import { t, localizedStatus } from './i18n.js';

const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>',
  apps: '<path d="M21 8.4 12 3.2 3 8.4v7.2L12 20.8l9-5.2z"/><path d="M3 8.4 12 14l9-5.6"/><path d="M12 14v6.8"/>',
  services: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  files: '<path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2.2"/><path d="m7 9 3 3-3 3"/><path d="M13 15h4"/>',
  network: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.4 2.4 3.6 5.4 3.6 9s-1.2 6.6-3.6 9c-2.4-2.4-3.6-5.4-3.6-9S9.6 5.4 12 3z"/>',
  settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1.5 14h5M9.5 8h5M17.5 16h5"/>',
  logs: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  about: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.4-3.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6.5 9.5 17 4 11.5"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.4 12.2 2.5 2.5 4.7-5.2"/>',
  xCircle: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  alertCircle: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5"/><path d="M12 16.4h.01"/>',
  alertTriangle: '<path d="M10.3 4.3 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z"/><path d="M12 9v4.5"/><path d="M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4.8A.8.8 0 0 1 9.8 4h4.4a.8.8 0 0 1 .8.8V7"/><path d="M6 7l1 12.2a1.8 1.8 0 0 0 1.8 1.8h6.4a1.8 1.8 0 0 0 1.8-1.8L18 7"/><path d="M10 11v6M14 11v6"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>',
  scissors: '<circle cx="6" cy="6" r="2.6"/><circle cx="6" cy="18" r="2.6"/><path d="M20 4 8.1 15.9"/><path d="M14.5 14.5 20 20"/><path d="M8.1 8.1 12 12"/>',
  clipboard: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1"/><path d="M9 10h6M9 14h6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 20h16"/>',
  upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 20h16"/>',
  folderPlus: '<path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M12 10.5v5M9.5 13h5"/>',
  filePlus: '<path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9z"/><path d="M13 3v6h6"/><path d="M12 12v5M9.5 14.5h5"/>',
  folder: '<path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  file: '<path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9z"/><path d="M13 3v6h6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l2-2a5 5 0 0 0-7.1-7.1L10.7 5.2"/><path d="M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20.1l1.3-1.3"/>',
  chevronRight: '<path d="m9 5 7 7-7 7"/>',
  chevronLeft: '<path d="m15 5-7 7 7 7"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>',
  arrowUp: '<path d="M12 19V5"/><path d="m6 11 6-6 6 6"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>',
  play: '<path d="M7 4.8v14.4a1 1 0 0 0 1.5.9l11-7.2a1 1 0 0 0 0-1.8l-11-7.2a1 1 0 0 0-1.5.9z"/>',
  square: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  rotate: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
  refresh: '<path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20.5 3.5V9H15"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  wifi: '<path d="M2.5 8.5a15 15 0 0 1 19 0"/><path d="M5.5 12a10.5 10.5 0 0 1 13 0"/><path d="M8.5 15.5a6 6 0 0 1 7 0"/><path d="M12 19h.01"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18h1.3a2 2 0 0 0 1.5-3.3 2 2 0 0 1 1.5-3.3H18a3 3 0 0 0 3-3A9 9 0 0 0 12 3z"/><path d="M7.5 10h.01M10 6.5h.01M14 6.5h.01M16.8 9.8h.01"/>',
  shield: '<path d="M12 3 5 6v5.3c0 4.2 2.8 7.5 7 9.7 4.2-2.2 7-5.5 7-9.7V6z"/><path d="m9 12 2 2 4-4"/>',
  database: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  cpu: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  memory: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 7V4M12 7V4M17 7V4M7 20v-3M12 20v-3M17 20v-3"/>',
  hardDrive: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 12h18"/><path d="M7 15.5h.01M11 15.5h.01"/>',
  battery: '<rect x="2.5" y="7" width="17" height="10" rx="2"/><path d="M22 10.5v3"/><path d="M6 10v4M9.5 10v4M13 10v4"/>',
  thermometer: '<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z"/><path d="M12 17.5v-7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 2"/>',
  activity: '<path d="M3 12h4l2.2-6 4.2 12 2.2-6H21"/>',
  github: '<path d="M9 19c-4.5 1.5-4.5-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 6.1A10 10 0 0 1 12 6c6 0 9.5 6 9.5 6a15 15 0 0 1-3.3 3.8"/><path d="M6.4 7.2A15.6 15.6 0 0 0 2.5 12S6 18 12 18a10 10 0 0 0 4.1-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  home: '<path d="m3.5 11 8.5-7 8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>',
  power: '<path d="M12 3v9"/><path d="M6.3 6.3a8 8 0 1 0 11.4 0"/>',
  zap: '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>',
  code: '<path d="m8 6-6 6 6 6"/><path d="m16 6 6 6-6 6"/>',
  package: '<path d="M21 8.4 12 3.2 3 8.4v7.2L12 20.8l9-5.2z"/><path d="M3 8.4 12 14l9-5.6"/><path d="M12 14v6.8"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
  plug: '<path d="M9 3v6M15 3v6"/><path d="M6 9h12v2a6 6 0 0 1-6 6 6 6 0 0 1-6-6z"/><path d="M12 17v4"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9"/><path d="m17 4 3 3"/><path d="m14 7 3 3"/>',
  signal: '<path d="M4 20v-3M9 20v-7M14 20V9M19 20V4"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3"/><path d="M1.5 14h5M9.5 8h5M17.5 16h5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.4 2.4 3.6 5.4 3.6 9s-1.2 6.6-3.6 9c-2.4-2.4-3.6-5.4-3.6-9S9.6 5.4 12 3z"/>',
  cloud: '<path d="M17.5 19H7a4.5 4.5 0 0 1-.9-8.9A6 6 0 0 1 18 10.5a4.2 4.2 0 0 1-.5 8.5z"/>',
  send: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>'
};

export function icon(name, size = 18, extra = '') {
  const path = ICONS[name] || ICONS.info;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${path}</svg>`;
}

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeAttr(value) {
  return escapeHtml(value);
}

export function debounce(fn, wait = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function statusTone(status) {
  switch (status) {
    case 'running':
    case 'online':
    case 'success':
      return 'success';
    case 'starting':
    case 'warn':
    case 'not-configured':
      return 'warn';
    case 'error':
    case 'offline':
      return 'error';
    case 'stopped':
    case 'not-installed':
    case 'unsupported':
      return '';
    default:
      return 'info';
  }
}

export function statusDot(status) {
  const tone = statusTone(status);
  return `<span class="status-dot ${tone}"></span>`;
}

export function statusBadge(status, label) {
  const tone = statusTone(status);
  return `<span class="badge ${tone ? `badge-${tone}` : ''}">${escapeHtml(label || localizedStatus(status))}</span>`;
}

export function badge(text, tone = '') {
  return `<span class="badge ${tone ? `badge-${tone}` : ''}">${escapeHtml(text)}</span>`;
}

export function loadingBlock(message = t('common.loading')) {
  return `<div class="loading-block"><span class="spin" style="width:15px;height:15px;border:2px solid var(--muted);border-right-color:transparent;border-radius:50%;display:inline-block;animation:spin .7s linear infinite"></span>${escapeHtml(message)}</div>`;
}

export function emptyState({ iconName = 'info', title, message = '', actionHtml = '' }) {
  return `<div class="empty">
    <div class="empty-icon">${icon(iconName, 22)}</div>
    <h3>${escapeHtml(title)}</h3>
    ${message ? `<p>${escapeHtml(message)}</p>` : ''}
    ${actionHtml}
  </div>`;
}

export function errorState(message, { retry = true } = {}) {
  return `<div class="empty">
    <div class="empty-icon">${icon('alertTriangle', 22)}</div>
    <h3>${escapeHtml(t('errors.generic'))}</h3>
    <p>${escapeHtml(message || t('common.unknownError'))}</p>
    ${retry ? `<button type="button" class="btn btn-sm" data-retry>${icon('refresh', 14)}${escapeHtml(t('common.retry'))}</button>` : ''}
  </div>`;
}

export function toast(message, type = 'info', timeout = 3800) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const iconName = type === 'success' ? 'checkCircle' : type === 'error' ? 'alertCircle' : type === 'warn' ? 'alertTriangle' : 'info';
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `${icon(iconName, 16)}<div class="toast-msg">${escapeHtml(message)}</div><button type="button" class="toast-close" aria-label="${escapeAttr(t('common.dismiss'))}">${icon('x', 14)}</button>`;
  root.appendChild(el);
  while (root.children.length > 4) root.firstElementChild.remove();
  let timer = setTimeout(() => el.remove(), timeout);
  el.addEventListener('mouseenter', () => clearTimeout(timer));
  el.addEventListener('mouseleave', () => { timer = setTimeout(() => el.remove(), 2200); });
  el.querySelector('.toast-close').addEventListener('click', () => { clearTimeout(timer); el.remove(); });
}

export async function copyText(value) {
  const text = String(value ?? '');
  try {
    await navigator.clipboard.writeText(text);
    toast(t('common.copied'), 'success', 2200);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      toast(t('common.copied'), 'success', 2200);
      return true;
    } catch {
      toast(t('common.error'), 'error');
      return false;
    }
  }
}

let modalSequence = 0;

export function openModal({
  title = '',
  description = '',
  body = '',
  footer = '',
  width = 540,
  onClose = null
} = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return null;
  const previous = document.activeElement;
  const titleId = `modal-title-${++modalSequence}`;
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="${titleId}" tabindex="-1" style="--modal-width:${Number(width) || 540}px">
      <div class="modal-head">
        <div>
          <h2 class="modal-title" id="${titleId}">${escapeHtml(title)}</h2>
          ${description ? `<p class="modal-desc">${escapeHtml(description)}</p>` : ''}
        </div>
        <button type="button" class="icon-btn modal-close" data-modal-close aria-label="${escapeAttr(t('common.close'))}">${icon('x')}</button>
      </div>
      <div class="modal-body"></div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  const bodyEl = backdrop.querySelector('.modal-body');
  if (body instanceof Node) bodyEl.appendChild(body);
  else bodyEl.innerHTML = body || '';
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    backdrop.remove();
    if (previous && typeof previous.focus === 'function') {
      try { previous.focus(); } catch {}
    }
    if (typeof onClose === 'function') onClose();
  };
  const modalFocusables = () => [...backdrop.querySelectorAll('input, select, textarea, button, a[href], [tabindex]:not([tabindex="-1"])')]
    .filter((el) => !el.disabled && el.offsetParent !== null);
  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const list = modalFocusables();
    if (!list.length) {
      event.preventDefault();
      backdrop.querySelector('.modal')?.focus();
      return;
    }
    const first = list[0];
    const last = list[list.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !backdrop.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !backdrop.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop) close();
  });
  backdrop.addEventListener('click', (event) => {
    if (event.target.closest('[data-modal-close]')) close();
  });
  document.addEventListener('keydown', onKey, true);
  root.appendChild(backdrop);
  const focusables = modalFocusables();
  if (focusables.length) setTimeout(() => focusables[0].focus(), 20);
  else backdrop.querySelector('.modal')?.focus();
  return {
    el: backdrop,
    modal: backdrop.querySelector('.modal'),
    body: bodyEl,
    footer: backdrop.querySelector('.modal-foot'),
    close
  };
}

export function confirmDialog({
  title,
  message,
  confirmLabel = t('common.confirm'),
  cancelLabel = t('common.cancel'),
  danger = false
} = {}) {
  return new Promise((resolve) => {
    const modal = openModal({
      title: title || t('common.confirm'),
      body: `<p>${escapeHtml(message || '')}</p>`,
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${escapeHtml(cancelLabel)}</button><button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${escapeHtml(confirmLabel)}</button>`,
      onClose: () => resolve(false)
    });
    if (!modal) {
      resolve(false);
      return;
    }
    modal.footer.querySelector('[data-confirm]').addEventListener('click', () => {
      resolve(true);
      modal.close();
    });
  });
}

export function setBusy(button, busy, label = '') {
  if (!button) return;
  if (busy) {
    if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spin"></span>${escapeHtml(label)}`;
  } else {
    button.disabled = false;
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }
}

export function setFieldErrors(form, fields) {
  if (!form) return;
  for (const field of form.querySelectorAll('[data-field]')) {
    field.classList.remove('invalid');
    field.querySelector('.field-error')?.remove();
  }
  if (!fields || typeof fields !== 'object') return;
  for (const key of Object.keys(fields)) {
    const field = form.querySelector(`[data-field="${key}"]`);
    if (!field) continue;
    field.classList.add('invalid');
    const message = document.createElement('p');
    message.className = 'field-error';
    const value = fields[key];
    message.textContent = typeof value === 'string' && value ? value : t('errors.validation');
    field.appendChild(message);
  }
}

export function clearFieldErrors(form) {
  setFieldErrors(form, null);
}

export function formValues(form) {
  const values = {};
  for (const [key, value] of new FormData(form).entries()) values[key] = value;
  return values;
}

export function shortText(value, max = 64) {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function triggerDownload(url) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
