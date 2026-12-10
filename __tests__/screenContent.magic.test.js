import { sniffMediaType } from "../lib/screenContent/magic.js";

function head(prefix) {
  const bytes = Buffer.alloc(16);
  Buffer.from(prefix).copy(bytes);
  return bytes;
}

test.each(["isom", "iso2", "mp41", "mp42", "avc1", "M4V ", "MSNV", "dash"])("recognizes MP4 brand %s", (brand) => {
  expect(sniffMediaType(head("....ftyp" + brand))).toBe("video/mp4");
});

test.each([
  [[0xff, 0xd8, 0xff], "image/jpeg"],
  [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "image/png"],
  ["RIFF....WEBP", "image/webp"]
])("recognizes %s in a Uint8Array", (prefix, type) => {
  expect(sniffMediaType(new Uint8Array(head(prefix)))).toBe(type);
});

test("rejects unknown signatures, other MP4 major brands and short buffers", () => {
  expect(sniffMediaType(head("....ftypqt  isom"))).toBeNull();
  expect(sniffMediaType(head("RIFF....WAVE"))).toBeNull();
  expect(sniffMediaType(Buffer.from("RIFF....WEBP"))).toBeNull();
  expect(sniffMediaType(Buffer.alloc(0))).toBeNull();
});
