import { useEffect, useRef } from "react";
import {
  PLAYLIST_FETCH_TIMEOUT_MS,
  PLAYLIST_POLL_MS,
  PLAYLIST_URL,
  createFailureStreak,
  interpretPlaylistResponse,
} from "../content/playlistSync";

/**
 * Poll the screen-content playlist (first fetch on mount, then every
 * `intervalMs`). Sends If-None-Match, treats 304 as "no change" and calls
 * `onPlaylist({ enabled, graceMs, items })` only when the payload changed.
 *
 * Failures (network, timeout, 5xx, bad JSON) keep the last good playlist and
 * stay silent: one console warning per failure streak, never a throw, and no
 * link to the queue polling counters that drive the kiosk reload.
 */
export function useScreenPlaylist({
  onPlaylist,
  enabled = true,
  url = PLAYLIST_URL,
  intervalMs = PLAYLIST_POLL_MS,
  timeoutMs = PLAYLIST_FETCH_TIMEOUT_MS,
} = {}) {
  const onPlaylistRef = useRef(onPlaylist);
  onPlaylistRef.current = onPlaylist;

  useEffect(() => {
    if (!enabled) return undefined;

    let stopped = false;
    let timer = null;
    let controller = null;
    let etag = null;
    let signature = null;
    const streak = createFailureStreak();

    const fetchOnce = async () => {
      controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(url, {
          headers: etag ? { "If-None-Match": etag } : {},
          cache: "no-store",
          signal: controller.signal,
        });
        const body = response.status === 200 ? await response.json() : undefined;
        return { status: response.status, body, etag: response.headers.get("ETag") };
      } catch {
        return { status: 0 };
      } finally {
        clearTimeout(abortTimer);
      }
    };

    const poll = async () => {
      const result = await fetchOnce();
      if (stopped) return;

      const outcome = interpretPlaylistResponse(result, signature);
      if (outcome.kind === "failed") {
        if (streak.fail()) {
          console.warn(
            `[QueueV2] Screen content playlist unavailable (status ${result.status}), keeping the last good list`
          );
        }
        return;
      }

      streak.succeed();
      if (result.status === 200) etag = result.etag || null;
      if (outcome.kind !== "changed") return;

      signature = outcome.signature;
      try {
        onPlaylistRef.current?.(outcome.payload);
      } catch (error) {
        console.error("[QueueV2] Screen content playlist consumer failed:", error);
      }
    };

    const loop = async () => {
      try {
        await poll();
      } catch {
        // poll never throws by construction; this only keeps the loop alive.
      }
      if (!stopped) timer = setTimeout(loop, intervalMs);
    };
    loop();

    return () => {
      stopped = true;
      clearTimeout(timer);
      if (controller) controller.abort();
    };
  }, [enabled, url, intervalMs, timeoutMs]);
}
