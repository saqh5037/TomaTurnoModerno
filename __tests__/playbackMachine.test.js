import {
  MODES,
  createInitialState,
  normalizePlaylist,
  reduce,
  selectCurrent,
} from "../components/queue-v2/content/playbackMachine";

const image = (id, key = `image-${id}`) => ({
  id,
  kind: "image",
  url: `/${key}.jpg`,
  durationMs: null,
  imageSeconds: 8,
  key,
});

const video = (id, key = `video-${id}`) => ({
  id,
  kind: "video",
  url: `/${key}.mp4`,
  durationMs: 20000,
  imageSeconds: null,
  key,
});

const load = (state, items, options = {}) =>
  reduce(state, {
    type: "PLAYLIST_LOADED",
    payload: { enabled: true, graceMs: 1000, items, ...options },
    now: options.now || 0,
  });

const startCall = (state, now = 0) => reduce(state, { type: "CALL_STARTED", now });
const endCall = (state, now = 0) => reduce(state, { type: "CALL_ENDED", now });

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
}

describe("normalizePlaylist", () => {
  test("discards invalid items and defaults image duration to twelve seconds", () => {
    const validImage = { ...image(1), imageSeconds: null };
    const normalized = normalizePlaylist({
      enabled: true,
      graceMs: 2500,
      items: [validImage, { ...video(2), kind: "audio" }, { ...image(3), url: "" }],
    });

    expect(normalized).toEqual({
      enabled: true,
      graceMs: 2500,
      items: [{ ...validImage, imageSeconds: 12 }],
    });
  });
});

