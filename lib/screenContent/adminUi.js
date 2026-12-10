/**
 * Pure helpers for the screen-content admin page (pages/admin/screen-content.js).
 * No DOM, no fetch: everything here is unit-tested in node.
 * User-facing strings are Spanish and avoid technical jargon on purpose.
 */
import {
  SCREEN_CONTENT_LIMITS,
  SCREEN_CONTENT_MEDIA_TYPES,
  SCREEN_CONTENT_MEDIA_URL_PREFIX,
  maxBytesFor
} from "./contracts.js";

const MANAGER_ROLES = ["admin", "administrador", "supervisor"];

/** Same rule as lib/auth/bearerAuth.js isAdminOrSupervisor, on a role string. */
export function canManageScreenContent(role) {
  return typeof role === "string" && MANAGER_ROLES.includes(role.trim().toLowerCase());
}

const EXTENSION_TO_MIME = Object.freeze({
  mp4: "video/mp4",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp"
});

function extensionOf(name) {
  const match = typeof name === "string" ? /\.([^.]+)$/.exec(name.trim()) : null;
  return match ? match[1].toLowerCase() : "";
}

/** MIME type to send for a picked file: the browser type when allowed, else the extension. */
export function resolveMimeType(name, type) {
  const declared = typeof type === "string" ? type.toLowerCase() : "";
  if (Object.prototype.hasOwnProperty.call(SCREEN_CONTENT_MEDIA_TYPES, declared)) return declared;
  if (declared && declared !== "application/octet-stream") return null;
  return EXTENSION_TO_MIME[extensionOf(name)] ?? null;
}

