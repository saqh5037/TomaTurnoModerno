/**
 * How long a finished call stays suppressed. A poll is aborted after 10 s
 * (useQueuePolling), so any response that left before updateCall settled
 * arrives within that window; 20 s leaves margin.
 */
export const RECENT_FINISH_TTL_MS = 20000;

/**
 * Identity of one announcement: the turn id plus the server call count.
 * updateCall increments callCount and a repeat call keeps the new value, so a
 * real repeat call gets a new key while a stale snapshot keeps the old one.
 *
 * @param {{id?: string|number, callCount?: number}|null} call
 * @returns {string|null}
 */
export function announcementKey(call) {
  if (!call || call.id == null) return null;
  return `${call.id}:${call.callCount ?? ""}`;
}

/**
 * Remember recently finished calls so a stale or out-of-order poll cannot
 * announce them again. The clock is supplied by the caller.
 */
export function createRecentFinishes({ ttlMs = RECENT_FINISH_TTL_MS } = {}) {
  const expiry = new Map();

  return {
    /** @param {object|null} call @param {number} now */
    mark(call, now) {
      const key = announcementKey(call);
      if (key) expiry.set(key, now + ttlMs);
    },

    /** @param {number} now @returns {Array<string>} keys still suppressed */
    keys(now) {
      for (const [key, until] of expiry) {
        if (until <= now) expiry.delete(key);
      }
      return [...expiry.keys()];
    },
  };
}
