import { createHash } from "node:crypto";
import { buildPlaylist, parseScreenContentConfig, SCREEN_CONTENT_CONFIG_KEY } from "./contracts.js";

/** Read the public playlist and hash its deterministic JSON representation. */
export async function loadPlaylist(prismaClient) {
  const [state, rows] = await Promise.all([
    prismaClient.systemState.findUnique({
      where: { key: SCREEN_CONTENT_CONFIG_KEY },
      select: { value: true }
    }),
    prismaClient.screenContentItem.findMany({
      where: { active: true },
      select: {
        id: true, kind: true, fileName: true, durationMs: true, imageSeconds: true, sortOrder: true, active: true
      }
    })
  ]);
  const playlist = buildPlaylist(rows, parseScreenContentConfig(state?.value));
  const hash = createHash("sha256").update(JSON.stringify(playlist)).digest("hex").slice(0, 32);
  return { playlist, etag: `"${hash}"` };
}
