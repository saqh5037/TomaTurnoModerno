/**
 * Screen content (educational videos/images on the queue-v2 waiting-room screen):
 * shared limits, config parsing and validators. Pure module, no I/O.
 *
 * Validator results are `{ ok: true, value }` or `{ ok: false, code, error }`:
 * `code` is a stable English identifier for callers, `error` is the message shown
 * to staff (Spanish, like the rest of the API responses).
 */

const MB = 1024 * 1024;

export const SCREEN_CONTENT_LIMITS = Object.freeze({
  videoMaxBytes: 150 * MB,
  videoMaxDurationMs: 10 * 60 * 1000,
  imageMaxBytes: 10 * MB,
  imageSecondsMin: 3,
  imageSecondsMax: 120,
  graceSecondsMin: 0,
  graceSecondsMax: 120,
  titleMaxLength: 120
});

export const SCREEN_CONTENT_KINDS = Object.freeze(["video", "image"]);

/** Allowed MIME types with their kind and the extension used for the stored file. */
export const SCREEN_CONTENT_MEDIA_TYPES = Object.freeze({
  "video/mp4": Object.freeze({ kind: "video", ext: "mp4" }),
  "image/jpeg": Object.freeze({ kind: "image", ext: "jpg" }),
  "image/png": Object.freeze({ kind: "image", ext: "png" }),
  "image/webp": Object.freeze({ kind: "image", ext: "webp" })
});

export const SCREEN_CONTENT_EXTENSIONS = Object.freeze(
  Object.values(SCREEN_CONTENT_MEDIA_TYPES).map((type) => type.ext)
);

export const SCREEN_CONTENT_MEDIA_URL_PREFIX = "/media/screen/";

export const SCREEN_CONTENT_CONFIG_KEY = "screenContentConfig";

export const DEFAULT_SCREEN_CONTENT_CONFIG = Object.freeze({
  enabled: true,
  graceSeconds: 10,
  defaultImageSeconds: 12
});

export const STORED_FILE_NAME_PATTERN = /^[a-f0-9]{32}\.(mp4|jpg|png|webp)$/;

const SHA256_HEX_PATTERN = /^[a-fA-F0-9]{64}$/;

const ok = (value) => ({ ok: true, value });
const fail = (code, error) => ({ ok: false, code, error });

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const unknownKeys = (input, allowed) => Object.keys(input).filter((key) => !allowed.includes(key));

const isIntInRange = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

/** `{ kind, ext }` for an allowed MIME type, otherwise null. */
export function mediaTypeFor(mimeType) {
  if (typeof mimeType !== "string") return null;
  return SCREEN_CONTENT_MEDIA_TYPES[mimeType.toLowerCase()] ?? null;
}

/** Maximum upload size in bytes for a kind, or null for an unknown kind. */
export function maxBytesFor(kind) {
  if (kind === "video") return SCREEN_CONTENT_LIMITS.videoMaxBytes;
  if (kind === "image") return SCREEN_CONTENT_LIMITS.imageMaxBytes;
  return null;
}

function clampInt(value, min, max, fallback) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Parse the config stored in SystemState.value. Never throws: null, invalid JSON
 * or wrong types fall back to the defaults, numbers are clamped into range.
 */
export function parseScreenContentConfig(rawString) {
  let parsed = null;
  if (typeof rawString === "string" && rawString.trim() !== "") {
    try {
      parsed = JSON.parse(rawString);
    } catch {
      parsed = null;
    }
  }
  return normalizeScreenContentConfig(parsed);
}

/** Same tolerant normalization as parseScreenContentConfig, for an already parsed value. */
export function normalizeScreenContentConfig(candidate) {
  const source = isPlainObject(candidate) ? candidate : {};
  const limits = SCREEN_CONTENT_LIMITS;
  return {
    enabled:
      typeof source.enabled === "boolean" ? source.enabled : DEFAULT_SCREEN_CONTENT_CONFIG.enabled,
    graceSeconds: clampInt(
      source.graceSeconds,
      limits.graceSecondsMin,
      limits.graceSecondsMax,
      DEFAULT_SCREEN_CONTENT_CONFIG.graceSeconds
    ),
    defaultImageSeconds: clampInt(
      source.defaultImageSeconds,
      limits.imageSecondsMin,
      limits.imageSecondsMax,
      DEFAULT_SCREEN_CONTENT_CONFIG.defaultImageSeconds
    )
  };
}

const CONFIG_KEYS = ["enabled", "graceSeconds", "defaultImageSeconds"];

/**
 * Validate an admin config write. Accepts a partial object, rejects unknown keys and
 * out-of-range values (no clamping on writes), and returns the full config merged
 * onto `current` (defaults when omitted).
 */
export function validateScreenContentConfig(input, current = DEFAULT_SCREEN_CONTENT_CONFIG) {
  if (!isPlainObject(input)) {
    return fail("INVALID_BODY", "La configuración debe ser un objeto");
  }
  const extra = unknownKeys(input, CONFIG_KEYS);
  if (extra.length > 0) {
    return fail("UNKNOWN_FIELD", `Campo no permitido: ${extra.join(", ")}`);
  }
  if (Object.keys(input).length === 0) {
    return fail("EMPTY_BODY", "No hay cambios que guardar");
  }

  const limits = SCREEN_CONTENT_LIMITS;
  if ("enabled" in input && typeof input.enabled !== "boolean") {
    return fail("INVALID_ENABLED", "El campo 'enabled' debe ser verdadero o falso");
  }
  if (
    "graceSeconds" in input &&
    !isIntInRange(input.graceSeconds, limits.graceSecondsMin, limits.graceSecondsMax)
  ) {
    return fail(
      "INVALID_GRACE_SECONDS",
      `La espera tras un llamado debe ser un entero entre ${limits.graceSecondsMin} y ${limits.graceSecondsMax} segundos`
    );
  }
  if (
    "defaultImageSeconds" in input &&
    !isIntInRange(input.defaultImageSeconds, limits.imageSecondsMin, limits.imageSecondsMax)
  ) {
    return fail(
      "INVALID_DEFAULT_IMAGE_SECONDS",
      `La duración por defecto de las imágenes debe ser un entero entre ${limits.imageSecondsMin} y ${limits.imageSecondsMax} segundos`
    );
  }

  return ok({ ...normalizeScreenContentConfig(current), ...input });
}

