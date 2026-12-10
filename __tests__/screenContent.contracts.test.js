/**
 * Contracts shared by the screen-content upload, admin, playlist and media routes.
 */
import {
  SCREEN_CONTENT_LIMITS,
  SCREEN_CONTENT_EXTENSIONS,
  SCREEN_CONTENT_CONFIG_KEY,
  DEFAULT_SCREEN_CONTENT_CONFIG,
  STORED_FILE_NAME_PATTERN,
  mediaTypeFor,
  maxBytesFor,
  parseScreenContentConfig,
  validateScreenContentConfig,
  storedFileName,
  toPlaylistItem,
  buildPlaylist,
  validateItemPatch,
  normalizeOrder
} from "../lib/screenContent/contracts.js";

const SHA = "AbCdEf0123456789abcdef0123456789abcdef0123456789abcdef0123456789";

const row = (overrides) => ({
  id: 1,
  kind: "video",
  fileName: "0123456789abcdef0123456789abcdef.mp4",
  durationMs: 30000,
  imageSeconds: null,
  sortOrder: 0,
  active: true,
  ...overrides
});

describe("limits and media types", () => {
  test("limits match the product decisions", () => {
    expect(SCREEN_CONTENT_LIMITS.videoMaxBytes).toBe(150 * 1024 * 1024);
    expect(SCREEN_CONTENT_LIMITS.videoMaxDurationMs).toBe(600000);
    expect(SCREEN_CONTENT_LIMITS.imageMaxBytes).toBe(10 * 1024 * 1024);
    expect([SCREEN_CONTENT_LIMITS.imageSecondsMin, SCREEN_CONTENT_LIMITS.imageSecondsMax]).toEqual([3, 120]);
    expect([SCREEN_CONTENT_LIMITS.graceSecondsMin, SCREEN_CONTENT_LIMITS.graceSecondsMax]).toEqual([0, 120]);
  });

  test("only mp4, jpeg, png and webp are allowed", () => {
    expect(mediaTypeFor("video/mp4")).toEqual({ kind: "video", ext: "mp4" });
    expect(mediaTypeFor("image/jpeg")).toEqual({ kind: "image", ext: "jpg" });
    expect(mediaTypeFor("IMAGE/PNG")).toEqual({ kind: "image", ext: "png" });
    expect(mediaTypeFor("image/webp")).toEqual({ kind: "image", ext: "webp" });
    expect(mediaTypeFor("image/gif")).toBeNull();
    expect(mediaTypeFor("video/quicktime")).toBeNull();
    expect(mediaTypeFor(undefined)).toBeNull();
    expect(SCREEN_CONTENT_EXTENSIONS).toEqual(["mp4", "jpg", "png", "webp"]);
  });

  test("max bytes per kind", () => {
    expect(maxBytesFor("video")).toBe(SCREEN_CONTENT_LIMITS.videoMaxBytes);
    expect(maxBytesFor("image")).toBe(SCREEN_CONTENT_LIMITS.imageMaxBytes);
    expect(maxBytesFor("audio")).toBeNull();
  });
});

describe("parseScreenContentConfig", () => {
  test("config key and defaults", () => {
    expect(SCREEN_CONTENT_CONFIG_KEY).toBe("screenContentConfig");
    expect(DEFAULT_SCREEN_CONTENT_CONFIG).toEqual({ enabled: true, graceSeconds: 10, defaultImageSeconds: 12 });
  });

  test.each([null, undefined, "", "not json", "[]", "42", "null"])("%p falls back to defaults", (raw) => {
    expect(parseScreenContentConfig(raw)).toEqual(DEFAULT_SCREEN_CONTENT_CONFIG);
  });

  test("merges stored values over defaults", () => {
    expect(parseScreenContentConfig('{"enabled":false}')).toEqual({ ...DEFAULT_SCREEN_CONTENT_CONFIG, enabled: false });
    expect(parseScreenContentConfig('{"graceSeconds":30,"defaultImageSeconds":20}')).toEqual({
      enabled: true,
      graceSeconds: 30,
      defaultImageSeconds: 20
    });
  });

  test("clamps out-of-range numbers and ignores wrong types", () => {
    expect(parseScreenContentConfig('{"graceSeconds":-5,"defaultImageSeconds":999}')).toEqual({
      enabled: true,
      graceSeconds: 0,
      defaultImageSeconds: 120
    });
    expect(parseScreenContentConfig('{"graceSeconds":"30","enabled":"yes","defaultImageSeconds":1}')).toEqual({
      enabled: true,
      graceSeconds: 10,
      defaultImageSeconds: 3
    });
    expect(parseScreenContentConfig('{"graceSeconds":7.6}').graceSeconds).toBe(8);
  });
});

