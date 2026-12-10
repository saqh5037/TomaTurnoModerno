/**
 * Pure helpers of the screen-content admin page.
 */
import { SCREEN_CONTENT_LIMITS } from "../lib/screenContent/contracts.js";
import {
  acceptFor,
  canManageScreenContent,
  checkConfigDraft,
  checkTitle,
  configToDraft,
  describeApiError,
  formatBytes,
  formatDuration,
  isConfigDirty,
  mediaUrl,
  moveItem,
  parseImageSeconds,
  precheckFile,
  resolveMimeType,
  titleFromFileName,
  uploadRulesText,
  uploadWarningMessages
} from "../lib/screenContent/adminUi.js";

const MB = 1024 * 1024;
const L = SCREEN_CONTENT_LIMITS;

describe("canManageScreenContent", () => {
  it.each(["admin", "Admin", "Administrador", "ADMINISTRADOR", "supervisor", "Supervisor", " admin "])(
    "allows %s",
    (role) => expect(canManageScreenContent(role)).toBe(true)
  );
  it.each(["Flebotomista", "flebotomista", "recepcion", "", null, undefined, 1])("denies %s", (role) =>
    expect(canManageScreenContent(role)).toBe(false)
  );
});

describe("resolveMimeType", () => {
  it("keeps an allowed browser type, case-insensitive", () => {
    expect(resolveMimeType("a.mp4", "video/mp4")).toBe("video/mp4");
    expect(resolveMimeType("a.PNG", "IMAGE/PNG")).toBe("image/png");
  });
  it("falls back to the extension when the browser gives no type", () => {
    expect(resolveMimeType("foto.JPEG", "")).toBe("image/jpeg");
    expect(resolveMimeType("foto.webp", "application/octet-stream")).toBe("image/webp");
  });
  it("rejects other types even with an allowed extension", () => {
    expect(resolveMimeType("clip.mp4", "video/quicktime")).toBeNull();
    expect(resolveMimeType("doc.pdf", "")).toBeNull();
  });
});

describe("acceptFor", () => {
  it("lists every type, or one kind", () => {
    expect(acceptFor()).toContain("video/mp4");
    expect(acceptFor()).toContain(".jpeg");
    expect(acceptFor("image")).not.toContain("mp4");
    expect(acceptFor("video")).toBe(".mp4,video/mp4");
  });
});

describe("precheckFile", () => {
  it("accepts a video and an image within the shared limits", () => {
    expect(precheckFile({ name: "a.mp4", type: "video/mp4", size: L.videoMaxBytes })).toEqual({
      ok: true,
      mimeType: "video/mp4",
      kind: "video"
    });
    expect(precheckFile({ name: "a.png", type: "image/png", size: 10 }).kind).toBe("image");
  });
  it("rejects oversize files per kind", () => {
    const image = precheckFile({ name: "a.jpg", type: "image/jpeg", size: L.imageMaxBytes + 1 });
    expect(image.ok).toBe(false);
    expect(image.error).toContain("10 MB");
    expect(precheckFile({ name: "a.mp4", type: "video/mp4", size: L.videoMaxBytes + 1 }).ok).toBe(false);
  });
  it("rejects unsupported, empty or missing files", () => {
    expect(precheckFile({ name: "a.mov", type: "video/quicktime", size: 5 }).ok).toBe(false);
    expect(precheckFile({ name: "a.mp4", type: "video/mp4", size: 0 }).ok).toBe(false);
    expect(precheckFile(null).ok).toBe(false);
  });
  it("requires the same kind when replacing", () => {
    expect(precheckFile({ name: "a.png", type: "image/png", size: 5 }, { expectedKind: "video" }).ok).toBe(false);
    expect(precheckFile({ name: "a.mp4", type: "video/mp4", size: 5 }, { expectedKind: "video" }).ok).toBe(true);
  });
  it("never uses technical words in its messages", () => {
    const errors = [
      precheckFile({ name: "a.mov", type: "video/quicktime", size: 5 }).error,
      precheckFile({ name: "a.mp4", type: "video/mp4", size: 200 * MB }).error
    ];
    for (const error of errors) expect(error).not.toMatch(/mime|códec|codec|playlist/i);
  });
});

describe("formatting", () => {
  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1.5 * MB)).toBe("1.5 MB");
    expect(formatBytes(150 * MB)).toBe("150 MB");
    expect(formatBytes(-1)).toBe("—");
  });
  it("formats durations", () => {
    expect(formatDuration(61803)).toBe("1:02");
    expect(formatDuration(5000)).toBe("0:05");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
    expect(formatDuration(null)).toBe("—");
  });
  it("describes the upload rules from the limits", () => {
    expect(uploadRulesText()).toBe(
      "Videos MP4 de hasta 150 MB y 10 minutos. Imágenes JPG, PNG o WebP de hasta 10 MB."
    );
  });
  it("builds the media url", () => {
    expect(mediaUrl({ fileName: "abc.mp4" })).toBe("/media/screen/abc.mp4");
  });
});

