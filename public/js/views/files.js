import { api, downloadPath } from '../api.js';
import { t, localizeError, formatBytes, formatDateTime } from '../i18n.js';
import {
  icon,
  escapeHtml,
  escapeAttr,
  loadingBlock,
  errorState,
  emptyState,
  toast,
  openModal,
  confirmDialog,
  setBusy,
  setFieldErrors,
  clearFieldErrors
} from '../ui.js';

function joinPath(base, name) {
  const separator = base.includes('\\') ? '\\' : '/';
  return base.endsWith('/') || base.endsWith('\\') ? `${base}${name}` : `${base}${separator}${name}`;
}

function rootLabel(root) {
  if (!root) return '';
  const key = root.key ? `files.root.${root.key}` : '';
  const translated = key ? t(key) : '';
  return translated && translated !== key ? translated : root.label;
}

function crumbsFor(data) {
  if (!data || !data.path) return [];
  const root = data.root || (data.roots || []).find((entry) => data.path === entry.path || data.path.startsWith(`${entry.path}/`) || data.path.startsWith(`${entry.path}\\`));
  if (!root) return [{ label: data.path, path: data.path }];
  const crumbs = [{ label: rootLabel(root), path: root.path }];
  const relative = data.path.slice(root.path.length).split(/[\\/]+/).filter(Boolean);
  let accumulated = root.path;
  for (const segment of relative) {
    accumulated = joinPath(accumulated, segment);
    crumbs.push({ label: segment, path: accumulated });
  }
  return crumbs;
}

function fileIcon(type) {
  if (type === 'directory') return 'folder';
  if (type === 'link') return 'link';
  return 'file';
}

