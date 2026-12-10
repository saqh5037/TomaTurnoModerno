/**
 * Whether the announce effect may start the bell/voice sequence.
 *
 * `announcedCall` is the call whose sequence already started. The effect
 * depends on `audioEnabled`, so toggling it while a call is in progress re-runs
 * the effect; that re-run must not replay the bells or the voice of the same
 * call. A new call (a new object, even for the same patient called again) is
 * always announced.
 *
 * @param {{mounted: boolean, audioEnabled: boolean, call: object|null, announcedCall: object|null}} input
 * @returns {boolean}
 */
export function shouldAnnounce({ mounted, audioEnabled, call, announcedCall }) {
  return Boolean(mounted && call && audioEnabled && call !== announcedCall);
}
