import { api } from './api.js';
import { t, localizeError } from './i18n.js';
import { state, setStatus, setSettings, setOnline, setConnection, restoreStoredAppearance } from './state.js';
import { icon, toast, errorState, escapeHtml } from './ui.js';
import * as authView from './auth.js';
import * as dashboardView from './views/dashboard.js';
import * as appsView from './views/apps.js';
import * as servicesView from './views/services.js';
import * as filesView from './views/files.js';
import * as terminalView from './views/terminal.js';
import * as logsView from './views/logs.js';
import * as networkView from './views/network.js';
import * as settingsView from './views/settings.js';
import * as aboutView from './views/about.js';

const ROUTES = {
  dashboard: { module: dashboardView, icon: 'dashboard', group: 'workspace' },
  apps: { module: appsView, icon: 'apps', group: 'workspace' },
  services: { module: servicesView, icon: 'services', group: 'workspace' },
  files: { module: filesView, icon: 'files', group: 'workspace' },
  terminal: { module: terminalView, icon: 'terminal', group: 'workspace' },
  network: { module: networkView, icon: 'network', group: 'workspace' },
  settings: { module: settingsView, icon: 'settings', group: 'management' },
  logs: { module: logsView, icon: 'logs', group: 'management' },
  about: { module: aboutView, icon: 'about', group: 'management' }
};

const bootEl = document.getElementById('boot');
const authEl = document.getElementById('auth');
const shellEl = document.getElementById('shell');
const viewEl = document.getElementById('view');
const navEl = document.getElementById('nav');
const sidebarEl = document.getElementById('sidebar');
const scrimEl = document.getElementById('scrim');
const menuBtn = document.getElementById('menu-btn');
const topbarEyebrow = document.getElementById('topbar-eyebrow');
const topbarPage = document.getElementById('topbar-page');
const userBtn = document.getElementById('user-btn');
const userMenu = document.getElementById('user-menu');
const userName = document.getElementById('user-name');
const userAvatar = document.getElementById('user-avatar');
const userIdle = document.getElementById('sidebar-status');
const topbarStatus = document.getElementById('topbar-status');
const logoutBtn = document.getElementById('logout-btn');
const footerVersion = document.getElementById('footer-version');

let authCleanup = null;
let viewCleanup = null;
let currentRoute = 'dashboard';
let renderToken = 0;
let shellReady = false;
let navOpen = false;
let statusTimer = null;
let unauthorizedBusy = false;

const ctx = {
  navigate(route) {
    const target = `#/${route}`;
    if (location.hash === target) renderRoute();
    else location.hash = target;
  },
  rerender() {
    renderRoute();
  },
  refreshShell() {
    refreshShell();
  },
  applySettings(settings) {
    setSettings(settings);
    refreshShell();
    renderRoute();
  },
  updateUsername(username) {
    if (state.status) setStatus({ ...state.status, username });
    refreshShell();
  },
  openLogs(source) {
    if (source) sessionStorage.setItem('regen4.logSource', source);
    this.navigate('logs');
  }
};

function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '').split('?')[0].trim();
  return ROUTES[raw] ? raw : 'dashboard';
}

function hideBoot() {
  bootEl?.classList.add('hidden');
}

function navGroup(label, routes) {
  return `<div class="nav-group">
    <div class="nav-label">${escapeHtml(label)}</div>
    ${routes.map((route) => `<a class="nav-item${route === currentRoute ? ' active' : ''}" href="#/${route}" data-route="${route}"${route === currentRoute ? ' aria-current="page"' : ''}>
      ${icon(ROUTES[route].icon, 18)}<span>${escapeHtml(t(`nav.${route}`))}</span>
    </a>`).join('')}
  </div>`;
}

function refreshNav() {
  const workspace = Object.keys(ROUTES).filter((route) => ROUTES[route].group === 'workspace');
  const management = Object.keys(ROUTES).filter((route) => ROUTES[route].group === 'management');
  navEl.innerHTML = `${navGroup(t('nav.workspace'), workspace)}${navGroup(t('nav.management'), management)}`;
}

function refreshTopbar() {
  const route = ROUTES[currentRoute] || ROUTES.dashboard;
  topbarEyebrow.textContent = t(route.group === 'workspace' ? 'nav.workspace' : 'nav.management');
  topbarPage.textContent = t(`nav.${currentRoute}`);
  document.title = `${t(`nav.${currentRoute}`)} · Regen4 Space`;
}

function refreshUser() {
  const username = state.status?.username || state.settings?.user?.username || 'admin';
  userName.textContent = username;
  userAvatar.textContent = (username || 'R').slice(0, 1).toUpperCase();
  const version = state.status?.version || '1.0.0';
  if (footerVersion) footerVersion.textContent = `v${version}`;
  const sidebarVersion = document.querySelector('.sidebar-version');
  if (sidebarVersion) sidebarVersion.textContent = `v${version}`;
}