describe("titles", () => {
  it("derives a title from the file name", () => {
    expect(titleFromFileName("Lavado de manos.mp4")).toBe("Lavado de manos");
    expect(titleFromFileName(".mp4")).toBe(".mp4");
    expect(titleFromFileName("x".repeat(200) + ".png")).toHaveLength(L.titleMaxLength);
  });
  it("checks edited titles", () => {
    expect(checkTitle("  Hola ")).toEqual({ ok: true, value: "Hola" });
    expect(checkTitle("   ").ok).toBe(false);
    expect(checkTitle("x".repeat(L.titleMaxLength + 1)).ok).toBe(false);
  });
});

describe("seconds inputs", () => {
  it("parses image seconds, empty meaning the general setting", () => {
    expect(parseImageSeconds("")).toEqual({ ok: true, value: null });
    expect(parseImageSeconds(String(L.imageSecondsMin))).toEqual({ ok: true, value: L.imageSecondsMin });
    expect(parseImageSeconds(L.imageSecondsMax + 1).ok).toBe(false);
    expect(parseImageSeconds("4.5").ok).toBe(false);
    expect(parseImageSeconds("-3").ok).toBe(false);
  });
  it("validates the config draft with the shared limits", () => {
    expect(checkConfigDraft({ enabled: true, graceSeconds: "0", defaultImageSeconds: "12" })).toEqual({
      ok: true,
      value: { enabled: true, graceSeconds: 0, defaultImageSeconds: 12 }
    });
    const bad = checkConfigDraft({
      enabled: false,
      graceSeconds: String(L.graceSecondsMax + 1),
      defaultImageSeconds: ""
    });
    expect(bad.ok).toBe(false);
    expect(Object.keys(bad.errors).sort()).toEqual(["defaultImageSeconds", "graceSeconds"]);
  });
  it("detects unsaved config changes", () => {
    const config = { enabled: true, graceSeconds: 10, defaultImageSeconds: 12 };
    const draft = configToDraft(config);
    expect(isConfigDirty(draft, config)).toBe(false);
    expect(isConfigDirty({ ...draft, graceSeconds: " 10 " }, config)).toBe(false);
    expect(isConfigDirty({ ...draft, enabled: false }, config)).toBe(true);
    expect(isConfigDirty({ ...draft, defaultImageSeconds: "15" }, config)).toBe(true);
  });
});

describe("moveItem", () => {
  const list = ["a", "b", "c"];
  it("moves up and down without mutating the input", () => {
    expect(moveItem(list, 1, 0)).toEqual(["b", "a", "c"]);
    expect(moveItem(list, 0, 2)).toEqual(["b", "c", "a"]);
    expect(list).toEqual(["a", "b", "c"]);
  });
  it("returns the same array for invalid moves", () => {
    expect(moveItem(list, 0, -1)).toBe(list);
    expect(moveItem(list, 2, 3)).toBe(list);
    expect(moveItem(list, 1, 1)).toBe(list);
  });
});

describe("messages", () => {
  it("translates the slow-start warning into a calm note", () => {
    expect(uploadWarningMessages(["NOT_FAST_START", "OTHER"])).toEqual([
      "El video puede tardar un poco más en empezar en la pantalla. Se va a mostrar sin problema."
    ]);
    expect(uploadWarningMessages(undefined)).toEqual([]);
  });
  it("maps error codes to plain language", () => {
    expect(describeApiError({ status: 415, code: "UNSUPPORTED_CODEC", error: "H.264 y AAC" })).not.toMatch(
      /códec|codec|AAC/i
    );
    expect(describeApiError({ status: 409, code: "STALE_LIST" })).toMatch(/lista cambió/);
    expect(describeApiError({ status: 413 })).toMatch(/demasiado grande/);
    expect(describeApiError({ status: 403 })).toMatch(/permiso/);
    expect(describeApiError({ status: 401 })).toMatch(/sesión/);
  });
  it("uses the server message for other client errors, a generic one for server errors", () => {
    expect(describeApiError({ status: 400, code: "INVALID_TITLE", error: "El título es obligatorio" })).toBe(
      "El título es obligatorio"
    );
    expect(describeApiError({ status: 500, error: "boom" })).toMatch(/No se pudo completar/);
    expect(describeApiError(undefined)).toMatch(/No se pudo completar/);
  });
});