/** Value for the `accept` attribute of the file input, optionally for one kind. */
export function acceptFor(kind) {
  const types = Object.entries(SCREEN_CONTENT_MEDIA_TYPES).filter(
    ([, info]) => !kind || info.kind === kind
  );
  const mimes = types.map(([mime]) => mime);
  const extensions = Object.entries(EXTENSION_TO_MIME)
    .filter(([, mime]) => mimes.includes(mime))
    .map(([ext]) => `.${ext}`);
  return [...extensions, ...mimes].join(",");
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** Milliseconds as m:ss (or h:mm:ss). Null or invalid input gives a dash. */
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const total = Math.round(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

const KIND_LABELS = { video: "Video", image: "Imagen" };
export const kindLabel = (kind) => KIND_LABELS[kind] ?? "Archivo";

/** Plain-language summary of what can be uploaded, built from the shared limits. */
export function uploadRulesText() {
  const limits = SCREEN_CONTENT_LIMITS;
  const minutes = Math.round(limits.videoMaxDurationMs / 60000);
  return (
    `Videos MP4 de hasta ${formatBytes(limits.videoMaxBytes)} y ${minutes} minutos. ` +
    `Imágenes JPG, PNG o WebP de hasta ${formatBytes(limits.imageMaxBytes)}.`
  );
}

/**
 * Check a picked file before sending it. `expectedKind` is set when replacing.
 * Returns `{ ok: true, mimeType, kind }` or `{ ok: false, error }`.
 */
export function precheckFile(file, { expectedKind } = {}) {
  if (!file || typeof file.name !== "string") {
    return { ok: false, error: "No se seleccionó ningún archivo." };
  }
  const mimeType = resolveMimeType(file.name, file.type);
  if (!mimeType) {
    return {
      ok: false,
      error: "Este tipo de archivo no se puede usar. Sube un video MP4 o una imagen JPG, PNG o WebP."
    };
  }
  const { kind } = SCREEN_CONTENT_MEDIA_TYPES[mimeType];
  if (expectedKind && kind !== expectedKind) {
    return {
      ok: false,
      error:
        expectedKind === "video"
          ? "Para reemplazar un video tienes que subir otro video."
          : "Para reemplazar una imagen tienes que subir otra imagen."
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: "El archivo está vacío." };
  }
  const max = maxBytesFor(kind);
  if (file.size > max) {
    return {
      ok: false,
      error: `El archivo pesa ${formatBytes(file.size)} y el máximo para ${kind === "video" ? "videos" : "imágenes"} es ${formatBytes(max)}.`
    };
  }
  return { ok: true, mimeType, kind };
}

/** Default title for an upload: file name without extension, within the title limit. */
export function titleFromFileName(name) {
  const base = typeof name === "string" ? name.trim() : "";
  const title = base.replace(/\.[^.]+$/, "").trim() || base;
  return title.slice(0, SCREEN_CONTENT_LIMITS.titleMaxLength);
}

/** Validate an edited title. Returns `{ ok, value }` or `{ ok: false, error }`. */
export function checkTitle(raw) {
  const value = typeof raw === "string" ? raw.trim() : "";
  const max = SCREEN_CONTENT_LIMITS.titleMaxLength;
  if (!value) return { ok: false, error: "El título no puede quedar vacío." };
  if (value.length > max) return { ok: false, error: `El título puede tener máximo ${max} caracteres.` };
  return { ok: true, value };
}

/**
 * Parse a whole-seconds input (string or number). With `allowEmpty`, an empty
 * value is `null` (meaning "use the general setting").
 */
export function parseSeconds(raw, min, max, { allowEmpty = false } = {}) {
  const text = raw === null || raw === undefined ? "" : String(raw).trim();
  if (text === "") {
    return allowEmpty
      ? { ok: true, value: null }
      : { ok: false, error: `Escribe un número de segundos entre ${min} y ${max}.` };
  }
  if (!/^\d+$/.test(text)) {
    return { ok: false, error: `Usa solo números enteros, entre ${min} y ${max}.` };
  }
  const value = Number(text);
  if (value < min || value > max) {
    return { ok: false, error: `Debe estar entre ${min} y ${max} segundos.` };
  }
  return { ok: true, value };
}

export function parseImageSeconds(raw) {
  const { imageSecondsMin, imageSecondsMax } = SCREEN_CONTENT_LIMITS;
  return parseSeconds(raw, imageSecondsMin, imageSecondsMax, { allowEmpty: true });
}

/**
 * Validate the config form. Returns `{ ok: true, value }` or
 * `{ ok: false, errors: { graceSeconds?, defaultImageSeconds? } }`.
 */
export function checkConfigDraft(draft) {
  const limits = SCREEN_CONTENT_LIMITS;
  const grace = parseSeconds(draft?.graceSeconds, limits.graceSecondsMin, limits.graceSecondsMax);
  const image = parseSeconds(draft?.defaultImageSeconds, limits.imageSecondsMin, limits.imageSecondsMax);
  const errors = {};
  if (!grace.ok) errors.graceSeconds = grace.error;
  if (!image.ok) errors.defaultImageSeconds = image.error;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { enabled: Boolean(draft.enabled), graceSeconds: grace.value, defaultImageSeconds: image.value }
  };
}

/** Form draft (strings for the number fields) from a saved config. */
export function configToDraft(config) {
  return {
    enabled: Boolean(config?.enabled),
    graceSeconds: String(config?.graceSeconds ?? ""),
    defaultImageSeconds: String(config?.defaultImageSeconds ?? "")
  };
}

export function isConfigDirty(draft, config) {
  if (!config) return false;
  const saved = configToDraft(config);
  return (
    Boolean(draft.enabled) !== saved.enabled ||
    String(draft.graceSeconds).trim() !== saved.graceSeconds ||
    String(draft.defaultImageSeconds).trim() !== saved.defaultImageSeconds
  );
}

/** New array with the element at `from` moved to `to`; the same array when the move is invalid. */
export function moveItem(list, from, to) {
  if (!Array.isArray(list)) return list;
  const inRange = (index) => Number.isInteger(index) && index >= 0 && index < list.length;
  if (!inRange(from) || !inRange(to) || from === to) return list;
  const next = list.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export const mediaUrl = (item) => SCREEN_CONTENT_MEDIA_URL_PREFIX + item.fileName;

/** Notes shown after an upload, from the server `warnings` list. */
export function uploadWarningMessages(warnings) {
  if (!Array.isArray(warnings)) return [];
  return warnings
    .map((warning) =>
      warning === "NOT_FAST_START"
        ? "El video puede tardar un poco más en empezar en la pantalla. Se va a mostrar sin problema."
        : null
    )
    .filter(Boolean);
}

const ERROR_MESSAGES = {
  UPLOAD_IN_PROGRESS: () => "Ya se está subiendo otro archivo. Espera a que termine e intenta de nuevo.",
  DUPLICATE_FILE: () => "Ese archivo ya está en la lista.",
  STALE_LIST: () => "La lista cambió en otra ventana. Ya la actualizamos; revisa el orden e intenta de nuevo.",
  WRITE_CONFLICT: () => "Alguien hizo un cambio al mismo tiempo. Intenta de nuevo.",
  NOT_FOUND: () => "Ese contenido ya no existe. Actualizamos la lista.",
  TOO_LARGE: () =>
    `El archivo es demasiado grande. Máximo ${formatBytes(SCREEN_CONTENT_LIMITS.videoMaxBytes)} para videos y ${formatBytes(SCREEN_CONTENT_LIMITS.imageMaxBytes)} para imágenes.`,
  TOO_LONG: () =>
    `El video dura más de ${Math.round(SCREEN_CONTENT_LIMITS.videoMaxDurationMs / 60000)} minutos, que es lo máximo permitido.`,
  UNSUPPORTED_TYPE: () => "Este tipo de archivo no se puede usar. Sube un video MP4 o una imagen JPG, PNG o WebP.",
  TYPE_MISMATCH: () =>
    "El contenido del archivo no corresponde a su tipo. Puede estar dañado o tener la extensión cambiada.",
  UNSUPPORTED_CODEC: () =>
    "La pantalla no puede reproducir este video. Pide que lo exporten de nuevo como MP4 estándar (H.264).",
  UNKNOWN_DURATION: () => "No se pudo leer la duración del video. Puede estar dañado; intenta exportarlo de nuevo.",
  KIND_MISMATCH: () => "Para reemplazar un video sube otro video; para una imagen, otra imagen.",
  EMPTY_FILE: () => "El archivo está vacío.",
  NETWORK: () => "No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo."
};

/**
 * User message for a failed request. `failure` is `{ status, code, error }` where
 * `error` is the server message (already Spanish) used when no better text exists.
 */
export function describeApiError(failure) {
  const { status, code, error } = failure ?? {};
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code]();
  if (status === 401) return "Tu sesión expiró. Inicia sesión de nuevo.";
  if (status === 403) return "No tienes permiso para administrar el contenido de la pantalla.";
  if (status === 413) return ERROR_MESSAGES.TOO_LARGE();
  if (typeof error === "string" && error.trim() && status && status < 500) return error;
  return "No se pudo completar la operación. Intenta de nuevo en un momento.";
}
