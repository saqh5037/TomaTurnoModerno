import { createHash, randomUUID } from "node:crypto";
import { link, lstat, readdir, rename, unlink } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { SCREEN_CONTENT_LIMITS, SCREEN_CONTENT_MEDIA_TYPES, maxBytesFor, storedFileName } from "./contracts.js";
import { ensureMediaDirs, resolveStoredFile } from "./storage.js";
import { sniffMediaType } from "./magic.js";
import { isSupportedMp4, probeMp4 } from "./mp4Probe.js";
import { fail, ok } from "./adminResult.js";

// Upload and replace can be compiled into separate route bundles in one process.
const state = globalThis[Symbol.for("screenContent.uploadState")] ??= { receiving: false, activePath: undefined };
const tooLarge = () => fail("TOO_LARGE", "El archivo supera el tamaño máximo permitido");
const emptyFile = () => fail("EMPTY_FILE", "El archivo está vacío");

async function ignoreMissing(operation) {
  try {
    return await operation();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export function removeIncoming(incomingPath) {
  return ignoreMissing(() => unlink(incomingPath));
}

/** Stream to private staging; hold only a signature prefix and the current stream chunks. */
export async function receiveUpload({ body, declaredType, contentLength, root, signal }) {
  if (state.receiving) return fail("UPLOAD_IN_PROGRESS", "Ya hay una carga en curso");
  const mimeType = declaredType?.toLowerCase();
  if (!Object.hasOwn(SCREEN_CONTENT_MEDIA_TYPES, mimeType)) {
    return fail("UNSUPPORTED_TYPE", "Tipo de archivo no compatible");
  }
  const { kind, ext } = SCREEN_CONTENT_MEDIA_TYPES[mimeType];
  const limit = maxBytesFor(kind);
  if (contentLength != null && Number(contentLength) > limit) return tooLarge();
  if (!body) return emptyFile();

  state.receiving = true;
  let incomingPath;
  let accepted = false;
  try {
    const base = await ensureMediaDirs(root);
    incomingPath = path.join(base, ".incoming", randomUUID());
    state.activePath = incomingPath;

    const hash = createHash("sha256");
    const head = Buffer.alloc(16);
    const overflow = new Error("Upload byte limit exceeded");
    let headSize = 0;
    let sizeBytes = 0;
    const measure = new Transform({
      transform(chunk, encoding, callback) {
        sizeBytes += chunk.length;
        if (sizeBytes > limit) return callback(overflow);
        if (headSize < head.length) headSize += chunk.copy(head, headSize);
        hash.update(chunk);
        callback(null, chunk);
      }
    });

    try {
      await pipeline(
        Readable.fromWeb(body),
        measure,
        createWriteStream(incomingPath, { flags: "wx", mode: 0o640 }),
        { signal }
      );
    } catch (error) {
      if (error === overflow) return tooLarge();
      throw error;
    }

    if (!sizeBytes) return emptyFile();
    if (sniffMediaType(head.subarray(0, headSize)) !== mimeType) {
      return fail("TYPE_MISMATCH", "El archivo no coincide con el tipo declarado");
    }
    let durationMs = null;
    const warnings = [];
    if (kind === "video") {
      const probe = await probeMp4(incomingPath);
      if (!isSupportedMp4(probe)) return fail("UNSUPPORTED_CODEC", "El video debe usar H.264 y, si tiene audio, AAC");
      durationMs = probe.durationMs;
      if (durationMs === null) return fail("UNKNOWN_DURATION", "No se pudo determinar la duración del video");
      if (durationMs > SCREEN_CONTENT_LIMITS.videoMaxDurationMs) {
        return fail("TOO_LONG", "El video supera la duración máxima permitida");
      }
      if (!probe.moovBeforeMdat) warnings.push("NOT_FAST_START");
    }

    signal?.throwIfAborted();
    const sha256 = hash.digest("hex");
    accepted = true;
    return ok({ incomingPath, sha256, sizeBytes, kind, mimeType, fileName: storedFileName(sha256, ext), durationMs, warnings });
  } finally {
    try {
      if (incomingPath && !accepted) await removeIncoming(incomingPath);
    } finally {
      state.activePath = undefined;
      state.receiving = false;
    }
  }
}

/** Atomically give the staged inode a public name without clobbering an existing inode. */
export async function publishIncoming(incomingPath, fileName, root) {
  const destination = resolveStoredFile(fileName, root);
  if (!destination) throw new Error("Invalid stored filename");
  try {
    await link(incomingPath, destination);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    if (!(await lstat(destination)).isFile()) throw error;
  }
  await removeIncoming(incomingPath);
}

export async function discardStored(fileName, root) {
  const base = await ensureMediaDirs(root);
  const source = resolveStoredFile(fileName, base);
  if (!source) throw new Error("Invalid stored filename");

  // A unique, high-resolution timestamp prevents trashing the same hash twice
  // in one millisecond from replacing the first copy.
  const timestamp = `${Date.now()}${process.hrtime.bigint().toString().slice(-6).padStart(6, "0")}`;
  await ignoreMissing(() => rename(source, path.join(base, "trash", `${timestamp}-${fileName}`)));
}

export async function sweepIncoming(root, maxAgeMs = 60 * 60 * 1000) {
  const dir = path.join(await ensureMediaDirs(root), ".incoming");
  const cutoff = Date.now() - maxAgeMs;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(dir, entry.name);
    const stat = await ignoreMissing(() => lstat(file));
    if (file !== state.activePath && stat?.isFile() && stat.mtimeMs < cutoff) await removeIncoming(file);
  }
}
