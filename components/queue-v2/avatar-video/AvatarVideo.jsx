import { useCallback, useEffect, useRef, useState } from "react";
import styles from "../styles/queueV2.module.css";

// Bump ASSET_VERSION whenever the video files change — the query string
// forces stale kiosk tabs to refetch instead of stalling on cached bytes.
const ASSET_VERSION = 3;
const IDLE_SRC = `/queue-v2/nurse/idle.mp4?v=${ASSET_VERSION}`;
const TALKING_SRC = `/queue-v2/nurse/talking.mp4?v=${ASSET_VERSION}`;
const POSTER_SRC = `/queue-v2/nurse/nurse-poster.jpg?v=${ASSET_VERSION}`;

/** Silences longer than this pause the talking loop (seconds). */
const SPEECH_GAP_S = 0.3;
/** Tolerance around segment edges so the mouth doesn't stutter (seconds). */
const SPEECH_PAD_S = 0.06;

/**
 * Collapse ElevenLabs character timestamps into [start, end] speech segments,
 * splitting wherever the voice goes silent for longer than SPEECH_GAP_S.
 */
function buildSpeechSegments(alignment) {
  const chars = alignment?.characters || [];
  const starts = alignment?.character_start_times_seconds || [];
  const ends = alignment?.character_end_times_seconds || [];
  const segments = [];
  for (let i = 0; i < chars.length; i++) {
    if (!chars[i] || !chars[i].trim()) continue;
    const s = starts[i];
    const e = ends[i];
    if (typeof s !== "number" || typeof e !== "number") continue;
    const last = segments[segments.length - 1];
    if (last && s - last[1] < SPEECH_GAP_S) {
      last[1] = Math.max(last[1], e);
    } else {
      segments.push([s, e]);
    }
  }
  return segments;
}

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

  // Speech-pause sync: with ElevenLabs we know exactly when the voice is
  // talking (character timestamps), so the talking loop only moves while the
  // voice does — it freezes during silences between phrases. With browser
  // TTS there is no timing data, so the loop just plays for the whole
  // announcement. Outside of speaking, both videos keep playing (hidden by
  // opacity) so the crossfade is always gapless.
  useEffect(() => {
    const video = talkingRef.current;
    if (!video) return undefined;

    const resume = () => video.play().catch(() => {});

    if (!speaking) {
      resume();
      return undefined;
    }

    // Each announcement restarts the talking loop so the gesture begins
    // naturally instead of mid-phrase.
    try {
      video.currentTime = 0;
    } catch {
      // Seeking can throw before metadata loads; the loop still plays.
    }

    const { engine, audio, alignment } = announcer.ttsResult || {};
    if (engine !== "elevenlabs" || !audio || !alignment) {
      resume();
      return undefined;
    }

    const segments = buildSpeechSegments(alignment);
    if (!segments.length) {
      resume();
      return undefined;
    }

    let raf;
    const tick = () => {
      const t = audio.currentTime;
      const inSpeech = segments.some(
        ([s, e]) => t >= s - SPEECH_PAD_S && t <= e + SPEECH_PAD_S
      );
      if (inSpeech && video.paused) {
        video.play().catch(() => {});
      } else if (!inSpeech && !video.paused) {
        video.pause();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      resume();
    };
  }, [speaking, announcer.ttsResult]);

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
