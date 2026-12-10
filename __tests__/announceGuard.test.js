/**
 * Regression tests for readiness item 5: a change of `audioEnabled` while a
 * call is in progress re-ran the announce effect (it is one of its
 * dependencies) and replayed the bells and the voice of the same call.
 */
import { shouldAnnounce } from "../components/queue-v2/hooks/announceGuard";

const call = { id: 7, patientName: "Patient 7" };

describe("shouldAnnounce", () => {
  test("announces a new call when mounted with audio enabled", () => {
    expect(
      shouldAnnounce({ mounted: true, audioEnabled: true, call, announcedCall: null })
    ).toBe(true);
  });

  test("does not announce without a call, before mount or with audio disabled", () => {
    expect(shouldAnnounce({ mounted: true, audioEnabled: true, call: null, announcedCall: null })).toBe(false);
    expect(shouldAnnounce({ mounted: false, audioEnabled: true, call, announcedCall: null })).toBe(false);
    expect(shouldAnnounce({ mounted: true, audioEnabled: false, call, announcedCall: null })).toBe(false);
  });

  test("does not replay the call in progress when audioEnabled toggles", () => {
    // The sequence already started for `call`; the effect re-runs because
    // audioEnabled changed (true -> false -> true) while it is still current.
    expect(
      shouldAnnounce({ mounted: true, audioEnabled: true, call, announcedCall: call })
    ).toBe(false);
  });

  test("announces the next call, even for the same patient called again", () => {
    const repeatCall = { ...call };
    expect(
      shouldAnnounce({ mounted: true, audioEnabled: true, call: repeatCall, announcedCall: call })
    ).toBe(true);
  });
});