/**
 * Content-addressed stored file name: first 32 hex chars of the SHA-256 plus the
 * extension. Throws on invalid input (programming error, not user input).
 */
export function storedFileName(sha256Hex, ext) {
  if (typeof sha256Hex !== "string" || !SHA256_HEX_PATTERN.test(sha256Hex)) {
    throw new TypeError("storedFileName: sha256Hex must be 64 hex characters");
  }
  if (!SCREEN_CONTENT_EXTENSIONS.includes(ext)) {
    throw new TypeError(`storedFileName: unsupported extension '${ext}'`);
  }
  return `${sha256Hex.slice(0, 32).toLowerCase()}.${ext}`;
}

/** Playlist entry sent to the screen. `key` changes whenever the file is replaced. */
export function toPlaylistItem(row, config = DEFAULT_SCREEN_CONTENT_CONFIG) {
  const isImage = row.kind === "image";
  return {
    id: row.id,
    kind: row.kind,
    url: SCREEN_CONTENT_MEDIA_URL_PREFIX + row.fileName,
    durationMs: isImage ? null : (row.durationMs ?? null),
    imageSeconds: isImage ? (row.imageSeconds ?? config.defaultImageSeconds) : null,
    key: row.fileName
  };
}

/**
 * Public playlist: active rows of a known kind, ordered by sortOrder then id.
 * When the feature is disabled the item list is empty, so a screen that ignores
 * the flag still shows nothing.
 */
export function buildPlaylist(rows, config = DEFAULT_SCREEN_CONTENT_CONFIG) {
  const publicConfig = { enabled: config.enabled, graceSeconds: config.graceSeconds };
  if (!config.enabled || !Array.isArray(rows)) {
    return { config: publicConfig, items: [] };
  }
  const items = rows
    .filter((row) => row && row.active === true && SCREEN_CONTENT_KINDS.includes(row.kind))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    .map((row) => toPlaylistItem(row, config));
  return { config: publicConfig, items };
}

const ITEM_PATCH_KEYS = ["title", "active", "imageSeconds"];

/** Validate an admin edit of an item. Returns only the provided fields, normalized. */
export function validateItemPatch(input) {
  if (!isPlainObject(input)) {
    return fail("INVALID_BODY", "Los cambios deben ser un objeto");
  }
  const extra = unknownKeys(input, ITEM_PATCH_KEYS);
  if (extra.length > 0) {
    return fail("UNKNOWN_FIELD", `Campo no permitido: ${extra.join(", ")}`);
  }
  if (Object.keys(input).length === 0) {
    return fail("EMPTY_BODY", "No hay cambios que guardar");
  }

  const limits = SCREEN_CONTENT_LIMITS;
  const value = {};

  if ("title" in input) {
    const title = typeof input.title === "string" ? input.title.trim() : "";
    if (title.length < 1 || title.length > limits.titleMaxLength) {
      return fail(
        "INVALID_TITLE",
        `El título es obligatorio y debe tener máximo ${limits.titleMaxLength} caracteres`
      );
    }
    value.title = title;
  }

  if ("active" in input) {
    if (typeof input.active !== "boolean") {
      return fail("INVALID_ACTIVE", "El campo 'active' debe ser verdadero o falso");
    }
    value.active = input.active;
  }

  if ("imageSeconds" in input) {
    const seconds = input.imageSeconds;
    if (seconds !== null && !isIntInRange(seconds, limits.imageSecondsMin, limits.imageSecondsMax)) {
      return fail(
        "INVALID_IMAGE_SECONDS",
        `La duración de la imagen debe ser un entero entre ${limits.imageSecondsMin} y ${limits.imageSecondsMax} segundos`
      );
    }
    value.imageSeconds = seconds;
  }

  return ok(value);
}

/**
 * Turn the requested id order into `[{ id, sortOrder }]` (0-based). The request must
 * contain exactly the current ids: a different set means the admin list is stale.
 */
export function normalizeOrder(currentIds, requestedIds) {
  if (!Array.isArray(currentIds) || !Array.isArray(requestedIds)) {
    return fail("INVALID_BODY", "El orden debe ser una lista de identificadores");
  }
  if (!requestedIds.every((id) => Number.isInteger(id) && id > 0)) {
    return fail("INVALID_ID", "El orden contiene identificadores inválidos");
  }
  const requested = new Set(requestedIds);
  if (requested.size !== requestedIds.length) {
    return fail("DUPLICATE_ID", "El orden contiene identificadores repetidos");
  }
  const current = new Set(currentIds);
  const sameSet =
    current.size === requested.size && [...requested].every((id) => current.has(id));
  if (!sameSet) {
    return fail("STALE_LIST", "La lista cambió mientras la editabas; recarga e intenta de nuevo");
  }
  return ok(requestedIds.map((id, index) => ({ id, sortOrder: index })));
}