export function mount(root) {
  let disposed = false;
  let data = null;
  let loading = false;
  let failed = null;
  let clipboard = null;
  let uploadState = null;

  root.innerHTML = `<div class="page-head">
      <div>
        <h2 class="page-title">${escapeHtml(t('files.title'))}</h2>
        <p class="page-sub">${escapeHtml(t('files.subtitle'))}</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-outline" data-action="upload">${icon('upload', 16)}${escapeHtml(t('files.upload'))}</button>
        <button type="button" class="btn btn-primary" data-action="new">${icon('plus', 16)}${escapeHtml(t('files.new'))}</button>
      </div>
    </div>
    <input type="file" multiple hidden data-file-input>
    <div class="fm-toolbar">
      <button type="button" class="icon-btn" data-action="up" title="${escapeAttr(t('files.parentFolder'))}" aria-label="${escapeAttr(t('files.parentFolder'))}">${icon('arrowUp', 17)}</button>
      <div class="fm-path" data-crumbs></div>
      <button type="button" class="icon-btn" data-action="refresh" title="${escapeAttr(t('common.refresh'))}" aria-label="${escapeAttr(t('common.refresh'))}">${icon('refresh', 17)}</button>
    </div>
    <div class="fm-roots" data-roots></div>
    <div data-upload></div>
    <div data-clipboard></div>
    <div data-list class="panel fm-list">${loadingBlock(t('common.loading'))}</div>`;

  const crumbsEl = root.querySelector('[data-crumbs]');
  const rootsEl = root.querySelector('[data-roots]');
  const listEl = root.querySelector('[data-list]');
  const clipboardEl = root.querySelector('[data-clipboard]');
  const uploadEl = root.querySelector('[data-upload]');
  const fileInput = root.querySelector('[data-file-input]');

  root.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]');
    if (action) {
      const name = action.dataset.action;
      if (name === 'upload') fileInput.click();
      else if (name === 'new') openNewModal();
      else if (name === 'up') {
        if (data?.parent) load(data.parent);
      } else if (name === 'refresh') load(data?.path);
      else if (name === 'paste') pasteClipboard();
      else if (name === 'clipboard-clear') {
        clipboard = null;
        renderClipboard();
      } else if (name === 'retry') load(data?.path);
      return;
    }
    const rootButton = event.target.closest('[data-root-path]');
    if (rootButton) {
      load(rootButton.dataset.rootPath);
      return;
    }
    const crumb = event.target.closest('[data-crumb-path]');
    if (crumb) {
      load(crumb.dataset.crumbPath);
      return;
    }
    const openButton = event.target.closest('[data-open-path]');
    if (openButton) {
      const item = (data?.items || []).find((entry) => entry.path === openButton.dataset.openPath);
      if (item?.type === 'directory') load(item.path);
      else if (item) openFileInfo(item);
      return;
    }
    const fileAction = event.target.closest('[data-file-action]');
    if (fileAction) {
      const item = (data?.items || []).find((entry) => entry.path === fileAction.dataset.filePath);
      if (!item) return;
      const name = fileAction.dataset.fileAction;
      if (name === 'copy' || name === 'cut') setClipboard(item, name);
      else if (name === 'rename') openRenameModal(item);
      else if (name === 'delete') deleteItem(item);
      else if (name === 'download') downloadItem(item);
      return;
    }
    if (event.target.closest('[data-retry]')) load(data?.path);
  });

  fileInput.addEventListener('change', () => {
    const files = [...fileInput.files];
    fileInput.value = '';
    if (!files.length) return;
    uploadFiles(files);
  });

  function renderCrumbs() {
    if (!data) {
      crumbsEl.innerHTML = '';
      return;
    }
    const crumbs = crumbsFor(data);
    crumbsEl.title = data.path;
    crumbsEl.innerHTML = crumbs.map((crumb, index) => {
      const current = index === crumbs.length - 1;
      return `<button type="button" class="crumb${current ? ' current' : ''}" data-crumb-path="${escapeAttr(crumb.path)}">${index === 0 ? icon('home', 12) : ''}${escapeHtml(crumb.label)}</button>${current ? '' : '<span class="crumb-sep">/</span>'}`;
    }).join('');
    crumbsEl.scrollLeft = crumbsEl.scrollWidth;
  }

  function renderRoots() {
    if (!data) {
      rootsEl.innerHTML = '';
      return;
    }
    rootsEl.innerHTML = (data.roots || []).map((entry) => {
      const active = data.root?.key === entry.key || data.path === entry.path;
      return `<button type="button" class="root-chip${active ? ' active' : ''}" data-root-path="${escapeAttr(entry.path)}">${icon('folder', 13)}${escapeHtml(rootLabel(entry))}</button>`;
    }).join('');
  }

  function renderClipboard() {
    if (!clipboard) {
      clipboardEl.innerHTML = '';
      return;
    }
    clipboardEl.innerHTML = `<div class="fm-clipboard">
      ${icon('clipboard', 15)}
      <div>${escapeHtml(t(clipboard.mode === 'cut' ? 'files.clipboardCut' : 'files.clipboardCopy', { name: clipboard.name }))}<div class="faint">${escapeHtml(t('files.clipboardReady'))}</div></div>
      <button type="button" class="btn btn-sm btn-primary" data-action="paste">${icon('clipboard', 14)}${escapeHtml(t('common.paste'))}</button>
      <button type="button" class="btn btn-sm btn-ghost" data-action="clipboard-clear">${icon('x', 14)}</button>
    </div>`;
  }

  function renderUpload() {
    if (!uploadState) {
      uploadEl.innerHTML = '';
      return;
    }
    uploadEl.innerHTML = `<div class="upload-progress">
      <div class="upload-progress-top"><span>${escapeHtml(t('files.uploadProgress', { count: uploadState.count, percent: uploadState.percent }))}</span><span class="mono">${uploadState.percent}%</span></div>
      <div class="progress"><span style="width:${uploadState.percent}%"></span></div>
    </div>`;
  }

  function renderList() {
    if (loading && !data) {
      listEl.innerHTML = loadingBlock(t('files.loadingFolder'));
      return;
    }
    if (failed) {
      listEl.innerHTML = errorState(localizeError(failed));
      return;
    }
    if (!data) {
      listEl.innerHTML = loadingBlock(t('files.loadingFolder'));
      return;
    }
    if (!data.items.length) {
      listEl.innerHTML = emptyState({
        iconName: 'folder',
        title: t('files.emptyFolder'),
        message: t('files.emptyHint'),
        actionHtml: `<div class="form-actions" style="justify-content:center"><button type="button" class="btn btn-sm btn-outline" data-action="upload">${icon('upload', 14)}${escapeHtml(t('files.upload'))}</button><button type="button" class="btn btn-sm btn-primary" data-action="new">${icon('plus', 14)}${escapeHtml(t('files.newFolder'))}</button></div>`
      });
      return;
    }
    const rows = data.items.map((item) => {
      const isDir = item.type === 'directory';
      const size = isDir ? '—' : formatBytes(item.size);
      const modified = item.mtime ? formatDateTime(item.mtime) : '—';
      const errored = Boolean(item.error);
      const sub = errored
        ? `${icon('alertCircle', 12)} ${escapeHtml(item.error)}`
        : `${escapeHtml(size)} <span class="sep">·</span> ${escapeHtml(modified)}`;
      return `<div class="fm-row${item.hidden ? ' is-hidden' : ''}${errored ? ' has-error' : ''}">
        <div class="fm-name">
          <span class="fm-icon ${isDir ? 'dir' : ''}">${icon(errored ? 'alertTriangle' : fileIcon(item.type), 15)}</span>
          <div class="fm-name-main">
            <button type="button" class="fm-name-btn" data-open-path="${escapeAttr(item.path)}" title="${escapeAttr(item.name)}">${escapeHtml(item.name)}</button>
            <div class="fm-sub${errored ? ' fm-sub-error' : ''}">${sub}</div>
          </div>
        </div>
        <div class="fm-size">${escapeHtml(size)}</div>
        <div class="fm-mtime">${escapeHtml(modified)}</div>
        <div class="fm-actions">
          <button type="button" class="icon-btn" data-file-action="copy" data-file-path="${escapeAttr(item.path)}" title="${escapeAttr(t('files.copyItem'))}" aria-label="${escapeAttr(t('files.copyItem'))}">${icon('copy', 15)}</button>
          <button type="button" class="icon-btn" data-file-action="cut" data-file-path="${escapeAttr(item.path)}" title="${escapeAttr(t('files.cutItem'))}" aria-label="${escapeAttr(t('files.cutItem'))}">${icon('scissors', 15)}</button>
          <button type="button" class="icon-btn" data-file-action="rename" data-file-path="${escapeAttr(item.path)}" title="${escapeAttr(t('files.renameItem'))}" aria-label="${escapeAttr(t('files.renameItem'))}">${icon('edit', 15)}</button>
          ${item.type === 'file' || item.type === 'link' ? `<button type="button" class="icon-btn" data-file-action="download" data-file-path="${escapeAttr(item.path)}" title="${escapeAttr(t('files.downloadItem'))}" aria-label="${escapeAttr(t('files.downloadItem'))}">${icon('download', 15)}</button>` : ''}
          <button type="button" class="icon-btn danger" data-file-action="delete" data-file-path="${escapeAttr(item.path)}" title="${escapeAttr(t('files.deleteItem'))}" aria-label="${escapeAttr(t('files.deleteItem'))}">${icon('trash', 15)}</button>
        </div>
      </div>`;
    }).join('');
    listEl.innerHTML = `<div class="fm-head"><span>${escapeHtml(t('common.name'))}</span><span>${escapeHtml(t('common.size'))}</span><span>${escapeHtml(t('common.modified'))}</span><span class="right">${escapeHtml(t('common.actions'))}</span></div>${rows}`;
  }

  function renderAll() {
    renderCrumbs();
    renderRoots();
    renderList();
  }

  async function load(target) {
    if (disposed) return;
    loading = true;
    failed = null;
    if (!data) renderList();
    try {
      const query = target ? `?path=${encodeURIComponent(target)}` : '';
      const next = await api.get(`/files${query}`);
      if (disposed) return;
      data = next;
      loading = false;
      renderAll();
    } catch (error) {
      if (disposed) return;
      loading = false;
      failed = error;
      renderList();
    }
  }

  function setClipboard(item, mode) {
    clipboard = { path: item.path, name: item.name, mode };
    renderClipboard();
    toast(t(mode === 'cut' ? 'files.clipboardCut' : 'files.clipboardCopy', { name: item.name }), 'info', 2400);
  }

  async function pasteClipboard() {
    if (!clipboard || !data) return;
    try {
      await api.post('/files/paste', { source: clipboard.path, destination: data.path, mode: clipboard.mode });
      if (clipboard.mode === 'cut') {
        clipboard = null;
        renderClipboard();
      }
      toast(t('files.pasteDone'), 'success');
      load(data.path);
    } catch (error) {
      toast(localizeError(error), 'error');
    }
  }

  function downloadItem(item) {
    if (item.type !== 'file' && item.type !== 'link') return;
    const anchor = document.createElement('a');
    anchor.href = downloadPath(item.path);
    anchor.download = item.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  function openFileInfo(item) {
    const body = document.createElement('div');
    body.innerHTML = `<div class="info-grid">
      <div class="kv"><dt>${escapeHtml(t('common.name'))}</dt><dd>${escapeHtml(item.name)}</dd></div>
      <div class="kv"><dt>${escapeHtml(t('common.path'))}</dt><dd class="mono">${escapeHtml(item.path)}</dd></div>
      <div class="kv"><dt>${escapeHtml(t('common.size'))}</dt><dd>${escapeHtml(item.type === 'directory' ? '—' : formatBytes(item.size))}</dd></div>
      <div class="kv"><dt>${escapeHtml(t('common.modified'))}</dt><dd>${escapeHtml(item.mtime ? formatDateTime(item.mtime) : '—')}</dd></div>
    </div>`;
    const modal = openModal({
      title: item.name,
      description: t(item.type === 'directory' ? 'files.folder' : item.type === 'link' ? 'files.link' : 'files.file'),
      width: 560,
      body,
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${escapeHtml(t('common.close'))}</button>
        ${item.type === 'file' || item.type === 'link' ? `<a class="btn btn-primary" href="${escapeAttr(downloadPath(item.path))}" download="${escapeAttr(item.name)}">${icon('download', 15)}${escapeHtml(t('common.download'))}</a>` : ''}`
    });
    return modal;
  }

  function openNewModal() {
    if (!data) return;
    const modal = openModal({
      title: t('files.new'),
      width: 520,
      body: `<form>
        <div class="field" data-field="type">
          <label for="new-type">${escapeHtml(t('common.category'))}</label>
          <select class="select" id="new-type" name="type">
            <option value="folder">${escapeHtml(t('files.newFolder'))}</option>
            <option value="file">${escapeHtml(t('files.newFile'))}</option>
          </select>
        </div>
        <div class="field" data-field="name">
          <label for="new-name">${escapeHtml(t('common.name'))}</label>
          <input class="input" id="new-name" name="name" autocomplete="off" required>
        </div>
        <div class="field hidden" data-field="content">
          <label for="new-content">${escapeHtml(t('files.fileContent'))}</label>
          <textarea class="textarea" id="new-content" name="content"></textarea>
        </div>
      </form>`,
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${escapeHtml(t('common.cancel'))}</button>
        <button type="button" class="btn btn-primary" data-create>${escapeHtml(t('files.create'))}</button>`
    });
    const form = modal.body.querySelector('form');
    const typeSelect = form.querySelector('[name="type"]');
    const contentField = form.querySelector('[data-field="content"]');
    typeSelect.addEventListener('change', () => {
      contentField.classList.toggle('hidden', typeSelect.value !== 'file');
    });
    modal.body.querySelector('[name="name"]').focus();
    const createButton = modal.footer.querySelector('[data-create]');
    createButton.addEventListener('click', async () => {
      clearFieldErrors(form);
      const values = new FormData(form);
      const name = String(values.get('name') || '').trim();
      const type = String(values.get('type') || 'folder');
      if (!name) {
        setFieldErrors(form, { name: t('common.requiredField') });
        return;
      }
      setBusy(createButton, true, t('files.creating'));
      try {
        await api.post(type === 'folder' ? '/files/mkdir' : '/files/touch', {
          path: data.path,
          name,
          content: String(values.get('content') || '')
        });
        modal.close();
        toast(t('files.createDone'), 'success');
        load(data.path);
      } catch (error) {
        setBusy(createButton, false);
        if (error.fields) setFieldErrors(form, error.fields);
        toast(localizeError(error), 'error');
      }
    });
  }

  function openRenameModal(item) {
    const modal = openModal({
      title: t('files.renameTitle'),
      width: 480,
      body: `<form>
        <div class="field" data-field="name">
          <label for="rename-name">${escapeHtml(t('common.name'))}</label>
          <input class="input" id="rename-name" name="name" autocomplete="off" value="${escapeAttr(item.name)}" required>
        </div>
      </form>`,
      footer: `<button type="button" class="btn btn-ghost" data-modal-close>${escapeHtml(t('common.cancel'))}</button>
        <button type="button" class="btn btn-primary" data-rename>${escapeHtml(t('common.rename'))}</button>`
    });
    const form = modal.body.querySelector('form');
    const input = form.querySelector('[name="name"]');
    input.focus();
    input.select();
    const button = modal.footer.querySelector('[data-rename]');
    button.addEventListener('click', async () => {
      clearFieldErrors(form);
      const name = input.value.trim();
      if (!name) {
        setFieldErrors(form, { name: t('common.requiredField') });
        return;
      }
      setBusy(button, true, t('common.saving'));
      try {
        await api.post('/files/rename', { path: item.path, name });
        modal.close();
        toast(t('files.renameDone'), 'success');
        load(data.path);
      } catch (error) {
        setBusy(button, false);
        if (error.fields) setFieldErrors(form, error.fields);
        toast(localizeError(error), 'error');
      }
    });
  }

  async function deleteItem(item) {
    const isFolder = item.type === 'directory';
    const confirmed = await confirmDialog({
      title: t('files.deleteTitle'),
      message: `${t('files.deleteConfirm', { name: item.name })} ${t(isFolder ? 'files.deleteFolderBody' : 'files.deleteBody')}`,
      confirmLabel: t('files.deleteButton'),
      danger: true
    });
    if (!confirmed) return;
    try {
      await api.post('/files/delete', { path: item.path, confirm: true });
      toast(t('files.deleteDone', { name: item.name }), 'success');
      load(data?.path);
    } catch (error) {
      toast(localizeError(error), 'error');
    }
  }

  async function uploadFiles(files) {
    const target = data?.path;
    if (!target) {
      toast(t('files.loadFailed'), 'error');
      return;
    }
    uploadState = { count: files.length, percent: 0 };
    renderUpload();
    try {
      const result = await api.upload(`/files/upload?path=${encodeURIComponent(target)}`, files, (percent) => {
        uploadState = { count: files.length, percent };
        renderUpload();
      });
      uploadState = null;
      renderUpload();
      const failed = Array.isArray(result?.errors) ? result.errors.length : 0;
      const uploaded = Array.isArray(result?.uploaded) ? result.uploaded.length : files.length;
      if (failed) toast(t('files.uploadPartial', { count: uploaded, failed }), 'warn', 5200);
      else toast(t('files.uploaded', { count: uploaded }), 'success');
      load(target);
    } catch (error) {
      uploadState = null;
      renderUpload();
      toast(error.fields ? t('files.uploadFailed') : localizeError(error), 'error');
    }
  }

  load();

  return () => {
    disposed = true;
  };
}