describe("validateScreenContentConfig", () => {
  test("accepts a partial write and merges it onto the current config", () => {
    const current = { enabled: true, graceSeconds: 25, defaultImageSeconds: 15 };
    expect(validateScreenContentConfig({ enabled: false }, current)).toEqual({
      ok: true,
      value: { enabled: false, graceSeconds: 25, defaultImageSeconds: 15 }
    });
    expect(validateScreenContentConfig({ graceSeconds: 0 })).toEqual({
      ok: true,
      value: { ...DEFAULT_SCREEN_CONTENT_CONFIG, graceSeconds: 0 }
    });
  });

  test.each([
    [null, "INVALID_BODY"],
    [[], "INVALID_BODY"],
    [{}, "EMPTY_BODY"],
    [{ other: 1 }, "UNKNOWN_FIELD"],
    [{ enabled: "true" }, "INVALID_ENABLED"],
    [{ graceSeconds: 121 }, "INVALID_GRACE_SECONDS"],
    [{ graceSeconds: 1.5 }, "INVALID_GRACE_SECONDS"],
    [{ defaultImageSeconds: 2 }, "INVALID_DEFAULT_IMAGE_SECONDS"],
    [{ defaultImageSeconds: "12" }, "INVALID_DEFAULT_IMAGE_SECONDS"]
  ])("rejects %p with %s", (input, code) => {
    const result = validateScreenContentConfig(input);
    expect(result.ok).toBe(false);
    expect(result.code).toBe(code);
    expect(typeof result.error).toBe("string");
  });
});

describe("storedFileName", () => {
  test("uses the first 32 lowercase hex chars and the extension", () => {
    const name = storedFileName(SHA, "mp4");
    expect(name).toBe("abcdef0123456789abcdef0123456789.mp4");
    expect(STORED_FILE_NAME_PATTERN.test(name)).toBe(true);
  });

  test("rejects invalid hashes and extensions", () => {
    expect(() => storedFileName("abc", "mp4")).toThrow(TypeError);
    expect(() => storedFileName(SHA, "gif")).toThrow(TypeError);
    expect(() => storedFileName(SHA, "../mp4")).toThrow(TypeError);
  });

  test("pattern rejects traversal and unexpected names", () => {
    for (const name of [
      "../etc/passwd",
      "abcdef0123456789abcdef0123456789.MP4",
      "abcdef0123456789abcdef012345678.mp4",
      "abcdef0123456789abcdef0123456789.mp4/",
      "abcdef0123456789abcdef0123456789.gif"
    ]) {
      expect(STORED_FILE_NAME_PATTERN.test(name)).toBe(false);
    }
  });
});

