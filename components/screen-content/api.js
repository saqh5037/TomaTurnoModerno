/**
 * Browser client for /api/admin/screen-content. Reads the session token from
 * localStorage ('token'), like the rest of the admin pages.
 */
const BASE = "/api/admin/screen-content";

export class ScreenContentApiError extends Error {
  constructor({ status, code, error }) {
    super(error || code || `HTTP ${status}`);
    this.status = status;
    this.code = code;
    this.error = error;
  }
}

const getToken = () => (typeof window === "undefined" ? null : window.localStorage.getItem("token"));

async function readBody(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** JSON request. Resolves with `data`, rejects with ScreenContentApiError. */
export async function apiRequest(path, { method = "GET", body } = {}) {
  const headers = { Authorization: `Bearer ${getToken()}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store"
    });
  } catch {
    throw new ScreenContentApiError({ status: 0, code: "NETWORK" });
  }
  const payload = await readBody(response);
  if (!response.ok || !payload?.success) {
    throw new ScreenContentApiError({ status: response.status, code: payload?.code, error: payload?.error });
  }
  return payload.data;
}

export const listContent = () => apiRequest("");
export const patchItem = (id, patch) => apiRequest(`/${id}`, { method: "PATCH", body: patch });
export const deleteItem = (id) => apiRequest(`/${id}`, { method: "DELETE" });
export const saveOrder = (ids) => apiRequest("/order", { method: "PUT", body: { ids } });
export const saveConfig = (config) => apiRequest("/config", { method: "PUT", body: config });

/**
 * Upload (or replace, with `replaceId`) a file with XMLHttpRequest for real progress.
 * Returns `{ promise, abort }`; the promise resolves with `{ item, warnings }` and
 * rejects with ScreenContentApiError (code 'ABORTED' when cancelled).
 */
export function uploadFile({ file, mimeType, title, replaceId, onProgress }) {
  const xhr = new XMLHttpRequest();
  const url = replaceId ? `${BASE}/${replaceId}/replace` : `${BASE}/upload`;

  const promise = new Promise((resolve, reject) => {
    xhr.open("POST", url);
    xhr.setRequestHeader("Authorization", `Bearer ${getToken()}`);
    xhr.setRequestHeader("Content-Type", mimeType);
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    if (title) xhr.setRequestHeader("X-Title", encodeURIComponent(title));

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      let payload = null;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && payload?.success) {
        resolve(payload.data);
      } else {
        reject(new ScreenContentApiError({ status: xhr.status, code: payload?.code, error: payload?.error }));
      }
    };
    xhr.onerror = () => reject(new ScreenContentApiError({ status: 0, code: "NETWORK" }));
    xhr.onabort = () => reject(new ScreenContentApiError({ status: 0, code: "ABORTED" }));
    xhr.send(file);
  });

  return { promise, abort: () => xhr.abort() };
}
