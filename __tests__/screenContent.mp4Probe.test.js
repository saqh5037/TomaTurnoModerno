import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isSupportedMp4, probeMp4 } from "../lib/screenContent/mp4Probe.js";

let root;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "screen-content-mp4-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function box(type, payload = Buffer.alloc(0), sizeKind = "normal") {
  const header = Buffer.alloc(sizeKind === "extended" ? 16 : 8);
  header.write(type, 4, "ascii");
  if (sizeKind === "extended") {
    header.writeUInt32BE(1, 0);
    header.writeBigUInt64BE(BigInt(header.length + payload.length), 8);
  } else if (sizeKind !== "toEOF") {
    header.writeUInt32BE(header.length + payload.length, 0);
  }
  return Buffer.concat([header, payload]);
}

function movieHeader(version) {
  const payload = Buffer.alloc(version === 0 ? 100 : 112);
  payload[0] = version;
  if (version === 0) {
    payload.writeUInt32BE(1000, 12);
    payload.writeUInt32BE(12345, 16);
  } else {
    payload.writeUInt32BE(1000000, 20);
    payload.writeBigUInt64BE(5000000000n, 24);
  }
  return box("mvhd", payload);
}

function track(type, ...codecs) {
  const handler = Buffer.alloc(24);
  handler.write(type, 8, "ascii");
  const header = Buffer.alloc(8);
  header.writeUInt32BE(codecs.length, 4);
  const entries = codecs.map((codec) => box(codec, Buffer.alloc(8)));
  const table = box("stsd", Buffer.concat([header, ...entries]));
  return box("trak", box("mdia", Buffer.concat([box("hdlr", handler), box("minf", box("stbl", table))])));
}

async function probe(...boxes) {
  const file = path.join(root, "fixture.mp4");
  await writeFile(file, Buffer.concat(boxes));
  return probeMp4(file);
}

const ftyp = box("ftyp", Buffer.from("isom0000"));
const mdat = box("mdat", Buffer.alloc(32));

test("reads fast-start metadata and both track codecs", async () => {
  const moov = box("moov", Buffer.concat([movieHeader(0), track("vide", "avc1"), track("soun", "mp4a")]));
  const result = await probe(ftyp, moov, mdat);
  expect(result).toEqual({
    videoCodec: "avc1", audioCodec: "mp4a", hasMoov: true, moovBeforeMdat: true, durationMs: 12345
  });
  expect(isSupportedMp4(result)).toBe(true);
});

test("reads an extended moov after mdat and version 1 duration beyond 32 bits", async () => {
  const moov = box("moov", Buffer.concat([movieHeader(1), track("vide", "avc3")]), "extended");
  expect(await probe(ftyp, mdat, moov)).toEqual({
    videoCodec: "avc3", audioCodec: null, hasMoov: true, moovBeforeMdat: false, durationMs: 5000000
  });
});

test("accepts mdat extending to end of file", async () => {
  const moov = box("moov", Buffer.concat([movieHeader(0), track("vide", "avc1")]));
  expect(await probe(ftyp, moov, box("mdat", Buffer.alloc(8), "toEOF"))).toMatchObject({
    hasMoov: true, moovBeforeMdat: true
  });
});

test.each([
  ["garbage", Buffer.from("garbage file")],
  ["short extended size", box("moov", Buffer.alloc(0), "extended").subarray(0, 13)],
  ["truncated movie metadata", box("moov", box("mvhd", Buffer.alloc(1)))],
  ["truncated payload after valid metadata", Buffer.concat([box("moov", movieHeader(0)), mdat.subarray(0, 10)])],
  ["mixed sample descriptions", box("moov", track("vide", "avc1", "hev1"))]
])("returns the empty probe for %s", async (_, bytes) => {
  expect(await probe(ftyp, bytes)).toEqual({
    videoCodec: null, audioCodec: null, hasMoov: false, moovBeforeMdat: false, durationMs: null
  });
});

test.each([
  ["avc1", null, true], ["avc3", "mp4a", true], ["avc1", "ac-3", false], ["hev1", "mp4a", false],
  [null, "mp4a", false]
])("codec support: %s with %s", (videoCodec, audioCodec, supported) => {
  expect(isSupportedMp4({ videoCodec, audioCodec })).toBe(supported);
});
