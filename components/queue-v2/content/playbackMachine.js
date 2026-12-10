export const MODES = {
  EMPTY: "EMPTY",
  PLAYING: "PLAYING",
  INTERRUPTED: "INTERRUPTED",
  GRACE: "GRACE",
  FALLBACK: "FALLBACK",
};

const RETRY_MS = 300000;
const DEFAULT_IMAGE_SECONDS = 12;

/**
 * Sanitize the playlist configuration received from the server.
 *
 * @param {object} payload
 * @returns {{enabled: boolean, graceMs: number, items: Array<object>}}
 */
export function normalizePlaylist(payload) {
  const source = payload && typeof payload === "object" ? payload : {};
  const items = Array.isArray(source.items) ? source.items : [];

  return {
    enabled: source.enabled !== false,
    graceMs: Number.isFinite(source.graceMs) && source.graceMs >= 0 ? source.graceMs : 0,
    items: items
      .filter((item) => item && typeof item.url === "string" && item.url.trim())
      .filter((item) => item.kind === "video" || item.kind === "image")
      .map((item, index) => {
        const imageSeconds =
          item.kind === "image" &&
          (!Number.isFinite(item.imageSeconds) || item.imageSeconds <= 0)
            ? DEFAULT_IMAGE_SECONDS
            : item.imageSeconds;

        return {
          id: typeof item.id === "number" ? item.id : index,
          kind: item.kind,
          url: item.url,
          durationMs: Number.isFinite(item.durationMs) ? item.durationMs : null,
          imageSeconds: item.kind === "image" ? imageSeconds : null,
          key: String(item.key || item.url),
        };
      }),
  };
}

/**
 * Create the initial playback state. The clock is supplied by the caller.
 *
 * @param {number} now
 * @returns {object}
 */
export function createInitialState(now) {
  return {
    mode: MODES.EMPTY,
    enabled: true,
    items: [],
    index: 0,
    playToken: 0,
    graceMs: 0,
    graceUntil: now,
    audioMode: "sound",
    callActive: false,
    pendingPlaylist: null,
    failed: {},
  };
}

function findPlayableIndex(items, start, failed, now) {
  if (!items.length) return -1;

  for (let offset = 0; offset < items.length; offset += 1) {
    const index = (start + offset + items.length) % items.length;
    const retryAt = failed[items[index].key];
    if (!retryAt || retryAt <= now) return index;
  }

  return -1;
}

function applyPlaylist(state, playlist) {
  return {
    ...state,
    enabled: playlist.enabled,
    items: playlist.items,
    graceMs: playlist.graceMs,
    pendingPlaylist: null,
  };
}

function nextIndexAfterCurrent(state, items) {
  const current = state.items[state.index];
  if (!current) return state.index;

  const newIndex = items.findIndex((item) => item.key === current.key);
  return newIndex >= 0 ? newIndex + 1 : state.index;
}

function finishCurrentItem(state, now, failed) {
  const playlist = state.pendingPlaylist;
  const enabled = playlist ? playlist.enabled : state.enabled;

  if (!enabled) {
    const base = playlist ? applyPlaylist(state, playlist) : state;
    return { ...base, mode: MODES.FALLBACK, playToken: state.playToken + 1, failed };
  }

  const items = playlist ? playlist.items : state.items;
  const start = playlist ? nextIndexAfterCurrent(state, items) : state.index + 1;
  const index = findPlayableIndex(items, start, failed, now);

  return {
    ...(playlist ? applyPlaylist(state, playlist) : state),
    mode: index >= 0 ? MODES.PLAYING : items.length ? MODES.FALLBACK : MODES.EMPTY,
    index: index >= 0 ? index : state.index,
    playToken: state.playToken + 1,
    failed,
  };
}

/**
 * Reduce a playback event into a new state without timers or ambient time.
 *
 * @param {object} state
 * @param {{type: string, now: number, payload?: object, token?: number}} event
 * @returns {object}
 */
