/**
 * Pure decisions behind useScreenPlaylist: adapt the server playlist to the
 * shape normalizePlaylist expects, decide whether a poll result changed
 * anything, and rate-limit failure logging to once per failure streak.
 */

export const PLAYLIST_URL = "/api/screen-content/playlist";
export const PLAYLIST_POLL_MS = 60000;
export const PLAYLIST_FETCH_TIMEOUT_MS = 8000;
export const DEFAULT_GRACE_SECONDS = 10;

/**
 * Turn `{ success, data: { config: { enabled, graceSeconds }, items } }` into
 * `{ enabled, graceMs, items }`. Returns null for anything that is not a
 * successful playlist body; item validation is left to normalizePlaylist.
 *
 * @param {unknown} body
 * @returns {{enabled: boolean, graceMs: number, items: Array<object>}|null}
 */
export function adaptPlaylistResponse(body) {
  if (!body || typeof body !== "object" || body.success !== true) return null;
  const data = body.data;
  if (!data || typeof data !== "object" || !Array.isArray(data.items)) return null;

  const config = data.config && typeof data.config === "object" ? data.config : {};
  const graceSeconds =
    Number.isFinite(config.graceSeconds) && config.graceSeconds >= 0
      ? config.graceSeconds
      : DEFAULT_GRACE_SECONDS;

  return {
    enabled: config.enabled !== false,
    graceMs: Math.round(graceSeconds * 1000),
    items: data.items,
  };
}

/**
 * Classify one poll result.
 *  - "unchanged": 304, or a 200 whose adapted payload equals the last one.
 *  - "changed":   a 200 with a valid payload different from the last one.
 *  - "failed":    network error (status 0), any other status, or a bad body.
 *
 * @param {{status: number, body?: unknown}} result
 * @param {string|null} lastSignature signature of the last payload delivered
 * @returns {{kind: "unchanged"|"failed"} | {kind: "changed", payload: object, signature: string}}
 */
export function interpretPlaylistResponse({ status, body }, lastSignature) {
  if (status === 304) return { kind: "unchanged" };
  if (status !== 200) return { kind: "failed" };

  const payload = adaptPlaylistResponse(body);
  if (!payload) return { kind: "failed" };

  const signature = JSON.stringify(payload);
  if (signature === lastSignature) return { kind: "unchanged" };
  return { kind: "changed", payload, signature };
}

/**
 * Failure streak counter: `fail()` returns true only for the first failure of
 * a streak (the one worth logging); `succeed()` closes the streak.
 */
export function createFailureStreak() {
  let failing = false;
  return {
    fail() {
      if (failing) return false;
      failing = true;
      return true;
    },
    succeed() {
      failing = false;
    },
  };
}
