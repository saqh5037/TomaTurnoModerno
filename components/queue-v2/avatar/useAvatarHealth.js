import { useEffect, useRef, useState } from "react";

const STORAGE_KEY = "queueV2AvatarDisabled";
const FPS_WINDOW_MS = 3000;
const FPS_THRESHOLD = 24;

/**
 * Detects WebGL support and measures sustained FPS over a 3-second window.
 * Returns { healthy: boolean }.
 * If unhealthy, persists queueV2AvatarDisabled=1 in sessionStorage
 * so the next mount skips the Canvas immediately.
 */
export default function useAvatarHealth() {
  const [healthy, setHealthy] = useState(() => {
    // Fast path: already decided unhealthy in this session
    if (typeof sessionStorage !== "undefined") {
      if (sessionStorage.getItem(STORAGE_KEY) === "1") return false;
    }
    // WebGL check at init time
    if (typeof window === "undefined") return false;
    try {
      const canvas = document.createElement("canvas");
      const ctx =
        canvas.getContext("webgl2") || canvas.getContext("webgl");
      if (!ctx) return false;
    } catch {
      return false;
    }
    return true; // provisional — FPS check runs after mount
  });

  const frameCountRef = useRef(0);
  const startTimeRef = useRef(null);
  const rafRef = useRef(null);
  const measuredRef = useRef(false);

  useEffect(() => {
    if (!healthy || measuredRef.current) return;

    // WebGL sanity re-check (belt + suspenders)
    try {
      const canvas = document.createElement("canvas");
      const ctx =
        canvas.getContext("webgl2") || canvas.getContext("webgl");
      if (!ctx) {
        markUnhealthy();
        return;
      }
    } catch {
      markUnhealthy();
      return;
    }

    // FPS measurement loop
    startTimeRef.current = performance.now();

    function tick() {
      frameCountRef.current++;
      const elapsed = performance.now() - startTimeRef.current;
      if (elapsed >= FPS_WINDOW_MS) {
        measuredRef.current = true;
        const fps = (frameCountRef.current / elapsed) * 1000;
        if (fps < FPS_THRESHOLD) {
          markUnhealthy();
        }
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [healthy]);

  function markUnhealthy() {
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // sessionStorage might be blocked (private browsing edge case)
    }
    setHealthy(false);
  }

  return { healthy };
}