export function reduce(state, event) {
  switch (event.type) {
    case "PLAYLIST_LOADED": {
      const playlist = normalizePlaylist(event.payload);
      // The master switch and the grace duration take effect immediately,
      // even when the playlist itself is deferred to the next boundary.
      const base = { ...state, enabled: playlist.enabled, graceMs: playlist.graceMs };

      if (!playlist.enabled) {
        if (state.callActive) {
          return { ...base, mode: MODES.INTERRUPTED, pendingPlaylist: playlist };
        }
        return {
          ...applyPlaylist(base, playlist),
          mode: MODES.FALLBACK,
          playToken: state.playToken + 1,
        };
      }

      if (
        state.mode === MODES.PLAYING ||
        state.mode === MODES.INTERRUPTED ||
        state.mode === MODES.GRACE
      ) {
        // Defer: the current item, the call, or the grace wait must finish
        // undisturbed; the pending list is applied at the next boundary.
        return { ...base, pendingPlaylist: playlist };
      }

      const applied = applyPlaylist(base, playlist);
      const index = findPlayableIndex(playlist.items, 0, state.failed, event.now);
      return {
        ...applied,
        mode:
          playlist.items.length === 0
            ? MODES.EMPTY
            : index >= 0
              ? MODES.PLAYING
              : MODES.FALLBACK,
        index: index >= 0 ? index : 0,
        playToken: state.playToken + 1,
      };
    }

    case "CALL_STARTED":
      if (state.callActive && state.mode === MODES.INTERRUPTED) return state;
      return { ...state, mode: MODES.INTERRUPTED, callActive: true };

    case "CALL_ENDED":
      if (!state.callActive) return state;
      return {
        ...state,
        mode: MODES.GRACE,
        callActive: false,
        graceUntil: event.now + state.graceMs,
      };

    case "GRACE_ELAPSED": {
      if (state.mode !== MODES.GRACE || event.now < state.graceUntil) return state;

      const playlist = state.pendingPlaylist;
      const applied = playlist ? applyPlaylist(state, playlist) : state;
      if (!applied.enabled) {
        return { ...applied, mode: MODES.FALLBACK, playToken: state.playToken + 1 };
      }

      // Resume the interrupted item: look it up by key in the (possibly new)
      // list; when it is gone, fall back to the same position clamped to the
      // list size and advance to the first playable item.
      let start = state.index;
      if (playlist) {
        const current = state.items[state.index];
        const found = current
          ? applied.items.findIndex((item) => item.key === current.key)
          : -1;
        start =
          found >= 0 ? found : Math.min(state.index, Math.max(applied.items.length - 1, 0));
      }
      const index = findPlayableIndex(applied.items, start, state.failed, event.now);
      return {
        ...applied,
        mode:
          applied.items.length === 0
            ? MODES.EMPTY
            : index >= 0
              ? MODES.PLAYING
              : MODES.FALLBACK,
        index: index >= 0 ? index : state.index,
        playToken: state.playToken + 1,
      };
    }

    case "ITEM_ENDED":
    case "IMAGE_ELAPSED":
      if (state.mode !== MODES.PLAYING || event.token !== state.playToken) return state;
      return finishCurrentItem(state, event.now, state.failed);

    case "MEDIA_ERROR":
    case "STALL_TIMEOUT": {
      if (state.mode !== MODES.PLAYING || event.token !== state.playToken) return state;
      const current = state.items[state.index];
      if (!current) return state;
      const failed = { ...state.failed, [current.key]: event.now + RETRY_MS };
      return finishCurrentItem(state, event.now, failed);
    }

    case "RETRY_TICK": {
      if (state.mode !== MODES.FALLBACK || state.callActive || !state.enabled) return state;
      const index = state.items.findIndex(
        (item) => state.failed[item.key] && state.failed[item.key] <= event.now
      );
      if (index < 0) return state;
      return { ...state, mode: MODES.PLAYING, index, playToken: state.playToken + 1 };
    }

    case "AUDIO_BLOCKED":
      return { ...state, audioMode: "muted" };

    case "AUDIO_UNLOCKED":
      return { ...state, audioMode: "sound" };

    default:
      return state;
  }
}

/**
 * Select the content to render, or null while playback is not allowed.
 *
 * @param {object} state
 * @returns {{item: object, playToken: number, audioMode: string}|null}
 */
export function selectCurrent(state) {
  if (state.mode !== MODES.PLAYING || state.callActive) return null;
  const item = state.items[state.index];
  return item ? { item, playToken: state.playToken, audioMode: state.audioMode } : null;
}
