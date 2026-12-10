import prisma from "../../../../../lib/prisma.js";
import { loadPlaylist } from "../../../../../lib/screenContent/playlistRepo.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { playlist, etag } = await loadPlaylist(prisma);
    const headers = { "ETag": etag, "Cache-Control": "no-cache" };
    if (request.headers.get("If-None-Match") === etag) {
      return new Response(null, { status: 304, headers });
    }
    return Response.json({ success: true, data: playlist }, { headers });
  } catch (error) {
    console.error("[Screen Content Playlist] Error:", error);
    return Response.json(
      { success: false, error: "Error al obtener la lista de reproducción" },
      { status: 500, headers: { "Cache-Control": "no-cache" } }
    );
  }
}
