import { MODES } from "./playbackMachine";

/** A video with no playback progress for this long is skipped as stalled. */
export const STALL_TIMEOUT_MS = 20000;
/** How often the stall watchdog looks at the last progress timestamp. */
export const STALL_CHECK_MS = 2000;

/**
 * Decide the single time-driven event the playback machine is waiting for.
 * Delays are computed from absolute timestamps, so re-planning after any state
 * change never stretches or shortens a wait.
 *
 *  - GRACE:    GRACE_ELAPSED at `graceUntil`.
 *  - PLAYING:  IMAGE_ELAPSED `imageSeconds` after the image started (videos
 *              end through their own `ended` event and the stall watchdog).
 *  - FALLBACK: RETRY_TICK when the earliest failed item becomes retryable,
 *              only while the module is enabled and no call is active.
 *
 * @param {object} state playback machine state
 * @param {number} now
 * @param {number} itemStartedAt when the current play token started
 * @returns {{type: string, delayMs: number, token?: number}|null}
 */
export function planTimer(state, now, itemStartedAt) {
  if (!state || state.callActive) return null;

  if (state.mode === MODES.GRACE) {
    return { type: "GRACE_ELAPSED", delayMs: Math.max(0, state.graceUntil - now) };
  }

  if (state.mode === MODES.PLAYING) {
    const item = state.items[state.index];
    if (!item || item.kind !== "image") return null;
    return {
      type: "IMAGE_ELAPSED",
      token: state.playToken,
      delayMs: Math.max(0, itemStartedAt + item.imageSeconds * 1000 - now),
    };
  }

  if (state.mode === MODES.FALLBACK && state.enabled) {
    let earliest = Infinity;
    for (const item of state.items) {
      const retryAt = state.failed[item.key];
      if (retryAt && retryAt < earliest) earliest = retryAt;
    }
    if (!Number.isFinite(earliest)) return null;
    return { type: "RETRY_TICK", delayMs: Math.max(0, earliest - now) };
  }

  return null;
}

/**
 * @param {number} lastProgressAt
 * @param {number} now
 * @param {number} [stallMs]
 * @returns {boolean}
 */
export function isStalled(lastProgressAt, now, stallMs = STALL_TIMEOUT_MS) {
  return now - lastProgressAt >= stallMs;
}
