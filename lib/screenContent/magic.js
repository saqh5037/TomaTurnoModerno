const MP4_BRANDS = new Set(["isom", "iso2", "mp41", "mp42", "avc1", "M4V ", "MSNV", "dash"]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Identify a media signature from the first 16 bytes; this is not format validation. */
export function sniffMediaType(headBytes) {
  if (headBytes.length < 16) return null;
  const head = Buffer.from(headBytes.subarray(0, 16));
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (head.subarray(0, 8).equals(PNG_SIGNATURE)) return "image/png";
  if (head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP") {
    return "image/webp";
  }
  if (head.toString("latin1", 4, 8) === "ftyp" && MP4_BRANDS.has(head.toString("latin1", 8, 12))) {
    return "video/mp4";
  }
  return null;
}
