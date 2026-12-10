import { useEffect } from "react";
import { usePlayback } from "./usePlayback";
import { useScreenPlaylist } from "../hooks/useScreenPlaylist";

/**
 * Screen content wiring for a queue-v2 page: playback machine + playlist
 * polling + audio unlock. The page passes `interruptNow` / `callEnded` to
 * useCallAnnouncer as onCallStart / onCallEnd and `content` to the screen.
 */
export function useScreenContent({ audioEnabled, playlistUrl } = {}) {
  const playback = usePlayback();
  const { audioUnlocked, loadPlaylist } = playback;

  useScreenPlaylist({ onPlaylist: loadPlaylist, url: playlistUrl });

  useEffect(() => {
    if (audioEnabled) audioUnlocked();
  }, [audioEnabled, audioUnlocked]);

  return playback;
}
