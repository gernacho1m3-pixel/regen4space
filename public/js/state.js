import { setLocale } from './i18n.js';

const listeners = new Set();

export const state = {
  status: null,
  settings: null,
  online: true,
  connection: 'starting'
};

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(event) {
  for (const listener of [...listeners]) {
    try { listener(event, state); } catch {}
  }
}

export function setStatus(status) {
  state.status = status || null;
  state.online = true;
  emit('status');
}

export function setOnline(online) {
  const next = Boolean(online);
  if (state.online === next) return;
  state.online = next;
  emit('online');
}

export function setConnection(connection) {
  const next = ['starting', 'online', 'offline', 'error'].includes(connection) ? connection : 'offline';
  if (state.connection === next) return;
  state.connection = next;
  emit('connection');
}

const APPEARANCE_KEY = 'regen4.appearance';

export function setSettings(settings) {
  state.settings = settings || null;
  if (settings?.appearance) {
    setLocale(settings.appearance.language);
    applyAppearance(settings.appearance);
    try {
      localStorage.setItem(APPEARANCE_KEY, JSON.stringify(settings.appearance));
    } catch {}
  }
  emit('settings');
}

export function restoreStoredAppearance() {
  try {
    const raw = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      if (raw.language) setLocale(raw.language);
      applyAppearance(raw);
    }
  } catch {}
}

export function defaultAppearance() {
  return {
    language: 'en',
    accent: '#A3E635',
    panel: '#18181B',
    background: '#09090B',
    blur: 8
  };
}

export function currentAppearance() {
  return state.settings?.appearance || defaultAppearance();
}

function normalizeHex(value, fallback) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function hexToRgb(hex) {
  const value = normalizeHex(hex, '#000000').slice(1);
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16)
  };
}

function channel(value) {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export function mixHex(a, b, weightA) {
  const left = hexToRgb(a);
  const right = hexToRgb(b);
  const weight = Math.max(0, Math.min(1, weightA));
  const toHex = (n) => Math.round(n).toString(16).padStart(2, '0');
  return `#${toHex(left.r * weight + right.r * (1 - weight))}${toHex(left.g * weight + right.g * (1 - weight))}${toHex(left.b * weight + right.b * (1 - weight))}`;
}

function bestInk(background) {
  return contrast(background, '#FAFAFA') >= contrast(background, '#0A0A0A') ? '#FAFAFA' : '#0A0A0A';
}

export function appearanceValues(appearance = defaultAppearance()) {
  const accent = normalizeHex(appearance.accent, '#A3E635');
  const panel = normalizeHex(appearance.panel, '#18181B');
  const background = normalizeHex(appearance.background, '#09090B');
  const text = bestInk(panel);
  return {
    accent,
    panel,
    background,
    text,
    muted: mixHex(text, panel, 0.58),
    faint: mixHex(text, panel, 0.42),
    accentInk: bestInk(accent),
    blur: Math.max(0, Math.min(24, Number(appearance.blur) || 0))
  };
}

export function applyAppearance(appearance = defaultAppearance(), target = document.documentElement) {
  const values = appearanceValues(appearance);
  target.style.setProperty('--accent', values.accent);
  target.style.setProperty('--accent-ink', values.accentInk);
  target.style.setProperty('--panel', values.panel);
  target.style.setProperty('--bg', values.background);
  target.style.setProperty('--text', values.text);
  target.style.setProperty('--muted', values.muted);
  target.style.setProperty('--faint', values.faint);
  target.style.setProperty('--blur', `${values.blur}px`);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', values.background);
  return values;
}
