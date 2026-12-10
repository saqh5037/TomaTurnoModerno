/**
 * Proof instrumentation (demo / QA only). When a test harness defines
 * `window.__screenContentTrace = []`, playback pushes `{ t, event }` entries:
 * "interrupt", "video-paused", "content-resumed" (the announcer pushes
 * "bell-start"). Without the array this is a single property lookup.
 *
 * @param {string} event
 */
export function traceContent(event) {
  if (typeof window === "undefined") return;
  const sink = window.__screenContentTrace;
  if (sink && typeof sink.push === "function") {
    sink.push({ t: performance.now(), event });
  }
}
