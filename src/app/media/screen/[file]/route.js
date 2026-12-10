import { constants, createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import { parseRange } from "../../../../../lib/screenContent/range.js";
import { contentTypeForStoredFile, resolveStoredFile } from "../../../../../lib/screenContent/storage.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const notFound = () => new Response(null, { status: 404 });

async function serveMedia(request, { params }, head) {
  const { file } = await params;
  const storedPath = resolveStoredFile(file);
  if (!storedPath) return notFound();
  const contentType = contentTypeForStoredFile(file);
  if (!contentType) return notFound();

  let handle;
  try {
    // Stat and stream the same inode, even if an upload operation moves it to trash.
    handle = await open(storedPath, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (["ENOENT", "ENOTDIR", "ELOOP"].includes(error.code)) return notFound();
    throw error;
  }

  let stream;
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) return notFound();
    const { size } = stat;

    const etag = `"${file}"`;
    const headers = {
      "Accept-Ranges": "bytes",
      "Content-Type": contentType,
      "ETag": etag,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff"
    };
    if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });

    const range = parseRange(request.headers.get("Range"), size);
    if (range.type === "unsatisfiable") {
      headers["Content-Range"] = `bytes */${size}`;
      return new Response(null, { status: 416, headers });
    }

    const partial = range.type === "partial";
    const start = partial ? range.start : 0;
    const end = partial ? range.end : size - 1;
    headers["Content-Length"] = String(end - start + 1);
    if (partial) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    let body = null;
    if (!head && size !== 0) {
      stream = createReadStream(storedPath, { fd: handle, start, end });
      body = Readable.toWeb(stream, { strategy: { size: (chunk) => chunk.byteLength } });
    }
    return new Response(body, { status: partial ? 206 : 200, headers });
  } catch (error) {
    stream?.destroy();
    throw error;
  } finally {
    if (!stream) await handle.close();
  }
}

export function GET(request, context) {
  return serveMedia(request, context, false);
}

export function HEAD(request, context) {
  return serveMedia(request, context, true);
}
