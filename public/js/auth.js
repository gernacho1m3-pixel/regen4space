import { api } from './api.js';
import { t, localizeError, localizeFieldErrors } from './i18n.js';
import { icon, escapeHtml, escapeAttr, setBusy, setFieldErrors, clearFieldErrors } from './ui.js';

function field({ id, name, label, type = 'text', autocomplete, placeholder = '', hint = '' }) {
  const password = type === 'password';
  return `<div class="field" data-field="${escapeAttr(name)}">
    <label for="${id}">${escapeHtml(label)}</label>
    ${password
      ? `<div class="password-wrap">
          <input class="input" id="${id}" name="${name}" type="password" autocomplete="${escapeAttr(autocomplete || 'current-password')}" placeholder="${escapeAttr(placeholder)}" required>
          <button type="button" class="password-toggle" data-password-toggle aria-label="${escapeAttr(t('auth.password'))}">${icon('eye', 16)}</button>
        </div>`
      : `<input class="input" id="${id}" name="${name}" type="${type}" autocomplete="${escapeAttr(autocomplete || 'off')}" placeholder="${escapeAttr(placeholder)}" autocapitalize="none" spellcheck="false" required>`}
    ${hint ? `<p class="hint">${escapeHtml(hint)}</p>` : ''}
  </div>`;
}

function brandPanel() {
  return `<div class="auth-brand">
    <div class="auth-lockup">
      <span class="brand-tile brand-tile-lg"><img src="/logo.png" alt="" width="62" height="62"></span>
      <span class="brand-text">
        <span class="brand-name">REGEN4</span>
        <span class="brand-sub">SPACE</span>
      </span>
    </div>
    <div>
      <h2 class="auth-headline">${escapeHtml(t('auth.brandHeadline'))}</h2>
      <p class="auth-lede">${escapeHtml(t('auth.brandLede'))}</p>
      <div class="auth-features">
        <div class="auth-feature">
          <span class="auth-feature-icon">${icon('network', 17)}</span>
          <div><strong>${escapeHtml(t('auth.featureLocalTitle'))}</strong><span>${escapeHtml(t('auth.featureLocalBody'))}</span></div>
        </div>
        <div class="auth-feature">
          <span class="auth-feature-icon">${icon('sliders', 17)}</span>
          <div><strong>${escapeHtml(t('auth.featureControlTitle'))}</strong><span>${escapeHtml(t('auth.featureControlBody'))}</span></div>
        </div>
        <div class="auth-feature">
          <span class="auth-feature-icon">${icon('shield', 17)}</span>
          <div><strong>${escapeHtml(t('auth.featureSecureTitle'))}</strong><span>${escapeHtml(t('auth.featureSecureBody'))}</span></div>
        </div>
      </div>
    </div>
    <div class="auth-brand-foot"><span>${escapeHtml(t('auth.brandFootTermux'))}</span><span>${escapeHtml(t('auth.brandFootLocal'))}</span></div>
  </div>`;
}

export function mount(root, options) {
  const setup = Boolean(options.setupRequired);
  root.innerHTML = `${brandPanel()}
    <div class="auth-panel">
      <div class="auth-card">
        <div class="auth-mini-brand">
          <span class="brand-tile"><img src="/logo.png" alt="" width="38" height="38"></span>
          <span class="brand-text"><span class="brand-name">REGEN4</span><span class="brand-sub">SPACE</span></span>
        </div>
        <h1>${escapeHtml(setup ? t('auth.setupTitle') : t('auth.welcomeBack'))}</h1>
        <p class="auth-sub">${escapeHtml(setup ? t('auth.setupSubtitle') : t('auth.loginSubtitle'))}</p>
        <div class="callout error hidden" data-form-error>${icon('alertCircle', 17)}<div data-form-error-text></div></div>
        <form novalidate>
          ${field({
            id: 'auth-username',
            name: 'username',
            label: t('auth.username'),
            autocomplete: 'username',
            placeholder: t('auth.usernamePlaceholder')
          })}
          ${field({
            id: 'auth-password',
            name: 'password',
            label: t('auth.password'),
            type: 'password',
            autocomplete: setup ? 'new-password' : 'current-password',
            placeholder: t('auth.passwordPlaceholder'),
            hint: setup ? t('auth.passwordHint') : ''
          })}
          ${setup ? field({
            id: 'auth-confirm',
            name: 'confirmPassword',
            label: t('auth.confirmPassword'),
            type: 'password',
            autocomplete: 'new-password',
            placeholder: t('auth.passwordPlaceholder')
          }) : ''}
          <button class="btn btn-primary" type="submit">${escapeHtml(setup ? t('auth.createAccount') : t('auth.signIn'))}</button>
        </form>
        <p class="auth-note">${icon('lock', 17)}<span>${escapeHtml(t('auth.setupNote'))}</span></p>
      </div>
    </div>`;

  const form = root.querySelector('form');
  const submit = form.querySelector('button[type="submit"]');
  const errorBox = root.querySelector('[data-form-error]');
  const errorText = root.querySelector('[data-form-error-text]');

  const showError = (message) => {
    errorText.textContent = message;
    errorBox.classList.remove('hidden');
  };
  const hideError = () => errorBox.classList.add('hidden');

  for (const toggle of root.querySelectorAll('[data-password-toggle]')) {
    toggle.addEventListener('click', () => {
      const input = toggle.closest('.password-wrap')?.querySelector('input');
      if (!input) return;
      const visible = input.type === 'text';
      input.type = visible ? 'password' : 'text';
      toggle.innerHTML = icon(visible ? 'eye' : 'eyeOff', 16);
      toggle.setAttribute('aria-pressed', visible ? 'false' : 'true');
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideError();
    clearFieldErrors(form);
    const values = new FormData(form);
    const username = String(values.get('username') || '').trim();
    const password = String(values.get('password') || '');
    const confirmPassword = String(values.get('confirmPassword') || '');
    const errors = {};
    if (!username) errors.username = t('common.requiredField');
    else if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}$/.test(username)) errors.username = t('auth.usernameRule');
    if (!password) errors.password = t('common.requiredField');
    else if (password.length < 8) errors.password = t('auth.passwordMin');
    if (setup && password !== confirmPassword) errors.confirmPassword = t('auth.passwordMismatch');
    if (Object.keys(errors).length) {
      setFieldErrors(form, errors);
      return;
    }
    setBusy(submit, true, t(setup ? 'auth.creatingAccount' : 'auth.signingIn'));
    try {
      const status = await api.post(setup ? '/auth/setup' : '/auth/login', { username, password });
      options.onAuthenticated(status);
    } catch (error) {
      setBusy(submit, false);
      showError(localizeError(error));
      if (error.fields) setFieldErrors(form, localizeFieldErrors(error.fields));
      const passwordInput = form.querySelector('#auth-password');
      if (passwordInput) passwordInput.focus();
    }
  });

  const firstInput = form.querySelector('input');
  if (firstInput) setTimeout(() => firstInput.focus(), 60);

  return () => {};
}
