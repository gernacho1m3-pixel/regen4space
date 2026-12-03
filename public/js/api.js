export class ApiError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status || 0;
    this.fields = options.fields || null;
    this.jobId = options.jobId || null;
  }
}

function isAuthRequest(path) {
  return path === '/auth/login' || path === '/auth/setup';
}

async function parseResponse(response, requestPath = '') {
  const text = await response.text();
  let payload = null;
  if (text) {
    try { payload = JSON.parse(text); } catch { payload = null; }
  }
  if (!response.ok) {
    const error = payload?.error || {};
    const apiError = new ApiError(error.message || response.statusText || 'Request failed.', {
      status: response.status,
      fields: error.fields || null,
      jobId: error.jobId || null
    });
    if (response.status === 401 && !isAuthRequest(requestPath)) {
      window.dispatchEvent(new CustomEvent('regen4:unauthorized'));
    }
    throw apiError;
  }
  return payload;
}

async function request(path, options = {}) {
  const headers = {
    'X-Regen4': '1',
    Accept: 'application/json',
    ...(options.headers || {})
  };
  let body = options.body;
  if (body !== undefined && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method || 'GET',
      headers,
      body,
      credentials: 'same-origin',
      cache: 'no-store'
    });
  } catch (error) {
    throw new ApiError('Network request failed.', { status: 0 });
  }
  return parseResponse(response, path);
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body }),
  put: (path, body) => request(path, { method: 'PUT', body }),
  patch: (path, body) => request(path, { method: 'PATCH', body }),
  del: (path) => request(path, { method: 'DELETE' }),
  upload(path, files, onProgress) {
    return new Promise((resolve, reject) => {
      const form = new FormData();
      for (const file of files) form.append('files', file, file.name);
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api${path}`);
      xhr.setRequestHeader('X-Regen4', '1');
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.withCredentials = true;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && typeof onProgress === 'function') {
          onProgress(Math.round((event.loaded / event.total) * 100), event.loaded, event.total);
        }
      };
      xhr.onerror = () => reject(new ApiError('Network request failed.', { status: 0 }));
      xhr.onload = () => {
        let payload = null;
        try { payload = JSON.parse(xhr.responseText || 'null'); } catch {}
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(payload);
          return;
        }
        const error = payload?.error || {};
        if (xhr.status === 401 && !isAuthRequest(path)) window.dispatchEvent(new CustomEvent('regen4:unauthorized'));
        reject(new ApiError(error.message || 'Upload failed.', {
          status: xhr.status,
          fields: error.fields || null
        }));
      };
      xhr.send(form);
    });
  }
};

export function downloadPath(path) {
  return `/api/files/download?path=${encodeURIComponent(path)}`;
}

export function terminalSocketUrl(sessionId) {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${location.host}/ws/terminal?session=${encodeURIComponent(sessionId)}`;
}

export function isAbortError(error) {
  return error?.name === 'AbortError';
}