describe("toPlaylistItem / buildPlaylist", () => {
  test("video item", () => {
    expect(toPlaylistItem(row({ id: 7 }), DEFAULT_SCREEN_CONTENT_CONFIG)).toEqual({
      id: 7,
      kind: "video",
      url: "/media/screen/0123456789abcdef0123456789abcdef.mp4",
      durationMs: 30000,
      imageSeconds: null,
      key: "0123456789abcdef0123456789abcdef.mp4"
    });
  });

  test("image item uses its own seconds or the configured default", () => {
    const image = row({ kind: "image", fileName: "ffffffffffffffffffffffffffffffff.png", durationMs: null });
    expect(toPlaylistItem({ ...image, imageSeconds: 5 }, DEFAULT_SCREEN_CONTENT_CONFIG).imageSeconds).toBe(5);
    expect(toPlaylistItem(image, { ...DEFAULT_SCREEN_CONTENT_CONFIG, defaultImageSeconds: 20 })).toMatchObject({
      imageSeconds: 20,
      durationMs: null
    });
  });

  test("keeps only active rows, ordered by sortOrder then id", () => {
    const rows = [
      row({ id: 4, sortOrder: 2 }),
      row({ id: 3, sortOrder: 1 }),
      row({ id: 2, sortOrder: 1 }),
      row({ id: 1, sortOrder: 0, active: false }),
      row({ id: 9, sortOrder: 0, kind: "audio" })
    ];
    const playlist = buildPlaylist(rows, { enabled: true, graceSeconds: 15, defaultImageSeconds: 12 });
    expect(playlist.config).toEqual({ enabled: true, graceSeconds: 15 });
    expect(playlist.items.map((item) => item.id)).toEqual([2, 3, 4]);
    expect(rows.map((r) => r.id)).toEqual([4, 3, 2, 1, 9]);
  });

  test("disabled feature returns no items", () => {
    const playlist = buildPlaylist([row({})], { ...DEFAULT_SCREEN_CONTENT_CONFIG, enabled: false });
    expect(playlist).toEqual({ config: { enabled: false, graceSeconds: 10 }, items: [] });
  });
});

describe("validateItemPatch", () => {
  test("normalizes the provided fields only", () => {
    expect(validateItemPatch({ title: "  Lavado de manos  " })).toEqual({ ok: true, value: { title: "Lavado de manos" } });
    expect(validateItemPatch({ active: true, imageSeconds: null })).toEqual({
      ok: true,
      value: { active: true, imageSeconds: null }
    });
    expect(validateItemPatch({ imageSeconds: 3 }).ok).toBe(true);
    expect(validateItemPatch({ imageSeconds: 120 }).ok).toBe(true);
    expect(validateItemPatch({ title: "x".repeat(120) }).ok).toBe(true);
  });

  test.each([
    [undefined, "INVALID_BODY"],
    [{}, "EMPTY_BODY"],
    [{ fileName: "x.mp4" }, "UNKNOWN_FIELD"],
    [{ sortOrder: 1 }, "UNKNOWN_FIELD"],
    [{ title: "   " }, "INVALID_TITLE"],
    [{ title: "x".repeat(121) }, "INVALID_TITLE"],
    [{ title: 5 }, "INVALID_TITLE"],
    [{ active: "false" }, "INVALID_ACTIVE"],
    [{ imageSeconds: 2 }, "INVALID_IMAGE_SECONDS"],
    [{ imageSeconds: 121 }, "INVALID_IMAGE_SECONDS"],
    [{ imageSeconds: 4.5 }, "INVALID_IMAGE_SECONDS"]
  ])("rejects %p with %s", (input, code) => {
    const result = validateItemPatch(input);
    expect(result.ok).toBe(false);
    expect(result.code).toBe(code);
  });
});

describe("normalizeOrder", () => {
  test("maps the requested order to 0-based sortOrder", () => {
    expect(normalizeOrder([1, 2, 3], [3, 1, 2])).toEqual({
      ok: true,
      value: [
        { id: 3, sortOrder: 0 },
        { id: 1, sortOrder: 1 },
        { id: 2, sortOrder: 2 }
      ]
    });
    expect(normalizeOrder([], [])).toEqual({ ok: true, value: [] });
  });

  test.each([
    [[1, 2, 3], [1, 2], "STALE_LIST"],
    [[1, 2], [1, 2, 3], "STALE_LIST"],
    [[1, 2, 3], [1, 2, 4], "STALE_LIST"],
    [[1, 2, 3], [1, 1, 2, 3], "DUPLICATE_ID"],
    [[1, 2], [1, "2"], "INVALID_ID"],
    [[1, 2], null, "INVALID_BODY"]
  ])("current %p, requested %p -> %s", (current, requested, code) => {
    const result = normalizeOrder(current, requested);
    expect(result.ok).toBe(false);
    expect(result.code).toBe(code);
  });
});