describe("playbackMachine", () => {
  test("starts empty and stays empty for an empty playlist", () => {
    const initial = createInitialState(0);
    const state = load(initial, []);

    expect(initial.mode).toBe(MODES.EMPTY);
    expect(state.mode).toBe(MODES.EMPTY);
    expect(selectCurrent(state)).toBeNull();
  });

  test("falls back immediately when the module is disabled", () => {
    const playing = load(createInitialState(0), [image(1)]);
    const state = load(playing, [image(1)], { enabled: false });

    expect(state.mode).toBe(MODES.FALLBACK);
    expect(selectCurrent(state)).toBeNull();
  });

  test("disables playback during a call and falls back after grace", () => {
    const playing = load(createInitialState(0), [image(1)], { graceMs: 100 });
    const interrupted = startCall(playing, 10);
    const disabled = load(interrupted, [image(1)], { enabled: false, graceMs: 100 });
    const grace = endCall(disabled, 20);

    expect(disabled.mode).toBe(MODES.INTERRUPTED);
    expect(grace.mode).toBe(MODES.GRACE);
    expect(reduce(grace, { type: "GRACE_ELAPSED", now: grace.graceUntil - 1 })).toBe(grace);

    const fallback = reduce(grace, { type: "GRACE_ELAPSED", now: grace.graceUntil });
    expect(fallback.mode).toBe(MODES.FALLBACK);
    expect(selectCurrent(fallback)).toBeNull();
  });

  test("rotates image to video to image and wraps circularly", () => {
    let state = load(createInitialState(0), [image(1), video(2), image(3)]);
    expect(selectCurrent(state).item.kind).toBe("image");

    state = reduce(state, { type: "IMAGE_ELAPSED", token: state.playToken, now: 8000 });
    expect(selectCurrent(state).item.kind).toBe("video");
    expect(state.index).toBe(1);

    state = reduce(state, { type: "ITEM_ENDED", token: state.playToken, now: 28000 });
    expect(selectCurrent(state).item.kind).toBe("image");
    expect(state.index).toBe(2);

    state = reduce(state, { type: "IMAGE_ELAPSED", token: state.playToken, now: 36000 });
    expect(state.index).toBe(0);
  });

  test("repeats a single item with a fresh play token", () => {
    const playing = load(createInitialState(0), [video(1)]);
    const repeated = reduce(playing, {
      type: "ITEM_ENDED",
      token: playing.playToken,
      now: 20000,
    });

    expect(repeated.index).toBe(0);
    expect(repeated.playToken).toBe(playing.playToken + 1);
    expect(selectCurrent(repeated).item.key).toBe("video-1");
  });

  test("interrupts immediately from every mode", () => {
    const playing = load(createInitialState(0), [image(1)]);
    const grace = endCall(startCall(playing));
    const fallback = load(playing, [image(1)], { enabled: false });
    const states = [createInitialState(0), playing, grace, fallback];

    states.forEach((state) => {
      const interrupted = startCall(state, 50);
      expect(interrupted.mode).toBe(MODES.INTERRUPTED);
      expect(interrupted.callActive).toBe(true);
      expect(selectCurrent(interrupted)).toBeNull();
    });

    const interrupted = startCall(playing);
    expect(startCall(interrupted)).toBe(interrupted);
  });

  test("restarts the interrupted item from zero after grace", () => {
    let state = load(createInitialState(0), [image(1), video(2), image(3)], { graceMs: 100 });
    state = reduce(state, { type: "IMAGE_ELAPSED", token: state.playToken, now: 8000 });
    const interruptedToken = state.playToken;
    const interruptedIndex = state.index;

    state = endCall(startCall(state, 9000), 10000);
    expect(reduce(state, { type: "GRACE_ELAPSED", now: 10099 })).toBe(state);

    state = reduce(state, { type: "GRACE_ELAPSED", now: 10100 });
    expect(state.mode).toBe(MODES.PLAYING);
    expect(state.index).toBe(interruptedIndex);
    expect(state.playToken).toBe(interruptedToken + 1);
    expect(selectCurrent(state).item.key).toBe("video-2");
  });

  test("a new call during grace interrupts again", () => {
    const playing = load(createInitialState(0), [image(1)], { graceMs: 100 });
    const grace = endCall(startCall(playing, 0), 10);
    const interrupted = startCall(grace, 20);

    expect(interrupted.mode).toBe(MODES.INTERRUPTED);
    expect(interrupted.callActive).toBe(true);
    expect(reduce(interrupted, { type: "GRACE_ELAPSED", now: 1000 })).toBe(interrupted);
    expect(selectCurrent(interrupted)).toBeNull();
  });

  test("chained calls keep content stopped until grace after the last call", () => {
    const playing = load(createInitialState(0), [image(1)], { graceMs: 100 });
    let state = startCall(playing, 0);
    state = endCall(state, 10);
    state = startCall(state, 20);
    state = startCall(state, 30);
    state = endCall(state, 40);

    expect(state.mode).toBe(MODES.GRACE);
    expect(state.graceUntil).toBe(140);
    expect(selectCurrent(state)).toBeNull();

    state = reduce(state, { type: "GRACE_ELAPSED", now: 140 });
    expect(state.mode).toBe(MODES.PLAYING);
  });

  test("ignores stale completion, error, and stall tokens", () => {
    const playing = load(createInitialState(0), [image(1), video(2)]);
    const staleToken = playing.playToken - 1;

    ["ITEM_ENDED", "IMAGE_ELAPSED", "MEDIA_ERROR", "STALL_TIMEOUT"].forEach((type) => {
      expect(reduce(playing, { type, token: staleToken, now: 10 })).toBe(playing);
    });

    const interrupted = startCall(playing);
    expect(
      reduce(interrupted, { type: "ITEM_ENDED", token: playing.playToken, now: 10 })
    ).toBe(interrupted);
  });

  test("skips failed and stalled items and retries after five minutes", () => {
    let state = load(createInitialState(0), [image(1), video(2), image(3)]);
    state = reduce(state, { type: "MEDIA_ERROR", token: state.playToken, now: 0 });
    expect(state.failed["image-1"]).toBe(300000);
    expect(selectCurrent(state).item.key).toBe("video-2");

    state = reduce(state, { type: "STALL_TIMEOUT", token: state.playToken, now: 1000 });
    expect(state.failed["video-2"]).toBe(301000);
    expect(selectCurrent(state).item.key).toBe("image-3");

    state = reduce(state, { type: "MEDIA_ERROR", token: state.playToken, now: 2000 });
    expect(state.mode).toBe(MODES.FALLBACK);
    expect(selectCurrent(state)).toBeNull();
    expect(reduce(state, { type: "RETRY_TICK", now: 299999 })).toBe(state);

    state = reduce(state, { type: "RETRY_TICK", now: 300000 });
    expect(state.mode).toBe(MODES.PLAYING);
    expect(selectCurrent(state).item.key).toBe("image-1");
  });

  test("does not retry while a call is active", () => {
    let state = load(createInitialState(0), [image(1)]);
    state = reduce(state, { type: "MEDIA_ERROR", token: state.playToken, now: 0 });
    state = startCall(state, 1);

    expect(state.mode).toBe(MODES.INTERRUPTED);
    expect(reduce(state, { type: "RETRY_TICK", now: 300000 })).toBe(state);
    expect(selectCurrent(state)).toBeNull();
  });

  test("applies a new playlist at the next item boundary", () => {
    let state = load(createInitialState(0), [image(1), video(2)]);
    state = load(state, [video(3), image(1), video(4)]);

    expect(selectCurrent(state).item.key).toBe("image-1");
    expect(state.pendingPlaylist.items).toHaveLength(3);

    state = reduce(state, { type: "IMAGE_ELAPSED", token: state.playToken, now: 8000 });
    expect(state.pendingPlaylist).toBeNull();
    expect(selectCurrent(state).item.key).toBe("video-4");
  });

  test("continues at the next valid item when the current item was removed", () => {
    let state = load(createInitialState(0), [image(1), video(2), image(3)]);
    state = reduce(state, { type: "IMAGE_ELAPSED", token: state.playToken, now: 8000 });
    expect(selectCurrent(state).item.key).toBe("video-2");

    state = load(state, [image(1), image(3), video(4)]);
    state = reduce(state, { type: "ITEM_ENDED", token: state.playToken, now: 28000 });

    expect(selectCurrent(state).item.key).toBe("image-3");
    expect(state.index).toBe(1);
  });

  test("audio blocking and unlocking never stop playback or change the token", () => {
    const playing = load(createInitialState(0), [video(1)]);
    const muted = reduce(playing, { type: "AUDIO_BLOCKED", now: 10 });

    expect(muted.playToken).toBe(playing.playToken);
    expect(selectCurrent(muted)).toEqual({
      item: playing.items[0],
      playToken: playing.playToken,
      audioMode: "muted",
    });

    const unlocked = reduce(muted, { type: "AUDIO_UNLOCKED", now: 20 });
    expect(unlocked.playToken).toBe(playing.playToken);
    expect(selectCurrent(unlocked).audioMode).toBe("sound");
  });

  test("returns the same state for unknown events and does not mutate input", () => {
    const playing = deepFreeze(load(createInitialState(0), [image(1), video(2)]));
    expect(reduce(playing, { type: "UNKNOWN", now: 0 })).toBe(playing);

    const next = reduce(playing, { type: "MEDIA_ERROR", token: playing.playToken, now: 0 });
    expect(next).not.toBe(playing);
    expect(playing.failed).toEqual({});
    expect(playing.index).toBe(0);
  });

  test("never plays during an active call across seeded random sequences", () => {
    let seed = 0xdecafbad;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const items = [image(1), video(2), image(3), video(4)];
    let state = load(createInitialState(0), items, { graceMs: 50 });

    for (let step = 0; step < 2500; step += 1) {
      const now = step * 10;
      const choice = Math.floor(random() * 10);
      let event;

      switch (choice) {
        case 0:
          event = {
            type: "PLAYLIST_LOADED",
            payload: {
              enabled: random() > 0.15,
              graceMs: 50,
              items: random() > 0.15 ? items : [],
            },
            now,
          };
          break;
        case 1:
          event = { type: "CALL_STARTED", now };
          break;
        case 2:
          event = { type: "CALL_ENDED", now };
          break;
        case 3:
          event = { type: "GRACE_ELAPSED", now };
          break;
        case 4:
          event = { type: "ITEM_ENDED", token: state.playToken, now };
          break;
        case 5:
          event = { type: "IMAGE_ELAPSED", token: state.playToken, now };
          break;
        case 6:
          event = { type: "MEDIA_ERROR", token: state.playToken, now };
          break;
        case 7:
          event = { type: "STALL_TIMEOUT", token: state.playToken, now };
          break;
        case 8:
          event = { type: "RETRY_TICK", now };
          break;
        default:
          event = { type: random() > 0.5 ? "AUDIO_BLOCKED" : "AUDIO_UNLOCKED", now };
      }

      state = reduce(deepFreeze(state), event);
      if (state.callActive) {
        expect(state.mode).not.toBe(MODES.PLAYING);
        expect(selectCurrent(state)).toBeNull();
      }
      if (!state.enabled) expect(state.mode).not.toBe(MODES.PLAYING);
      if (state.mode !== MODES.PLAYING) expect(selectCurrent(state)).toBeNull();
    }
  });
});