const CONNECTION_LABELS = {
  starting: 'common.starting',
  online: 'common.online',
  offline: 'common.offline',
  error: 'common.error'
};

function refreshStatusPills() {
  const connection = state.status?.authenticated ? state.connection : 'offline';
  const resolved = state.online ? connection : 'offline';
  for (const pill of [userIdle, topbarStatus]) {
    if (!pill) continue;
    pill.dataset.state = resolved;
    const text = pill.querySelector('.server-pill-text');
    if (text) text.textContent = t(CONNECTION_LABELS[resolved] || 'common.offline');
  }
}

function applyStaticTranslations() {
  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }
  for (const el of document.querySelectorAll('[data-i18n-title]')) {
    el.setAttribute('title', t(el.dataset.i18nTitle));
  }
  for (const el of document.querySelectorAll('[data-i18n-aria]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  }
}

function refreshShell() {
  applyStaticTranslations();
  refreshNav();
  refreshTopbar();
  refreshUser();
  refreshStatusPills();
  const accountLink = userMenu.querySelector('[data-user-action="settings"]');
  if (accountLink) accountLink.textContent = t('settings.account');
  logoutBtn.textContent = t('auth.signOut');
}

function closeNav() {
  navOpen = false;
  sidebarEl.classList.remove('open');
  scrimEl.hidden = true;
  document.body.classList.remove('nav-open');
  menuBtn.setAttribute('aria-expanded', 'false');
}

function openNav() {
  navOpen = true;
  sidebarEl.classList.add('open');
  scrimEl.hidden = false;
  document.body.classList.add('nav-open');
  menuBtn.setAttribute('aria-expanded', 'true');
}

function closeUserMenu() {
  userMenu.hidden = true;
  userBtn.setAttribute('aria-expanded', 'false');
}

function toggleUserMenu() {
  const open = userMenu.hidden;
  userMenu.hidden = !open;
  userBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function setupShell() {
  if (shellReady) return;
  shellReady = true;
  menuBtn.addEventListener('click', () => (navOpen ? closeNav() : openNav()));
  scrimEl.addEventListener('click', closeNav);
  userBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleUserMenu();
  });
  navEl.addEventListener('click', (event) => {
    if (event.target.closest('.nav-item')) closeNav();
  });
  userMenu.addEventListener('click', (event) => {
    if (event.target.closest('a, button')) closeUserMenu();
  });
  document.addEventListener('click', (event) => {
    if (userMenu.hidden) return;
    if (event.target.closest('#user-menu') || event.target.closest('#user-btn')) return;
    closeUserMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    closeNav();
    closeUserMenu();
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 980) closeNav();
  });
  window.addEventListener('hashchange', renderRoute);
  window.addEventListener('regen4:unauthorized', handleUnauthorized);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.status?.authenticated) refreshStatus();
  });
  logoutBtn.addEventListener('click', logout);
}

function showViewError(error) {
  viewEl.innerHTML = errorState(localizeError(error));
  const retry = viewEl.querySelector('[data-retry]');
  if (retry) retry.addEventListener('click', renderRoute);
}

function renderRoute() {
  if (!state.status?.authenticated) return;
  const route = parseRoute();
  currentRoute = route;
  const token = ++renderToken;
  if (viewCleanup) {
    try { viewCleanup(); } catch {}
    viewCleanup = null;
  }
  refreshShell();
  viewEl.innerHTML = '';
  let result;
  try {
    result = ROUTES[route].module.mount(viewEl, ctx);
  } catch (error) {
    showViewError(error);
    return;
  }
  Promise.resolve(result).then((cleanup) => {
    if (token === renderToken) viewCleanup = typeof cleanup === 'function' ? cleanup : null;
  }).catch(showViewError);
  window.scrollTo(0, 0);
}

function stopStatusPolling() {
  if (statusTimer) {
    clearInterval(statusTimer);
    statusTimer = null;
  }
}

function startStatusPolling() {
  stopStatusPolling();
  statusTimer = setInterval(refreshStatus, 45000);
}

async function refreshStatus() {
  try {
    const status = await api.get('/auth/status');
    if (!status.authenticated) {
      handleUnauthorized();
      return;
    }
    setStatus(status);
    setOnline(true);
    setConnection('online');
    refreshUser();
    refreshStatusPills();
  } catch (error) {
    if (error.status === 401) {
      setConnection('offline');
      handleUnauthorized();
      return;
    }
    if (error.status >= 500) {
      setOnline(true);
      setConnection('error');
    } else {
      setOnline(false);
      setConnection('offline');
    }
    refreshStatusPills();
  }
}

