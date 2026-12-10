import {
  DEFAULT_GRACE_SECONDS,
  adaptPlaylistResponse,
  createFailureStreak,
  interpretPlaylistResponse,
} from "../components/queue-v2/content/playlistSync";
import { normalizePlaylist } from "../components/queue-v2/content/playbackMachine";

const item = {
  id: 7,
  kind: "video",
  url: "/media/screen/89951311a56b7f1a28c69ad014659da7.mp4",
  durationMs: 61803,
  imageSeconds: null,
  key: "89951311a56b7f1a28c69ad014659da7.mp4",
};

const body = (config, items = [item]) => ({ success: true, data: { config, items } });

describe("adaptPlaylistResponse", () => {
  test("maps the server config to the flat shape normalizePlaylist expects", () => {
    const adapted = adaptPlaylistResponse(body({ enabled: true, graceSeconds: 15 }));

    expect(adapted).toEqual({ enabled: true, graceMs: 15000, items: [item] });
    expect(normalizePlaylist(adapted).items).toHaveLength(1);
    expect(normalizePlaylist(adapted).graceMs).toBe(15000);
  });

  test("keeps the master switch off and accepts a zero grace", () => {
    expect(adaptPlaylistResponse(body({ enabled: false, graceSeconds: 0 }, []))).toEqual({
      enabled: false,
      graceMs: 0,
      items: [],
    });
  });

  test("defaults a missing or invalid grace to ten seconds", () => {
    expect(DEFAULT_GRACE_SECONDS).toBe(10);
    expect(adaptPlaylistResponse(body({ enabled: true })).graceMs).toBe(10000);
    expect(adaptPlaylistResponse(body({ graceSeconds: -3 })).graceMs).toBe(10000);
    expect(adaptPlaylistResponse(body({ graceSeconds: "8" })).graceMs).toBe(10000);
    expect(adaptPlaylistResponse({ success: true, data: { items: [] } })).toEqual({
      enabled: true,
      graceMs: 10000,
      items: [],
    });
  });

  test("rejects anything that is not a successful playlist body", () => {
    [
      null,
      undefined,
      "text",
      {},
      { success: false, error: "x" },
      { success: true },
      { success: true, data: { config: {}, items: "nope" } },
    ].forEach((value) => expect(adaptPlaylistResponse(value)).toBeNull());
  });
});

describe("interpretPlaylistResponse", () => {
  test("304 means no change", () => {
    expect(interpretPlaylistResponse({ status: 304 }, "sig")).toEqual({ kind: "unchanged" });
  });

  test("a new payload is reported once and an identical one is not", () => {
    const first = interpretPlaylistResponse({ status: 200, body: body({ graceSeconds: 10 }) }, null);
    expect(first.kind).toBe("changed");
    expect(first.payload).toEqual({ enabled: true, graceMs: 10000, items: [item] });

    const again = interpretPlaylistResponse(
      { status: 200, body: body({ graceSeconds: 10 }) },
      first.signature
    );
    expect(again).toEqual({ kind: "unchanged" });

    const edited = interpretPlaylistResponse(
      { status: 200, body: body({ graceSeconds: 20 }) },
      first.signature
    );
    expect(edited.kind).toBe("changed");
    expect(edited.payload.graceMs).toBe(20000);
  });

  test("network errors, server errors and bad bodies are failures", () => {
    expect(interpretPlaylistResponse({ status: 0 }, null)).toEqual({ kind: "failed" });
    expect(interpretPlaylistResponse({ status: 500, body: { success: false } }, null)).toEqual({
      kind: "failed",
    });
    expect(interpretPlaylistResponse({ status: 404 }, "sig")).toEqual({ kind: "failed" });
    expect(interpretPlaylistResponse({ status: 200, body: undefined }, "sig")).toEqual({
      kind: "failed",
    });
    expect(interpretPlaylistResponse({ status: 200, body: { success: false } }, "sig")).toEqual({
      kind: "failed",
    });
  });
});

describe("createFailureStreak", () => {
  test("only the first failure of each streak is worth logging", () => {
    const streak = createFailureStreak();
    expect(streak.fail()).toBe(true);
    expect(streak.fail()).toBe(false);
    expect(streak.fail()).toBe(false);

    streak.succeed();
    expect(streak.fail()).toBe(true);
    expect(streak.fail()).toBe(false);
  });
});
