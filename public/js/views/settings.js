import { api } from '../api.js';
import { state, applyAppearance, defaultAppearance } from '../state.js';
import { t, localizeError, localizeFieldErrors } from '../i18n.js';
import {
  icon,
  escapeHtml,
  escapeAttr,
  statusDot,
  badge,
  loadingBlock,
  errorState,
  toast,
  confirmDialog,
  setBusy,
  setFieldErrors,
  clearFieldErrors,
  formValues
} from '../ui.js';

let activeTab = 'account';

const TABS = [
  { id: 'account', icon: 'user', label: 'settings.account' },
  { id: 'appearance', icon: 'palette', label: 'settings.appearance' },
  { id: 'server', icon: 'server', label: 'settings.server' },
  { id: 'security', icon: 'shield', label: 'settings.security' }
];

const THEMES = [
  { key: 'settings.defaults', accent: '#A3E635', panel: '#18181B', background: '#09090B' },
  { key: 'settings.themeGraphite', accent: '#94A3B8', panel: '#1C1C1F', background: '#0B0B0D' },
  { key: 'settings.themeInk', accent: '#60A5FA', panel: '#181A20', background: '#0A0B0F' },
  { key: 'settings.themeSlate', accent: '#38BDF8', panel: '#182028', background: '#081018' },
  { key: 'settings.themeForest', accent: '#34D399', panel: '#14201A', background: '#06100B' },
  { key: 'settings.themeEmber', accent: '#FB923C', panel: '#211713', background: '#0F0806' }
];

const HEX = /^#[0-9a-fA-F]{6}$/;

function cloneAppearance(appearance) {
  return {
    language: appearance?.language === 'id' ? 'id' : 'en',
    accent: HEX.test(appearance?.accent) ? appearance.accent : '#A3E635',
    panel: HEX.test(appearance?.panel) ? appearance.panel : '#18181B',
    background: HEX.test(appearance?.background) ? appearance.background : '#09090B',
    blur: Math.max(0, Math.min(24, Number(appearance?.blur) || 0))
  };
}