async function logout() {
  try {
    await api.post('/auth/logout');
  } catch {}
  stopStatusPolling();
  if (viewCleanup) {
    try { viewCleanup(); } catch {}
    viewCleanup = null;
  }
  setStatus({ ...(state.status || {}), authenticated: false, username: null });
  setConnection('offline');
  shellEl.classList.add('hidden');
  authEl.classList.remove('hidden');
  authEl.innerHTML = '';
  authEl.classList.remove('hidden');
  shellEl.classList.add('hidden');
  hideBoot();
  showAuth({ setupRequired: false, authenticated: false });
  toast(t('auth.signedOut'), 'success');
}

function handleUnauthorized() {
  if (unauthorizedBusy || !state.status?.authenticated) return;
  unauthorizedBusy = true;
  stopStatusPolling();
  if (viewCleanup) {
    try { viewCleanup(); } catch {}
    viewCleanup = null;
  }
  setStatus({ ...(state.status || {}), authenticated: false, username: null });
  shellEl.classList.add('hidden');
  authEl.classList.remove('hidden');
  authEl.innerHTML = '';
  hideBoot();
  showAuth({ setupRequired: false, authenticated: false });
  toast(t('auth.sessionExpired'), 'warn');
  setTimeout(() => { unauthorizedBusy = false; }, 800);
}

function showAuth(status) {
  if (authCleanup) {
    try { authCleanup(); } catch {}
    authCleanup = null;
  }
  authEl.innerHTML = '';
  authCleanup = authView.mount(authEl, {
    setupRequired: Boolean(status?.setupRequired),
    onAuthenticated: handleAuthenticated
  });
  shellEl.classList.add('hidden');
  authEl.classList.remove('hidden');
}

async function handleAuthenticated(status) {
  setStatus(status);
  setConnection('online');
  if (authCleanup) {
    try { authCleanup(); } catch {}
    authCleanup = null;
  }
  authEl.innerHTML = '';
  try {
    const settings = await api.get('/settings');
    setSettings(settings);
  } catch (error) {
    if (error.status === 401) {
      showAuth({ setupRequired: false });
      return;
    }
  }
  shellEl.classList.remove('hidden');
  authEl.classList.add('hidden');
  hideBoot();
  setupShell();
  currentRoute = parseRoute();
  refreshShell();
  renderRoute();
  startStatusPolling();
}

async function fetchStatusWithRetry(attempts = 4) {
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await api.get('/auth/status');
    } catch (error) {
      lastError = error;
      // Only retry transient failures (network / 5xx); auth errors are final.
      if (error.status && error.status < 500) throw error;
      if (i < attempts - 1) await new Promise((resolve) => setTimeout(resolve, 700 * (i + 1)));
    }
  }
  throw lastError;
}

async function boot() {
  restoreStoredAppearance();
  applyStaticTranslations();
  setConnection('starting');
  refreshStatusPills();
  try {
    const status = await fetchStatusWithRetry();
    setStatus(status);
    setConnection(status.authenticated ? 'online' : 'offline');
    if (status.authenticated) {
      try {
        const settings = await api.get('/settings');
        setSettings(settings);
      } catch (error) {
        if (error.status === 401) {
          showAuth({ setupRequired: false });
          hideBoot();
          return;
        }
      }
      shellEl.classList.remove('hidden');
      authEl.classList.add('hidden');
      hideBoot();
      setupShell();
      currentRoute = parseRoute();
      refreshShell();
      renderRoute();
      startStatusPolling();
    } else {
      showAuth(status);
      hideBoot();
    }
  } catch (error) {
    // Boot failed (e.g. the server was not reachable yet). Report the real
    // cause on screen (boot-guard) and show an actionable retry screen instead
    // of a frozen loading indicator.
    if (typeof window.__regen4BootError === 'function') {
      window.__regen4BootError((error && (error.message || error.status)) || 'boot failed');
    }
    hideBoot();
    showBootFailure(localizeError(error));
  }
}

function showBootFailure(message) {
  shellEl.classList.add('hidden');
  authEl.classList.remove('hidden');
  authEl.innerHTML = `<div class="auth-panel" style="grid-column:1/-1">
    <div class="auth-card">
      <div class="auth-mini-brand">
        <span class="brand-tile"><img src="/logo.png" alt="" width="38" height="38"></span>
        <span class="brand-text"><span class="brand-name">REGEN4</span><span class="brand-sub">SPACE</span></span>
      </div>
      <h1>${escapeHtml(t('errors.generic'))}</h1>
      <p class="auth-sub">${escapeHtml(message)}</p>
      <button type="button" class="btn btn-primary" data-boot-retry>${escapeHtml(t('common.retry'))}</button>
    </div>
  </div>`;
  const retry = authEl.querySelector('[data-boot-retry]');
  if (retry) retry.addEventListener('click', () => location.reload());
}

boot();
