import { constants } from "node:fs";
import { open } from "node:fs/promises";

const emptyProbe = () => ({
  videoCodec: null,
  audioCodec: null,
  hasMoov: false,
  moovBeforeMdat: false,
  durationMs: null
});

/** Read only headers and the fixed metadata fields needed for the probe. */
export async function probeMp4(filePath) {
  try {
    const file = await open(filePath, constants.O_RDONLY | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || !Number.isSafeInteger(stat.size)) return emptyProbe();
      return await inspectBoxes(file, stat.size);
    } finally {
      await file.close();
    }
  } catch {
    return emptyProbe();
  }
}

async function inspectBoxes(file, fileSize) {
  // Bound metadata work even for files consisting entirely of tiny boxes.
  let remainingBoxes = 100_000;
  async function read(position, length, limit) {
    if (length > limit - position) throw new Error("Truncated MP4 metadata");
    const bytes = Buffer.alloc(length);
    const { bytesRead } = await file.read(bytes, 0, length, position);
    if (bytesRead !== length) throw new Error("Truncated MP4 read");
    return bytes;
  }

  async function* boxes(start, end) {
    for (let offset = start; offset < end;) {
      if (--remainingBoxes < 0) throw new Error("MP4 metadata exceeds box limit");
      const header = await read(offset, 8, end);
      const size32 = header.readUInt32BE(0);
      const type = header.toString("latin1", 4, 8);
      let headerSize = 8;
      let size = size32 === 0 ? fileSize - offset : size32;
      if (size32 === 1) {
        const extended = await read(offset + 8, 8, end);
        size = Number(extended.readBigUInt64BE());
        headerSize += 8;
      }
      if (type === "uuid") headerSize += 16;
      if (size < headerSize || size > end - offset) throw new Error("Invalid MP4 box size");
      yield { type, start: offset, data: offset + headerSize, end: offset + size };
      offset += size;
    }
  }

  async function movieDuration({ data, end }) {
    const version = (await read(data, 1, end))[0];
    if (version !== 0 && version !== 1) return null;
    const fields = await read(data + (version === 0 ? 12 : 20), version === 0 ? 8 : 12, end);
    const scale = fields.readUInt32BE(0);
    const duration = version === 0 ? BigInt(fields.readUInt32BE(4)) : fields.readBigUInt64BE(4);
    const unknown = version === 0 ? 0xffffffffn : 0xffffffffffffffffn;
    if (scale === 0 || duration === unknown) return null;
    const divisor = BigInt(scale);
    const ms = Number((duration * 1000n + divisor / 2n) / divisor);
    return Number.isSafeInteger(ms) ? ms : null;
  }

  async function sampleCodec({ data, end }) {
    const header = await read(data, 8, end);
    const total = header.readUInt32BE(4);
    let count = 0;
    let codec = null;
    for await (const entry of boxes(data + 8, end)) {
      if (++count > total || entry.end - entry.data < 8 || (codec !== null && codec !== entry.type)) {
        throw new Error("Invalid or mixed MP4 sample descriptions");
      }
      codec = entry.type;
    }
    if (count !== total) throw new Error("Truncated MP4 sample descriptions");
    return codec;
  }

  async function findSampleCodec({ data, end }, chain) {
    let found;
    for await (const box of boxes(data, end)) {
      if (box.type !== chain[0]) continue;
      if (found) throw new Error("Duplicate MP4 sample table box");
      found = box;
    }
    if (!found) return null;
    return chain.length === 1 ? sampleCodec(found) : findSampleCodec(found, chain.slice(1));
  }

  async function inspectTrack(track, probe) {
    let media;
    for await (const box of boxes(track.data, track.end)) {
      if (box.type !== "mdia") continue;
      if (media) throw new Error("Duplicate MP4 media box");
      media = box;
    }
    if (!media) throw new Error("Missing MP4 media box");

    let handler;
    for await (const box of boxes(media.data, media.end)) {
      if (box.type !== "hdlr") continue;
      if (handler !== undefined) throw new Error("Duplicate MP4 track handler");
      handler = (await read(box.data + 8, 4, box.end)).toString("latin1");
    }
    if (handler === undefined) throw new Error("Missing MP4 track handler");
    const field = handler === "vide" ? "videoCodec" : handler === "soun" ? "audioCodec" : null;
    if (!field) return;
    const codec = await findSampleCodec(media, ["minf", "stbl", "stsd"]);
    if (codec === null || (probe[field] !== null && probe[field] !== codec)) {
      throw new Error("Missing or mixed MP4 track codecs");
    }
    probe[field] = codec;
  }

  const probe = emptyProbe();
  let moovOffset;
  let mdatOffset;
  for await (const box of boxes(0, fileSize)) {
    if (box.type === "mdat") mdatOffset ??= box.start;
    if (box.type !== "moov") continue;
    if (moovOffset !== undefined) return emptyProbe();
    moovOffset = box.start;
    for await (const child of boxes(box.data, box.end)) {
      if (child.type === "mvhd") probe.durationMs = await movieDuration(child);
      if (child.type === "trak") await inspectTrack(child, probe);
    }
  }
  probe.hasMoov = moovOffset !== undefined;
  probe.moovBeforeMdat = probe.hasMoov && mdatOffset !== undefined && moovOffset < mdatOffset;
  return probe;
}

/** Check codec compatibility independently of duration and box ordering. */
export function isSupportedMp4(probe) {
  return (probe?.videoCodec === "avc1" || probe?.videoCodec === "avc3") &&
    (probe.audioCodec === null || probe.audioCodec === undefined || probe.audioCodec === "mp4a");
}