describe("playbackMachine review round 1 regressions", () => {
  test("keeps the module disabled after a call ends during fallback (H1)", () => {
    let state = load(createInitialState(0), [image(1), image(2)], { enabled: false });
    expect(state.mode).toBe(MODES.FALLBACK);

    state = startCall(state, 10);
    state = endCall(state, 20);
    expect(state.mode).toBe(MODES.GRACE);

    state = reduce(state, { type: "GRACE_ELAPSED", now: state.graceUntil });
    expect(state.mode).toBe(MODES.FALLBACK);
    expect(selectCurrent(state)).toBeNull();
  });

  test("never retries into playback while the module is disabled (H1)", () => {
    let state = load(createInitialState(0), [image(1)]);
    state = reduce(state, { type: "MEDIA_ERROR", token: state.playToken, now: 0 });
    expect(state.mode).toBe(MODES.FALLBACK);

    state = load(state, [image(1)], { enabled: false });
    expect(state.mode).toBe(MODES.FALLBACK);

    state = reduce(state, { type: "RETRY_TICK", now: 300000 });
    expect(state.mode).toBe(MODES.FALLBACK);
    expect(selectCurrent(state)).toBeNull();
  });

  test("a disabled playlist pending from a call never resumes playback (H1)", () => {
    let state = load(createInitialState(0), [image(1)], { graceMs: 100 });
    state = startCall(state, 10);
    state = load(state, [image(1)], { enabled: false, graceMs: 100, now: 20 });
    state = endCall(state, 30);

    state = reduce(state, { type: "GRACE_ELAPSED", now: state.graceUntil });
    expect(state.mode).toBe(MODES.FALLBACK);

    state = reduce(state, { type: "RETRY_TICK", now: 400000 });
    expect(state.mode).toBe(MODES.FALLBACK);
    expect(selectCurrent(state)).toBeNull();
  });

  test("an identical playlist during grace does not advance playback (H2)", () => {
    let state = load(createInitialState(0), [image(1), video(2)], { graceMs: 100 });
    state = reduce(state, { type: "IMAGE_ELAPSED", token: state.playToken, now: 8000 });
    state = endCall(startCall(state, 9000), 10000);
    const grace = state;

    state = load(state, [image(1), video(2)], { graceMs: 100, now: 10050 });
    expect(state.mode).toBe(MODES.GRACE);
    expect(state.index).toBe(1);
    expect(state.graceUntil).toBe(grace.graceUntil);
    expect(state.playToken).toBe(grace.playToken);

    state = reduce(state, { type: "GRACE_ELAPSED", now: grace.graceUntil });
    expect(state.mode).toBe(MODES.PLAYING);
    expect(selectCurrent(state).item.key).toBe("video-2");
  });

  test("an identical playlist during a call preserves the interrupted item (H2)", () => {
    let state = load(createInitialState(0), [image(1), video(2)], { graceMs: 100 });
    state = reduce(state, { type: "IMAGE_ELAPSED", token: state.playToken, now: 8000 });
    state = startCall(state, 9000);
    const interrupted = state;

    state = load(state, [image(1), video(2)], { graceMs: 100, now: 9500 });
    expect(state.mode).toBe(MODES.INTERRUPTED);
    expect(state.index).toBe(interrupted.index);
    expect(state.playToken).toBe(interrupted.playToken);
    expect(state.graceUntil).toBe(interrupted.graceUntil);

    state = endCall(state, 10000);
    state = reduce(state, { type: "GRACE_ELAPSED", now: state.graceUntil });
    expect(state.mode).toBe(MODES.PLAYING);
    expect(selectCurrent(state).item.key).toBe("video-2");
  });

  test("a reordered playlist resumes the same item by key (H2)", () => {
    let state = load(createInitialState(0), [image(1), video(2)], { graceMs: 100 });
    state = reduce(state, { type: "IMAGE_ELAPSED", token: state.playToken, now: 8000 });
    state = endCall(startCall(state, 9000), 10000);

    state = load(state, [video(2), image(1)], { graceMs: 100, now: 10050 });
    state = reduce(state, { type: "GRACE_ELAPSED", now: state.graceUntil });

    expect(state.mode).toBe(MODES.PLAYING);
    expect(state.index).toBe(0);
    expect(selectCurrent(state).item.key).toBe("video-2");
  });

  test("resumes at the clamped position when the interrupted item is gone (H2)", () => {
    let state = load(createInitialState(0), [image(1), video(2), image(3)], { graceMs: 100 });
    state = reduce(state, { type: "IMAGE_ELAPSED", token: state.playToken, now: 8000 });
    expect(selectCurrent(state).item.key).toBe("video-2");
    state = endCall(startCall(state, 9000), 10000);

    state = load(state, [image(1), image(3)], { graceMs: 100, now: 10050 });
    expect(state.mode).toBe(MODES.GRACE);

    state = reduce(state, { type: "GRACE_ELAPSED", now: state.graceUntil });
    expect(state.mode).toBe(MODES.PLAYING);
    expect(state.index).toBe(1);
    expect(selectCurrent(state).item.key).toBe("image-3");
  });

  test("a pending playlist updates graceMs without moving an ongoing grace (H3)", () => {
    let state = load(createInitialState(0), [image(1)], { graceMs: 100 });
    state = endCall(startCall(state, 0), 10);
    expect(state.graceUntil).toBe(110);

    state = load(state, [image(1)], { graceMs: 5000, now: 20 });
    expect(state.mode).toBe(MODES.GRACE);
    expect(state.graceUntil).toBe(110);
    expect(state.graceMs).toBe(5000);

    state = reduce(state, { type: "GRACE_ELAPSED", now: 110 });
    expect(state.mode).toBe(MODES.PLAYING);

    state = endCall(startCall(state, 200), 300);
    expect(state.graceUntil).toBe(5300);
  });
});
