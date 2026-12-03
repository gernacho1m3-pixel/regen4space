import { api } from '../api.js';
import { state } from '../state.js';
import { t, localizeError } from '../i18n.js';
import {
  icon,
  escapeHtml,
  escapeAttr,
  statusDot,
  toast,
  confirmDialog,
  setBusy
} from '../ui.js';

const MAX_OUTPUT_LINES = 1200;
const STYLE_KEY = 'regen4.terminalStyle';

const ANSI_CLASSES = {
  1: 'ansi-bold',
  2: 'ansi-dim',
  3: 'ansi-italic',
  4: 'ansi-underline'
};

const ANSI_COLORS = {
  30: '#6b7280', 31: '#f87171', 32: '#4ade80', 33: '#fbbf24',
  34: '#60a5fa', 35: '#c084fc', 36: '#22d3ee', 37: '#e5e7eb',
  90: '#9ca3af', 91: '#fca5a5', 92: '#86efac', 93: '#fcd34d',
  94: '#93c5fd', 95: '#d8b4fe', 96: '#67e8f9', 97: '#f9fafb'
};

function ansiToHtml(value) {
  const text = String(value == null ? '' : value)
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');
  const tokens = text.split(/(\u001b\[[0-9;]*m)/g);
  const classes = new Set();
  let color = null;
  let output = '';
  for (const token of tokens) {
    const match = token.match(/^\u001b\[([0-9;]*)m$/);
    if (match) {
      const codes = (match[1] || '0').split(';').map(Number);
      for (const code of codes) {
        if (code === 0) {
          classes.clear();
          color = null;
        } else if (ANSI_CLASSES[code]) {
          classes.add(ANSI_CLASSES[code]);
        } else if (code === 22) {
          classes.delete('ansi-bold');
          classes.delete('ansi-dim');
        } else if (code === 23) {
          classes.delete('ansi-italic');
        } else if (code === 24) {
          classes.delete('ansi-underline');
        } else if (ANSI_COLORS[code]) {
          color = ANSI_COLORS[code];
        } else if (code === 39) {
          color = null;
        }
      }
      continue;
    }
    const clean = token
      .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
      .replace(/\u001b[@-_]/g, '');
    if (!clean) continue;
    const cls = [...classes].join(' ');
    const style = color ? ` style="color:${color}"` : '';
    output += `<span class="${cls}"${style}>${escapeHtml(clean)}</span>`;
  }
  return output;
}

function storedStyle() {
  try {
    const value = localStorage.getItem(STYLE_KEY);
    return ['linux', 'cmd', 'minimal'].includes(value) ? value : 'linux';
  } catch {
    return 'linux';
  }
}

export function mount(root) {
  let disposed = false;
  let sessions = [];
  let activeId = null;
  let socket = null;
  let connectionToken = 0;
  let reconnectTimer = null;
  let connectionState = 'disconnected';
  let running = false;
  let commandHistory = [];
  let historyCursor = -1;
  let cwd = '';
  let reconnectDelay = 1200;
  let reconnectAttempts = 0;

  root.innerHTML = `<div class="page-head">
      <div>
        <h2 class="page-title">${escapeHtml(t('terminal.title'))}</h2>
        <p class="page-sub">${escapeHtml(t('terminal.subtitle'))}</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" data-action="new-session">${icon('plus', 16)}${escapeHtml(t('terminal.newSession'))}</button>
      </div>
    </div>
    <div class="panel term-panel" data-term-style="linux">
      <div class="term-bar">
        <div class="term-tabs" data-tabs></div>
        <div class="term-bar-actions">
          <select class="select term-style" data-style aria-label="${escapeAttr(t('terminal.style'))}">
            <option value="linux">${escapeHtml(t('terminal.styleLinux'))}</option>
            <option value="cmd">${escapeHtml(t('terminal.styleCmd'))}</option>
            <option value="minimal">${escapeHtml(t('terminal.styleMinimal'))}</option>
          </select>
          <span class="term-conn" data-conn></span>
          <button type="button" class="icon-btn" data-action="cancel" title="${escapeAttr(t('terminal.cancelCommand'))}" aria-label="${escapeAttr(t('terminal.cancelCommand'))}">${icon('square', 15)}</button>
          <button type="button" class="icon-btn" data-action="clear" title="${escapeAttr(t('terminal.clearOutput'))}" aria-label="${escapeAttr(t('terminal.clearOutput'))}">${icon('trash', 15)}</button>
        </div>
      </div>
      <div class="term-out" data-output></div>
      <div class="term-input-row">
        <span class="term-prompt" data-prompt></span>
        <input class="term-input" data-input type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${escapeAttr(t('terminal.placeholder'))}" aria-label="${escapeAttr(t('terminal.commandLabel'))}">
        <button type="button" class="btn btn-sm btn-primary" data-action="run">${escapeHtml(t('terminal.run'))}</button>
      </div>
      <div class="term-status-note" data-note>${escapeHtml(t('terminal.statusNote'))}</div>
    </div>`;

  const tabsEl = root.querySelector('[data-tabs]');
  const outputEl = root.querySelector('[data-output]');
  const promptEl = root.querySelector('[data-prompt]');
  const inputEl = root.querySelector('[data-input]');
  const connEl = root.querySelector('[data-conn]');
  const panelEl = root.querySelector('.term-panel');
  const styleEl = root.querySelector('[data-style]');
  let termStyle = storedStyle();

  function applyStyle(style) {
    termStyle = ['linux', 'cmd', 'minimal'].includes(style) ? style : 'linux';
    if (panelEl) panelEl.dataset.termStyle = termStyle;
    if (styleEl) styleEl.value = termStyle;
    try {
      localStorage.setItem(STYLE_KEY, termStyle);
    } catch {}
    updatePrompt();
  }

  styleEl?.addEventListener('change', () => applyStyle(styleEl.value));

  root.addEventListener('click', (event) => {
    const close = event.target.closest('[data-close-session]');
    if (close) {
      closeSession(close.dataset.closeSession);
      return;
    }
    const tab = event.target.closest('[data-session-id]');
    if (tab) {
      activate(tab.dataset.sessionId);
      return;
    }
    const action = event.target.closest('[data-action]');
    if (!action) return;
    const name = action.dataset.action;
    if (name === 'new-session') createSession(action);
    else if (name === 'run') runCommand();
    else if (name === 'cancel') cancelCommand();
    else if (name === 'clear') clearOutput();
  });

  inputEl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      runCommand();
      return;
    }
    if (event.ctrlKey && (event.key === 'c' || event.key === 'C')) {
      event.preventDefault();
      cancelCommand();
      return;
    }
    if (event.ctrlKey && (event.key === 'l' || event.key === 'L')) {
      event.preventDefault();
      clearOutput();
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveHistory(-1);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveHistory(1);
    }
  });

  function username() {
    return state.status?.username || 'regen4';
  }

  function renderTabs() {
    if (!sessions.length) {
      tabsEl.innerHTML = `<span class="faint" style="font-size:11px;padding:0 4px">${escapeHtml(t('terminal.noSessions'))}</span>`;
      return;
    }
    tabsEl.innerHTML = sessions.map((session) => `<button type="button" class="term-tab${session.id === activeId ? ' active' : ''}" data-session-id="${escapeAttr(session.id)}">
      ${icon('terminal', 12)}
      <span>${escapeHtml(session.name)}</span>
      <span class="tab-close" data-close-session="${escapeAttr(session.id)}" title="${escapeAttr(t('terminal.closeSession'))}" aria-label="${escapeAttr(t('terminal.closeSession'))}">${icon('x', 11)}</span>
    </button>`).join('');
  }

  function setConnection(next) {
    connectionState = next;
    const map = {
      connected: { status: 'online', label: t('terminal.connected') },
      connecting: { status: 'starting', label: t('terminal.connecting') },
      reconnecting: { status: 'starting', label: t('terminal.reconnecting') },
      disconnected: { status: 'offline', label: t('terminal.disconnected') }
    };
    const view = map[next] || map.disconnected;
    connEl.innerHTML = `${statusDot(view.status)}<span>${escapeHtml(view.label)}</span>`;
  }

  function updatePrompt() {
    const session = sessions.find((item) => item.id === activeId);
    const current = cwd || session?.cwd || '~';
    if (termStyle === 'cmd') promptEl.textContent = `${current}>`;
    else if (termStyle === 'minimal') promptEl.textContent = `${current}$`;
    else promptEl.textContent = `${username()}:${current}$`;
    promptEl.title = promptEl.textContent;
    inputEl.disabled = !activeId;
    inputEl.placeholder = activeId ? t('terminal.placeholder') : t('terminal.noSessions');
  }

  function activate(id) {
    if (!id || id === activeId) return;
    if (!sessions.some((session) => session.id === id)) return;
    activeId = id;
    const session = sessions.find((item) => item.id === id);
    cwd = session?.cwd || '';
    renderTabs();
    updatePrompt();
    connect();
    if (window.innerWidth > 860) inputEl.focus();
  }

  async function loadSessions(autoCreate = true) {
    try {
      const result = await api.get('/terminal/sessions');
      if (disposed) return;
      sessions = Array.isArray(result.sessions) ? result.sessions : [];
      const hadActive = Boolean(activeId);
      if (!sessions.some((session) => session.id === activeId)) {
        activeId = sessions[0]?.id || null;
        cwd = sessions[0]?.cwd || '';
      }
      // Recreate a lost session so the terminal never gets stuck: always on
      // first load when there are no sessions, and on reconnect resync when the
      // previously active session disappeared.
      if (!sessions.length && (autoCreate || hadActive)) {
        await createSession(null, true);
        return;
      }
      renderTabs();
      updatePrompt();
      if (activeId) connect();
      else {
        disconnect();
        renderEmpty();
      }
    } catch (error) {
      if (disposed) return;
      outputEl.innerHTML = '';
      appendSystem(localizeError(error), 'out-err');
      toast(localizeError(error), 'error');
    }
  }

  async function createSession(button, silent = false) {
    if (button) setBusy(button, true, '');
    try {
      const result = await api.post('/terminal/sessions', {});
      if (disposed) return;
      const session = result.session;
      sessions.push(session);
      activeId = session.id;
      cwd = session.cwd || '';
      renderTabs();
      updatePrompt();
      connect();
      if (window.innerWidth > 860) inputEl.focus();
    } catch (error) {
      if (!disposed) {
        toast(localizeError(error), 'error');
        if (silent) renderEmpty();
      }
    } finally {
      if (button) setBusy(button, false);
    }
  }

  async function closeSession(id) {
    const session = sessions.find((item) => item.id === id);
    if (!session) return;
    const confirmed = await confirmDialog({
      title: t('terminal.closeSession'),
      message: t('terminal.closeConfirm', { name: session.name }),
      confirmLabel: t('terminal.closeSession'),
      danger: true
    });
    if (!confirmed || disposed) return;
    try {
      await api.del(`/terminal/sessions/${encodeURIComponent(id)}`);
      if (disposed) return;
      const index = sessions.findIndex((item) => item.id === id);
      sessions = sessions.filter((item) => item.id !== id);
      if (activeId === id) {
        activeId = sessions[index]?.id || sessions[index - 1]?.id || null;
        cwd = sessions.find((item) => item.id === activeId)?.cwd || '';
        if (activeId) {
          renderTabs();
          updatePrompt();
          connect();
        } else {
          disconnect();
          renderTabs();
          updatePrompt();
          renderEmpty();
        }
      } else {
        renderTabs();
      }
      toast(t('terminal.sessionClosed', { name: session.name }), 'success');
    } catch (error) {
      toast(localizeError(error), 'error');
    }
  }

  function disconnect() {
    connectionToken += 1;
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
    if (socket) {
      try { socket.close(); } catch {}
      socket = null;
    }
    setConnection('disconnected');
  }

  function connect() {
    disconnect();
    if (!activeId) {
      renderEmpty();
      return;
    }
    const token = connectionToken;
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    let next;
    try {
      next = new WebSocket(`${protocol}//${location.host}/ws/terminal?session=${encodeURIComponent(activeId)}`);
    } catch (error) {
      setConnection('disconnected');
      appendSystem(localizeError(error), 'out-err');
      return;
    }
    socket = next;
    setConnection('connecting');
    if (!outputEl.childElementCount) appendSystem(t('terminal.connectingHint'), 'out-hint');

    next.addEventListener('open', () => {
      if (token !== connectionToken) return;
      reconnectAttempts = 0;
      setConnection('connected');
    });

    next.addEventListener('message', (event) => {
      if (token !== connectionToken || disposed) return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      handleMessage(message);
    });

    next.addEventListener('close', () => {
      if (token !== connectionToken || disposed) return;
      socket = null;
      setConnection('reconnecting');
      reconnectAttempts += 1;
      if (reconnectAttempts >= 3) {
        reconnectAttempts = 0;
        appendSystem(t('terminal.reconnectHint'), 'out-hint');
        // Re-sync sessions with the server. If the stored session no longer
        // exists (e.g. after a server restart) this recreates or switches it
        // instead of reconnecting to a dead id forever.
        loadSessions(false);
        return;
      }
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        if (!disposed && activeId) connect();
      }, reconnectDelay);
    });

    next.addEventListener('error', () => {
      if (token === connectionToken) setConnection('disconnected');
    });
  }

  function handleMessage(message) {
    if (!message || !message.type) return;
    switch (message.type) {
      case 'ready':
        setConnection('connected');
        outputEl.innerHTML = '';
        if (message.session?.cwd) {
          cwd = message.session.cwd;
          const session = sessions.find((item) => item.id === activeId);
          if (session) session.cwd = cwd;
          renderTabs();
          updatePrompt();
        }
        if (message.history) appendOutput(message.history);
        else appendSystem(t('terminal.readyHint'), 'out-hint');
        break;
      case 'start':
        running = true;
        if (message.cwd) {
          cwd = message.cwd;
          updatePrompt();
        }
        appendOutput(`$ ${message.command}\n`, 'out-echo');
        break;
      case 'stdout':
        if (message.cwd) {
          cwd = message.cwd;
          const current = sessions.find((item) => item.id === activeId);
          if (current) current.cwd = cwd;
          updatePrompt();
        }
        if (message.data) appendOutput(message.data);
        break;
      case 'stderr':
        appendOutput(message.data, 'out-err');
        break;
      case 'exit':
        running = false;
        appendSystem(t('terminal.exit', { code: message.code == null ? '?' : message.code }), 'out-exit');
        break;
      case 'prompt':
        if (message.cwd) {
          cwd = message.cwd;
          const session = sessions.find((item) => item.id === activeId);
          if (session) session.cwd = cwd;
          updatePrompt();
        }
        break;
      case 'error':
        appendSystem(message.message || t('common.unknownError'), 'out-err');
        if (/session/i.test(message.message || '')) {
          loadSessions(false);
        }
        break;
      default:
        break;
    }
  }

  function appendOutput(value, className = '') {
    const html = ansiToHtml(value);
    if (!html) return;
    const el = document.createElement('div');
    el.className = `out-line${className ? ` ${className}` : ''}`;
    el.innerHTML = html;
    appendNode(el);
  }

  function appendSystem(value, className = 'out-sys') {
    if (!value) return;
    const el = document.createElement('div');
    el.className = `out-line ${className}`;
    el.textContent = value;
    appendNode(el);
  }

  function appendNode(el) {
    const nearBottom = outputEl.scrollHeight - outputEl.scrollTop - outputEl.clientHeight < 90;
    outputEl.appendChild(el);
    while (outputEl.childElementCount > MAX_OUTPUT_LINES) outputEl.firstElementChild.remove();
    if (nearBottom) outputEl.scrollTop = outputEl.scrollHeight;
  }

  function clearOutput() {
    outputEl.innerHTML = '';
    appendSystem(t('terminal.cleared'), 'out-hint');
  }

  function renderEmpty() {
    outputEl.innerHTML = `<div class="empty" style="border:0;background:transparent">
      <div class="empty-icon">${icon('terminal', 22)}</div>
      <h3>${escapeHtml(t('terminal.noSessions'))}</h3>
      <p>${escapeHtml(t('terminal.noSessionsHint'))}</p>
      <button type="button" class="btn btn-sm btn-primary" data-action="new-session">${icon('plus', 14)}${escapeHtml(t('terminal.newSession'))}</button>
    </div>`;
  }

  function runCommand() {
    const command = inputEl.value;
    if (!command.trim()) return;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      toast(t('terminal.notConnected'), 'warn');
      return;
    }
    if (command.trim() === 'clear' || command.trim() === 'cls') {
      inputEl.value = '';
      clearOutput();
      return;
    }
    socket.send(JSON.stringify({ type: 'run', command }));
    if (commandHistory[commandHistory.length - 1] !== command) commandHistory.push(command);
    historyCursor = commandHistory.length;
    inputEl.value = '';
    inputEl.focus();
    outputEl.scrollTop = outputEl.scrollHeight;
  }

  function cancelCommand() {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'cancel' }));
    }
  }

  function moveHistory(direction) {
    if (!commandHistory.length) return;
    historyCursor = Math.max(0, Math.min(commandHistory.length, historyCursor + direction));
    inputEl.value = historyCursor >= commandHistory.length ? '' : commandHistory[historyCursor];
    requestAnimationFrame(() => inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length));
  }

  function handleOnline() {
    if (activeId && (!socket || socket.readyState > WebSocket.OPEN)) connect();
  }

  function handleOffline() {
    setConnection('disconnected');
    appendSystem(t('terminal.offlineHint'), 'out-hint');
  }

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  setConnection('disconnected');
  applyStyle(termStyle);
  loadSessions(true);
  if (window.innerWidth > 860) requestAnimationFrame(() => inputEl.focus());

  return () => {
    disposed = true;
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
    disconnect();
  };
}

