import {
  MODES,
  createInitialState,
  reduce,
} from "../components/queue-v2/content/playbackMachine";
import {
  STALL_TIMEOUT_MS,
  isStalled,
  planTimer,
} from "../components/queue-v2/content/timerPlan";

const image = (id, imageSeconds = 8) => ({
  id,
  kind: "image",
  url: `/image-${id}.jpg`,
  durationMs: null,
  imageSeconds,
  key: `image-${id}`,
});

const video = (id) => ({
  id,
  kind: "video",
  url: `/video-${id}.mp4`,
  durationMs: 20000,
  imageSeconds: null,
  key: `video-${id}`,
});

const load = (state, items, options = {}) =>
  reduce(state, {
    type: "PLAYLIST_LOADED",
    payload: { enabled: true, graceMs: 10000, items, ...options },
    now: options.now || 0,
  });

/** Fire the planned event the way usePlayback does once its delay is zero. */
const fire = (state, plan, now) => reduce(state, { type: plan.type, token: plan.token, now });

describe("planTimer", () => {
  test("no timer while empty, while a call is active or while disabled", () => {
    const empty = createInitialState(0);
    expect(planTimer(empty, 0, 0)).toBeNull();

    const playing = load(empty, [image(1)]);
    const interrupted = reduce(playing, { type: "CALL_STARTED", now: 5 });
    expect(planTimer(interrupted, 5, 0)).toBeNull();

    const disabled = load(playing, [image(1)], { enabled: false });
    expect(disabled.mode).toBe(MODES.FALLBACK);
    expect(planTimer(disabled, 0, 0)).toBeNull();
  });

  test("grace waits until graceUntil and its event resumes playback", () => {
    let state = load(createInitialState(0), [video(1)]);
    state = reduce(state, { type: "CALL_STARTED", now: 1000 });
    state = reduce(state, { type: "CALL_ENDED", now: 5000 });

    expect(planTimer(state, 5000, 0)).toEqual({ type: "GRACE_ELAPSED", delayMs: 10000 });
    expect(planTimer(state, 14000, 0).delayMs).toBe(1000);

    const plan = planTimer(state, 15000, 0);
    expect(plan.delayMs).toBe(0);
    const resumed = fire(state, plan, 15000);
    expect(resumed.mode).toBe(MODES.PLAYING);
    expect(resumed.playToken).toBe(state.playToken + 1);
  });

  test("an image ends after its own seconds, measured from when it started", () => {
    const state = load(createInitialState(0), [image(1, 5), image(2)]);

    expect(planTimer(state, 1000, 1000)).toEqual({
      type: "IMAGE_ELAPSED",
      token: state.playToken,
      delayMs: 5000,
    });
    // Re-planning later (any state change) keeps the same deadline.
    expect(planTimer(state, 4000, 1000).delayMs).toBe(2000);

    const plan = planTimer(state, 6000, 1000);
    expect(plan.delayMs).toBe(0);
    const next = fire(state, plan, 6000);
    expect(next.index).toBe(1);
    expect(next.playToken).toBe(state.playToken + 1);
  });

  test("videos have no time-driven end", () => {
    const state = load(createInitialState(0), [video(1)]);
    expect(planTimer(state, 0, 0)).toBeNull();
  });

  test("fallback retries when the earliest failed item becomes retryable", () => {
    let state = load(createInitialState(0), [image(1), video(2)]);
    state = reduce(state, { type: "MEDIA_ERROR", token: state.playToken, now: 0 });
    state = reduce(state, { type: "STALL_TIMEOUT", token: state.playToken, now: 2000 });
    expect(state.mode).toBe(MODES.FALLBACK);

    expect(planTimer(state, 2000, 0)).toEqual({ type: "RETRY_TICK", delayMs: 298000 });

    const plan = planTimer(state, 300000, 0);
    expect(plan.delayMs).toBe(0);
    const retried = fire(state, plan, 300000);
    expect(retried.mode).toBe(MODES.PLAYING);
    expect(retried.items[retried.index].key).toBe("image-1");
  });

  test("a zero delay always leads to a state change (the timer never spins idle)", () => {
    let state = load(createInitialState(0), [image(1, 3), video(2), image(3, 4)], {
      graceMs: 500,
    });
    let startedAt = 0;
    let now = 0;

    for (let step = 0; step < 60; step += 1) {
      if (step % 7 === 3) state = reduce(state, { type: "CALL_STARTED", now });
      if (step % 7 === 4) state = reduce(state, { type: "CALL_ENDED", now });
      if (step % 11 === 5 && state.mode === MODES.PLAYING) {
        state = reduce(state, { type: "MEDIA_ERROR", token: state.playToken, now });
        startedAt = now;
      }

      const plan = planTimer(state, now, startedAt);
      if (!plan) {
        now += 1000;
        continue;
      }
      now += plan.delayMs;
      const before = state;
      state = fire(state, planTimer(state, now, startedAt), now);
      expect(state).not.toBe(before);
      if (state.playToken !== before.playToken) startedAt = now;
    }
  });
});

describe("isStalled", () => {
  test("stalls only after the full timeout without progress", () => {
    expect(STALL_TIMEOUT_MS).toBeGreaterThanOrEqual(10000);
    expect(isStalled(1000, 1000 + STALL_TIMEOUT_MS - 1)).toBe(false);
    expect(isStalled(1000, 1000 + STALL_TIMEOUT_MS)).toBe(true);
    expect(isStalled(0, 500, 400)).toBe(true);
  });
});