function passwordField(name, label, fieldName, autocomplete) {
  return `<div class="field" data-field="${fieldName}">
    <label for="${name}">${escapeHtml(label)}</label>
    <div class="password-wrap">
      <input class="input" id="${name}" name="${name}" type="password" autocomplete="${autocomplete}" required>
      <button type="button" class="password-toggle" data-toggle-password="${name}" aria-label="${escapeAttr(t('auth.password'))}">${icon('eye', 16)}</button>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  let disposed = false;
  let settings = null;
  let loaded = false;
  let failed = null;
  let savedAppearance = null;
  let appearanceDraft = null;

  root.innerHTML = `<div class="page-head">
      <div>
        <h2 class="page-title">${escapeHtml(t('settings.title'))}</h2>
        <p class="page-sub">${escapeHtml(t('settings.subtitle'))}</p>
      </div>
    </div>
    <div class="settings-layout">
      <nav class="panel settings-tabs" aria-label="${escapeAttr(t('settings.tabsLabel'))}" data-tabs>
        ${TABS.map((tab) => `<button type="button" class="settings-tab${tab.id === activeTab ? ' active' : ''}" data-tab="${tab.id}">${icon(tab.icon, 15)}${escapeHtml(t(tab.label))}</button>`).join('')}
      </nav>
      <div class="settings-content" data-content>${loadingBlock(t('common.loading'))}</div>
    </div>`;

  const tabsEl = root.querySelector('[data-tabs]');
  const content = root.querySelector('[data-content]');

  root.addEventListener('click', (event) => {
    const tab = event.target.closest('[data-tab]');
    if (tab) {
      switchTab(tab.dataset.tab);
      return;
    }
    if (event.target.closest('[data-retry]')) {
      loaded = false;
      renderContent();
      load();
      return;
    }
    const toggle = event.target.closest('[data-toggle-password]');
    if (toggle) {
      const input = content.querySelector(`#${toggle.dataset.togglePassword}`);
      if (!input) return;
      input.type = input.type === 'password' ? 'text' : 'password';
      toggle.innerHTML = icon(input.type === 'password' ? 'eye' : 'eyeOff', 16);
      return;
    }
    if (event.target.closest('[data-action="logout"]')) {
      logout();
      return;
    }
    const theme = event.target.closest('[data-theme]');
    if (theme) {
      applyTheme(Number(theme.dataset.theme));
      return;
    }
    if (event.target.closest('[data-action="reset-appearance"]')) {
      resetAppearance();
    }
  });

  function renderTabs() {
    for (const button of tabsEl.querySelectorAll('[data-tab]')) {
      button.classList.toggle('active', button.dataset.tab === activeTab);
    }
  }

  function switchTab(id) {
    if (!TABS.some((tab) => tab.id === id) || id === activeTab) return;
    if (activeTab === 'appearance') {
      applyAppearance(state.settings?.appearance || savedAppearance || defaultAppearance());
      if (settings) appearanceDraft = cloneAppearance(settings.appearance);
    }
    activeTab = id;
    if (id === 'appearance' && settings) appearanceDraft = cloneAppearance(settings.appearance);
    renderTabs();
    renderContent();
  }

  function section(title, body, extra = '') {
    return `<div class="settings-section"><h3>${escapeHtml(title)}</h3>${body ? `<p>${escapeHtml(body)}</p>` : ''}${extra}</div>`;
  }

  function pathsHtml() {
    const paths = settings.paths || {};
    const rows = [
      ['settings.projectPath', paths.project],
      ['settings.homePath', paths.home],
      ['settings.dataPath', paths.data],
      ['settings.logPath', paths.logs]
    ];
    return `<div class="panel"><div class="panel-body"><div class="paths-list">${rows.map(([key, value]) => `<div class="path-row"><span>${escapeHtml(t(key))}</span><code>${escapeHtml(value || '—')}</code></div>`).join('')}</div></div></div>`;
  }

  function accountHtml() {
    const username = settings.user?.username || '';
    return `<div class="panel"><div class="panel-body">
        ${section(t('settings.accountSection'), t('settings.accountBody'), `<div class="account-block"><div class="account-avatar">${escapeHtml(username.slice(0, 1) || '?')}</div><div><div class="account-name">${escapeHtml(username)}</div><div class="account-role">${escapeHtml(t('auth.role'))}</div></div></div>`)}
      </div></div>

      <div class="panel mt-16"><div class="panel-body">
        ${section(t('settings.changeUsername'), t('settings.changeUsernameBody'), `<form class="settings-form" data-account-form="username">
          <div class="form-grid">
            <div class="field" data-field="username"><label for="account-username">${escapeHtml(t('auth.username'))}</label><input class="input" id="account-username" name="username" autocomplete="username" value="${escapeAttr(username)}" required></div>
            ${passwordField('account-current-password', t('auth.currentPassword'), 'currentPassword', 'current-password')}
          </div>
          <div class="form-actions"><button type="submit" class="btn btn-primary">${escapeHtml(t('common.save'))}</button></div>
        </form>`)}
      </div></div>

      <div class="panel mt-16"><div class="panel-body">
        ${section(t('settings.changePassword'), t('settings.changePasswordBody'), `<form class="settings-form" data-account-form="password">
          <div class="form-grid">
            ${passwordField('account-old-password', t('auth.currentPassword'), 'currentPassword', 'current-password')}
            ${passwordField('account-new-password', t('auth.newPassword'), 'newPassword', 'new-password')}
            <div class="field full" data-field="confirmPassword"><label for="account-confirm-password">${escapeHtml(t('auth.confirmPassword'))}</label><input class="input" id="account-confirm-password" name="confirmPassword" type="password" autocomplete="new-password" required></div>
          </div>
           <div class="form-actions"><button type="submit" class="btn btn-primary">${escapeHtml(t('common.save'))}</button></div>
         </form>`)}
       </div></div>

       <div class="panel mt-16"><div class="panel-body">
         ${section(t('settings.sessionNote'), '', `<div class="form-actions"><button type="button" class="btn btn-outline" data-action="logout">${icon('power', 15)}${escapeHtml(t('settings.logout'))}</button></div>`)}
       </div></div>`;
  }

  function colorField(key, label, hint) {
    const value = appearanceDraft[key];
    return `<div class="field" data-field="${key}">
      <label>${escapeHtml(label)}</label>
      <div class="color-field">
        <input type="color" class="color-input" value="${escapeAttr(value)}" data-color="${key}" aria-label="${escapeAttr(label)}">
        <input class="input mono" value="${escapeAttr(value.toUpperCase())}" data-hex="${key}" maxlength="7" spellcheck="false" aria-label="${escapeAttr(label)}">
      </div>
      ${hint ? `<p class="faint" style="margin:6px 0 0;font-size:11px">${escapeHtml(hint)}</p>` : ''}
    </div>`;
  }

  function previewHtml() {
    return `<div class="preview-shell">
      <div class="preview-panel" data-preview-panel style="--preview-panel:${escapeAttr(appearanceDraft.panel)};--preview-blur:${appearanceDraft.blur}px">
        <div class="preview-panel-top"><span class="preview-panel-title">${escapeHtml(t('settings.previewLabel'))}</span>${badge(t('settings.previewStatus'), 'success')}</div>
        <div class="preview-panel-value">${escapeHtml(t('settings.previewValue'))}</div>
        <div class="preview-panel-sub">${escapeHtml(t('settings.previewSub'))}</div>
        <button type="button" class="btn btn-primary">${escapeHtml(t('settings.previewButton'))}</button>
        <div class="preview-bar">${statusDot('online')}<span>${escapeHtml(t('settings.previewStatus'))}</span></div>
      </div>
    </div>`;
  }

  function appearanceHtml() {
    return `<div class="panel"><div class="panel-body">
      ${section(t('settings.language'), '', `<div class="settings-form"><div class="field"><label for="appearance-language">${escapeHtml(t('settings.language'))}</label><select class="select" id="appearance-language" data-appearance-language><option value="en"${appearanceDraft.language === 'en' ? ' selected' : ''}>${escapeHtml(t('settings.english'))}</option><option value="id"${appearanceDraft.language === 'id' ? ' selected' : ''}>${escapeHtml(t('settings.indonesian'))}</option></select><p class="faint" style="margin:6px 0 0;font-size:11px">${escapeHtml(t('settings.languageHint'))}</p></div></div>`)}
    </div></div>

    <div class="panel mt-16"><div class="panel-body">
      ${section(t('settings.accentColor'), t('settings.accentHint'), `<div class="settings-form">
        ${colorField('accent', t('settings.accentColor'), '')}
        <div class="swatches mt-16">${THEMES.map((theme, index) => `<button type="button" class="swatch${appearanceDraft.accent.toLowerCase() === theme.accent.toLowerCase() ? ' active' : ''}" style="background:${theme.accent}" data-theme="${index}" title="${escapeAttr(t(theme.key))}" aria-label="${escapeAttr(t(theme.key))}"></button>`).join('')}</div>
      </div>`)}
      ${section(t('settings.panelColor'), t('settings.panelHint'), `<div class="settings-form">${colorField('panel', t('settings.panelColor'), '')}</div>`)}
      ${section(t('settings.backgroundColor'), t('settings.bgHint'), `<div class="settings-form">${colorField('background', t('settings.backgroundColor'), '')}</div>`)}
      ${section(t('settings.blurEffect'), t('settings.blurHint'), `<div class="settings-form"><div class="form-actions" style="gap:14px"><input type="range" min="0" max="24" step="1" class="range" value="${appearanceDraft.blur}" data-blur><span class="range-value" data-blur-value>${appearanceDraft.blur}px</span></div></div>`)}
      ${section(t('settings.previewTitle'), '', previewHtml())}
      <div class="form-actions mt-16"><button type="button" class="btn btn-primary" data-save-appearance>${escapeHtml(t('common.save'))}</button><button type="button" class="btn btn-ghost" data-action="reset-appearance">${escapeHtml(t('settings.resetAppearance'))}</button></div>
    </div></div>`;
  }

  function serverHtml() {
    const server = settings.server || {};
    return `<div class="panel"><div class="panel-body">
      ${section(t('settings.serverSection'), t('settings.serverBody'), `<form class="settings-form" data-server-form>
        <div class="form-grid">
          <div class="field" data-field="host"><label for="server-host">${escapeHtml(t('network.bindAddress'))}</label><select class="select" id="server-host" name="host"><option value="0.0.0.0"${server.host === '0.0.0.0' ? ' selected' : ''}>${escapeHtml(t('settings.bindAll'))}</option><option value="127.0.0.1"${server.host === '127.0.0.1' ? ' selected' : ''}>${escapeHtml(t('settings.bindLoopback'))}</option></select><p class="faint" style="margin:6px 0 0;font-size:11px">${escapeHtml(t('settings.bindHint'))}</p></div>
          <div class="field" data-field="port"><label for="server-port">${escapeHtml(t('settings.portLabel'))}</label><input class="input mono" id="server-port" name="port" type="number" min="1024" max="65535" value="${escapeAttr(server.port || 8787)}" required><p class="faint" style="margin:6px 0 0;font-size:11px">${escapeHtml(t('settings.portHint'))}</p></div>
          <div class="field" data-field="accessMode"><label for="server-mode">${escapeHtml(t('settings.accessMode'))}</label><select class="select" id="server-mode" name="accessMode"><option value="local"${server.accessMode === 'local' ? ' selected' : ''}>${escapeHtml(t('network.modeLocal'))}</option><option value="tunnel"${server.accessMode === 'tunnel' ? ' selected' : ''}>${escapeHtml(t('network.modeTunnel'))}</option></select></div>
          <div class="field"><label>${escapeHtml(t('settings.autoStartTunnel'))}</label><label class="switch-row" style="padding:4px 0"><span style="max-width:260px">${escapeHtml(t('settings.autoStartTunnelHint'))}</span><input type="checkbox" class="switch" name="tunnelAutoStart"${server.tunnelAutoStart ? ' checked' : ''}></label></div>
        </div>
        <div class="callout mt-16">${icon('info', 17)}<div>${escapeHtml(t('settings.restartHint'))}</div></div>
        <div class="form-actions mt-16"><button type="submit" class="btn btn-primary">${escapeHtml(t('common.save'))}</button></div>
      </form>`)}
      ${section(t('settings.paths'), '', pathsHtml())}
    </div></div>`;
  }

  function securityHtml() {
    const tunnel = settings.tunnel || {};
    const hasToken = Boolean(tunnel.hasToken);
    return `<div class="panel"><div class="panel-body">
      ${section(t('settings.securitySection'), t('settings.securityBody'), `<div class="info-grid">
        <div class="kv"><dt>${escapeHtml(t('settings.authStatus'))}</dt><dd><span class="cell-state">${statusDot('online')}${escapeHtml(t('settings.authEnabled'))}</span></dd></div>
        <div class="kv"><dt>${escapeHtml(t('settings.passwordHashing'))}</dt><dd>${escapeHtml(t('settings.passwordHashingValue'))}</dd></div>
        <div class="kv"><dt>${escapeHtml(t('settings.remoteExposure'))}</dt><dd>${escapeHtml(t(settings.server?.accessMode === 'tunnel' ? 'settings.remoteExposureOn' : 'settings.remoteExposureOff'))}</dd></div>
      </div>`)}
    </div></div>

    <div class="panel mt-16"><div class="panel-body">
      ${section(t('settings.tunnelSection'), t('settings.tunnelBody'), `<form class="settings-form" data-tunnel-form>
        <div class="field" data-field="token"><label for="tunnel-token">${escapeHtml(t('settings.tunnelToken'))}</label><div class="input-with-action"><input class="input" id="tunnel-token" name="token" type="password" autocomplete="new-password" placeholder="${escapeAttr(hasToken ? t('settings.tokenSaved') : t('settings.tunnelTokenPlaceholder'))}">${badge(hasToken ? t('settings.tokenSaved') : t('settings.noToken'), hasToken ? 'success' : '')}</div><p class="faint" style="margin:6px 0 0;font-size:11px">${escapeHtml(t('settings.tunnelTokenHint'))}</p></div>
        <div class="form-grid">
          <div class="field" data-field="hostname"><label for="tunnel-hostname">${escapeHtml(t('settings.tunnelHostname'))}</label><input class="input mono" id="tunnel-hostname" name="hostname" value="${escapeAttr(tunnel.hostname || '')}" placeholder="regen.example.com" autocomplete="off"><p class="faint" style="margin:6px 0 0;font-size:11px">${escapeHtml(t('settings.tunnelHostnameHint'))}</p></div>
          <div class="field" data-field="tunnelName"><label for="tunnel-name">${escapeHtml(t('settings.tunnelName'))}</label><input class="input mono" id="tunnel-name" name="tunnelName" value="${escapeAttr(tunnel.tunnelName || '')}" autocomplete="off"><p class="faint" style="margin:6px 0 0;font-size:11px">${escapeHtml(t('settings.tunnelNameHint'))}</p></div>
        </div>
        <label class="switch-row mt-16"><span><strong>${escapeHtml(t('settings.useConfig'))}</strong><span>${escapeHtml(t('settings.useConfigHint'))}</span></span><input type="checkbox" class="switch" name="useConfig"${tunnel.useConfig ? ' checked' : ''}></label>
        ${hasToken ? `<label class="switch-row"><span><strong>${escapeHtml(t('settings.clearToken'))}</strong><span>${escapeHtml(t('settings.tokenSaved'))}</span></span><input type="checkbox" class="switch" name="clearToken"></label>` : ''}
        <div class="callout mt-16">${icon('alertTriangle', 17)}<div>${escapeHtml(t('settings.dangerWarn'))}</div></div>
        <div class="form-actions mt-16"><button type="submit" class="btn btn-primary">${escapeHtml(t('common.save'))}</button></div>
      </form>`)}
    </div></div>

    <div class="panel mt-16"><div class="panel-body">
      ${section(t('settings.sessionNote'), '', `<div class="form-actions"><button type="button" class="btn btn-outline" data-action="logout">${icon('power', 15)}${escapeHtml(t('settings.logout'))}</button></div>`)}
    </div></div>`;
  }

  function renderContent() {
    if (!loaded) {
      content.innerHTML = failed ? errorState(localizeError(failed)) : loadingBlock(t('common.loading'));
      return;
    }
    if (activeTab === 'appearance' && !appearanceDraft) appearanceDraft = cloneAppearance(settings.appearance);
    if (activeTab === 'account') content.innerHTML = accountHtml();
    else if (activeTab === 'appearance') content.innerHTML = appearanceHtml();
    else if (activeTab === 'server') content.innerHTML = serverHtml();
    else content.innerHTML = securityHtml();
    attachContentHandlers();
  }

  function attachContentHandlers() {
    if (activeTab === 'account') {
      content.querySelector('[data-account-form="username"]')?.addEventListener('submit', saveUsername);
      content.querySelector('[data-account-form="password"]')?.addEventListener('submit', savePassword);
      return;
    }
    if (activeTab === 'appearance') {
      for (const input of content.querySelectorAll('[data-color]')) {
        input.addEventListener('input', () => updateColor(input.dataset.color, input.value));
      }
      for (const input of content.querySelectorAll('[data-hex]')) {
        input.addEventListener('input', () => {
          if (HEX.test(input.value)) updateColor(input.dataset.hex, input.value);
        });
        input.addEventListener('blur', () => {
          input.value = String(appearanceDraft[input.dataset.hex] || '').toUpperCase();
        });
      }
      content.querySelector('[data-appearance-language]')?.addEventListener('change', (event) => {
        appearanceDraft.language = event.target.value;
      });
      const blur = content.querySelector('[data-blur]');
      blur?.addEventListener('input', () => {
        appearanceDraft.blur = Number(blur.value);
        const valueEl = content.querySelector('[data-blur-value]');
        if (valueEl) valueEl.textContent = `${appearanceDraft.blur}px`;
        updatePreview();
      });
      content.querySelector('[data-save-appearance]')?.addEventListener('click', saveAppearance);
      return;
    }
    if (activeTab === 'server') {
      content.querySelector('[data-server-form]')?.addEventListener('submit', saveServer);
      return;
    }
    content.querySelector('[data-tunnel-form]')?.addEventListener('submit', saveTunnel);
  }

  function updateColor(key, value) {
    if (!appearanceDraft || !HEX.test(value)) return;
    appearanceDraft[key] = value;
    const color = content.querySelector(`[data-color="${key}"]`);
    const hex = content.querySelector(`[data-hex="${key}"]`);
    if (color) color.value = value;
    if (hex) hex.value = value.toUpperCase();
    for (const swatch of content.querySelectorAll('[data-theme]')) {
      const theme = THEMES[Number(swatch.dataset.theme)];
      swatch.classList.toggle('active', theme && theme.accent.toLowerCase() === value.toLowerCase());
    }
    applyAppearance(appearanceDraft);
    updatePreview();
  }

  function applyTheme(index) {
    const theme = THEMES[index];
    if (!theme || !appearanceDraft) return;
    appearanceDraft.accent = theme.accent;
    appearanceDraft.panel = theme.panel;
    appearanceDraft.background = theme.background;
    for (const key of ['accent', 'panel', 'background']) {
      const color = content.querySelector(`[data-color="${key}"]`);
      const hex = content.querySelector(`[data-hex="${key}"]`);
      if (color) color.value = appearanceDraft[key];
      if (hex) hex.value = appearanceDraft[key].toUpperCase();
    }
    for (const swatch of content.querySelectorAll('[data-theme]')) {
      swatch.classList.toggle('active', Number(swatch.dataset.theme) === index);
    }
    applyAppearance(appearanceDraft);
    updatePreview();
  }

  function updatePreview() {
    const panel = content.querySelector('[data-preview-panel]');
    if (!panel) return;
    panel.style.setProperty('--preview-panel', appearanceDraft.panel);
    panel.style.setProperty('--preview-blur', `${appearanceDraft.blur}px`);
  }

  function resetAppearance() {
    appearanceDraft = cloneAppearance(defaultAppearance());
    applyAppearance(appearanceDraft);
    renderContent();
  }

  async function saveAppearance(event) {
    const button = event.currentTarget;
    setBusy(button, true, t('common.saving'));
    try {
      const result = await api.put('/settings', { appearance: { ...appearanceDraft, blur: Number(appearanceDraft.blur) } });
      toast(t('settings.appearanceSaved'), 'success');
      ctx.applySettings(result.settings);
    } catch (error) {
      setBusy(button, false);
      toast(localizeError(error), 'error');
    }
  }

  async function saveUsername(event) {
    event.preventDefault();
    const form = event.currentTarget;
    clearFieldErrors(form);
    const values = formValues(form);
    if (!values.username || !values.currentPassword) {
      setFieldErrors(form, { ...(values.username ? {} : { username: t('common.requiredField') }), ...(values.currentPassword ? {} : { currentPassword: t('common.requiredField') }) });
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, t('common.saving'));
    try {
      const result = await api.post('/auth/username', { username: values.username, currentPassword: values.currentPassword });
      settings.user = { ...(settings.user || {}), username: result.username };
      ctx.updateUsername(result.username);
      toast(t('settings.usernameSaved'), 'success');
      renderContent();
    } catch (error) {
      setBusy(button, false);
      if (error.fields) setFieldErrors(form, localizeFieldErrors(error.fields));
      toast(error.status === 403 ? t('settings.currentPasswordWrong') : localizeError(error), 'error');
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    clearFieldErrors(form);
    const values = formValues(form);
    const fields = {};
    if (!values.currentPassword) fields.currentPassword = t('common.requiredField');
    if (!values.newPassword || values.newPassword.length < 8) fields.newPassword = t('auth.passwordMin');
    if (values.newPassword !== values.confirmPassword) fields.confirmPassword = t('auth.passwordMismatch');
    if (Object.keys(fields).length) {
      setFieldErrors(form, fields);
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, t('common.saving'));
    try {
      await api.post('/auth/password', { currentPassword: values.currentPassword, newPassword: values.newPassword });
      form.reset();
      setBusy(button, false);
      toast(t('settings.passwordChanged'), 'success');
    } catch (error) {
      setBusy(button, false);
      if (error.fields) setFieldErrors(form, localizeFieldErrors(error.fields));
      toast(error.status === 403 ? t('settings.currentPasswordWrong') : localizeError(error), 'error');
    }
  }

  async function saveServer(event) {
    event.preventDefault();
    const form = event.currentTarget;
    clearFieldErrors(form);
    const values = formValues(form);
    const port = Number(values.port);
    const fields = {};
    if (!Number.isInteger(port) || port < 1024 || port > 65535) fields.port = t('settings.portInvalid');
    if (Object.keys(fields).length) {
      setFieldErrors(form, fields);
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, t('common.saving'));
    try {
      const result = await api.put('/settings', {
        server: {
          host: values.host,
          port,
          accessMode: values.accessMode,
          tunnelAutoStart: form.querySelector('[name="tunnelAutoStart"]').checked
        }
      });
      toast(result.restartRequired ? t('settings.savedRestart') : t('common.saved'), result.restartRequired ? 'warn' : 'success', result.restartRequired ? 6000 : 3800);
      ctx.applySettings(result.settings);
    } catch (error) {
      setBusy(button, false);
      if (error.fields) setFieldErrors(form, localizeFieldErrors(error.fields));
      toast(localizeError(error), 'error');
    }
  }

  async function saveTunnel(event) {
    event.preventDefault();
    const form = event.currentTarget;
    clearFieldErrors(form);
    const values = formValues(form);
    const clearToken = Boolean(form.querySelector('[name="clearToken"]')?.checked);
    if (clearToken && settings.tunnel?.hasToken) {
      const confirmed = await confirmDialog({
        title: t('settings.clearToken'),
        message: t('settings.confirmClearToken'),
        confirmLabel: t('settings.clearToken'),
        danger: true
      });
      if (!confirmed || disposed) {
        form.querySelector('[name="clearToken"]').checked = false;
        return;
      }
    }
    const payload = { tunnel: {
      hostname: values.hostname || '',
      tunnelName: values.tunnelName || '',
      useConfig: Boolean(form.querySelector('[name="useConfig"]')?.checked)
    } };
    if (clearToken) payload.tunnel.clearToken = true;
    else if (typeof values.token === 'string' && values.token.trim()) payload.tunnel.token = values.token.trim();
    const button = form.querySelector('button[type="submit"]');
    setBusy(button, true, t('common.saving'));
    try {
      const result = await api.put('/settings', payload);
      toast(result.tunnelRestartRequired ? t('settings.savedTunnel') : t('common.saved'), result.tunnelRestartRequired ? 'warn' : 'success', result.tunnelRestartRequired ? 6000 : 3800);
      ctx.applySettings(result.settings);
    } catch (error) {
      setBusy(button, false);
      if (error.fields) setFieldErrors(form, localizeFieldErrors(error.fields));
      toast(localizeError(error), 'error');
    }
  }

  async function logout() {
    const confirmed = await confirmDialog({
      title: t('settings.logout'),
      message: t('auth.signOut'),
      confirmLabel: t('settings.logout'),
      danger: true
    });
    if (!confirmed || disposed) return;
    try {
      await api.post('/auth/logout');
    } catch {}
    location.reload();
  }

  async function load() {
    try {
      const next = await api.get('/settings');
      if (disposed) return;
      settings = next;
      savedAppearance = cloneAppearance(settings.appearance);
      if (activeTab === 'appearance') appearanceDraft = cloneAppearance(settings.appearance);
      loaded = true;
      failed = null;
      renderTabs();
      renderContent();
    } catch (error) {
      if (disposed) return;
      failed = error;
      loaded = false;
      renderContent();
    }
  }

  renderTabs();
  load();

  return () => {
    disposed = true;
    if (activeTab === 'appearance') {
      applyAppearance(state.settings?.appearance || savedAppearance || defaultAppearance());
    }
  };
}
