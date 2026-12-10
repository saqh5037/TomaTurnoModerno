import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { discardStored, publishIncoming, receiveUpload, sweepIncoming } from "../lib/screenContent/uploadPipeline.js";
import { maxBytesFor } from "../lib/screenContent/contracts.js";

const png = Buffer.from("89504e470d0a1a0a0000000000000000", "hex");
const jpeg = Buffer.from("ffd8ff00000000000000000000000000", "hex");
const webp = Buffer.from("RIFF0000WEBP0000");
let root;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "screen-upload-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function box(type, ...parts) {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(header.length + parts.reduce((size, bytes) => size + bytes.length, 0));
  header.write(type, 4, "ascii");
  return Buffer.concat([header, ...parts]);
}

function mp4({ codec = "avc1", duration = 5000, fast = true, scale = 1000 } = {}) {
  const mvhd = Buffer.alloc(20);
  mvhd.writeUInt32BE(scale, 12);
  mvhd.writeUInt32BE(duration, 16);
  const handler = Buffer.alloc(12);
  handler.write("vide", 8);
  const entries = Buffer.alloc(8);
  entries.writeUInt32BE(1, 4);
  const stsd = box("stsd", entries, box(codec, Buffer.alloc(8)));
  const trak = box("trak", box("mdia", box("hdlr", handler), box("minf", box("stbl", stsd))));
  const moov = box("moov", box("mvhd", mvhd), trak);
  const ftyp = box("ftyp", Buffer.from("isom0000"));
  const mdat = box("mdat", Buffer.alloc(32));
  return Buffer.concat(fast ? [ftyp, moov, mdat] : [ftyp, mdat, moov]);
}

function bodyFrom(bytes) {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.subarray(0, 7));
      controller.enqueue(bytes.subarray(7));
      controller.close();
    }
  });
}

const incoming = () => readdir(path.join(root, ".incoming"));
const receive = (bytes, declaredType = "image/png") => receiveUpload({ body: bodyFrom(bytes), declaredType, root });

test.each([
  ["image/png", "png", png],
  ["image/jpeg", "jpg", jpeg],
  ["image/webp", "webp", webp],
  ["video/mp4", "mp4", mp4()]
])("streams %s and generates the correct hash and filename", async (mimeType, ext, bytes) => {
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const result = await receive(bytes, mimeType);
  expect(result).toMatchObject({
    ok: true,
    value: {
      mimeType, sha256, fileName: `${sha256.slice(0, 32)}.${ext}`, sizeBytes: bytes.length,
      kind: ext === "mp4" ? "video" : "image", durationMs: ext === "mp4" ? 5000 : null, warnings: []
    }
  });
  expect(await readFile(result.value.incomingPath)).toEqual(bytes);
});

test.each([
  [jpeg, "image/png", "TYPE_MISMATCH"],
  [Buffer.alloc(0), "image/png", "EMPTY_FILE"],
  [mp4({ codec: "hev1" }), "video/mp4", "UNSUPPORTED_CODEC"],
  [mp4({ duration: 600001 }), "video/mp4", "TOO_LONG"],
  [mp4({ scale: 0 }), "video/mp4", "UNKNOWN_DURATION"]
])("rejects invalid media and cleans staging (%#)", async (bytes, type, code) => {
  expect(await receive(bytes, type)).toMatchObject({ ok: false, code });
  expect(await incoming()).toEqual([]);
});

test("rejects unsupported type and declared oversize without acquiring a reader", async () => {
  const body = { getReader: jest.fn() };
  const args = { body, root, contentLength: String(maxBytesFor("image") + 1) };
  for (const declaredType of ["image/gif", "__proto__", "constructor"]) {
    expect(await receiveUpload({ ...args, declaredType })).toMatchObject({ code: "UNSUPPORTED_TYPE" });
  }
  expect(await receiveUpload({ ...args, declaredType: "image/png" })).toMatchObject({ code: "TOO_LARGE" });
  expect(body.getReader).not.toHaveBeenCalled();
  expect(await readdir(root)).toEqual([]);
});

test("aborts an oversized stream and removes the partial file", async () => {
  const chunk = Buffer.alloc(1024 * 1024);
  const cancel = jest.fn();
  const body = new ReadableStream({ pull: (controller) => controller.enqueue(chunk), cancel });
  expect(await receiveUpload({ body, declaredType: "image/png", contentLength: 1, root }))
    .toMatchObject({ code: "TOO_LARGE" });
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(await incoming()).toEqual([]);
});

test("blocks a second stream and releases the guard after a mid-stream failure", async () => {
  let failStream;
  let start;
  const started = new Promise((resolve) => { start = resolve; });
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(png);
      failStream = () => controller.error(new Error("Disconnected"));
    },
    pull() { start(); }
  });
  const first = receiveUpload({ body, declaredType: "image/png", root });
  await started;
  expect(await receive(png)).toMatchObject({ code: "UPLOAD_IN_PROGRESS" });
  failStream();
  await expect(first).rejects.toThrow("Disconnected");
  expect(await incoming()).toEqual([]);
  expect(await receive(png)).toMatchObject({ ok: true });
});

test("cleans up when the request is aborted", async () => {
  const abort = new AbortController();
  let start;
  const started = new Promise((resolve) => { start = resolve; });
  const body = new ReadableStream({ start: (ctrl) => ctrl.enqueue(png), pull: () => start() });
  const result = receiveUpload({ body, declaredType: "image/png", root, signal: abort.signal });
  await started;
  abort.abort();
  await expect(result).rejects.toMatchObject({ name: "AbortError" });
  expect(await incoming()).toEqual([]);
});

test("accepts a late moov with a warning", async () => {
  expect(await receive(mp4({ fast: false }), "video/mp4")).toMatchObject({
    ok: true, value: { warnings: ["NOT_FAST_START"] }
  });
});

test("publishes without overwriting and moves the published file to trash", async () => {
  const { value: first } = await receive(png);
  await publishIncoming(first.incomingPath, first.fileName, root);
  const { value: second } = await receive(png);
  await writeFile(second.incomingPath, "must not clobber");
  await publishIncoming(second.incomingPath, second.fileName, root);
  const destination = path.join(root, first.fileName);
  expect(await readFile(destination)).toEqual(png);
  expect(await incoming()).toEqual([]);
  await discardStored(first.fileName, root);
  await expect(readFile(destination)).rejects.toMatchObject({ code: "ENOENT" });
  const [trashed] = await readdir(path.join(root, "trash"));
  expect(trashed).toMatch(new RegExp(`^\\d+-${first.fileName}$`));
  expect(await readFile(path.join(root, "trash", trashed))).toEqual(png);
});

test("sweeps stale staging files only", async () => {
  const { value: stale } = await receive(png);
  const past = new Date(Date.now() - 2 * 60 * 60 * 1000);
  await utimes(stale.incomingPath, past, past);
  const { value: fresh } = await receive(png);
  await sweepIncoming(root);
  expect(await incoming()).toEqual([path.basename(fresh.incomingPath)]);
});
