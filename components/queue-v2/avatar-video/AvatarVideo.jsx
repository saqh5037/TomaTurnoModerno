import { useCallback, useEffect, useRef, useState } from "react";
import styles from "../styles/queueV2.module.css";

const IDLE_SRC = "/queue-v2/nurse/idle.mp4";
const TALKING_SRC = "/queue-v2/nurse/talking.mp4";
const POSTER_SRC = "/queue-v2/nurse/nurse-poster.jpg";

/**
 * Photoreal nurse avatar backed by two pre-rendered video loops.
 *
 * Both <video> elements stay mounted and playing at all times; switching
 * between idle and talking is a CSS opacity crossfade driven by
 * `announcer.speaking` (the same seam the old 3D avatar consumed). Pausing
 * one video to play the other would risk a visible gap on kiosk hardware,
 * so we trade a second decode stream (trivial for H.264) for a seamless swap.
 *
 * Kiosk autoplay: muted + playsInline autoplay is always allowed; onCanPlay
 * re-issues play() in case the browser deferred it.
 *
 * If either source fails to load, we fall back to the static portrait so the
 * screen always shows a face (the old AvatarFallback rendered null).
 */
export default function AvatarVideo({ announcer }) {
  const { speaking } = announcer;
  const [failed, setFailed] = useState(false);
  const talkingRef = useRef(null);

  // Each announcement restarts the talking loop so the gesture begins
  // naturally instead of mid-phrase.
  useEffect(() => {
    if (speaking && talkingRef.current) {
      try {
        talkingRef.current.currentTime = 0;
      } catch {
        // Seeking can throw before metadata loads; the loop still plays.
      }
    }
  }, [speaking]);

  const ensurePlaying = useCallback((event) => {
    event.currentTarget.play().catch(() => {});
  }, []);

  const handleError = useCallback(() => setFailed(true), []);

  if (failed) {
    return (
      <div className={styles.avatarVideoBox}>
        {/* eslint-disable-next-line @next/next/no-img-element -- error fallback for a small local asset; next/image adds nothing here */}
        <img
          className={styles.avatarVideoMedia}
          src={POSTER_SRC}
          alt="Asistente virtual del laboratorio"
        />
      </div>
    );
  }

  return (
    <div className={styles.avatarVideoBox}>
      <video
        className={styles.avatarVideoMedia}
        src={IDLE_SRC}
        poster={POSTER_SRC}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        onCanPlay={ensurePlaying}
        onError={handleError}
        style={{ opacity: speaking ? 0 : 1 }}
      />
      <video
        ref={talkingRef}
        className={styles.avatarVideoMedia}
        src={TALKING_SRC}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        onCanPlay={ensurePlaying}
        onError={handleError}
        style={{ opacity: speaking ? 1 : 0 }}
      />
    </div>
  );
}
