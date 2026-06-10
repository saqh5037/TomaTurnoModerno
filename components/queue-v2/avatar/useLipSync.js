/**
 * useLipSync — frame-time lip-sync driver for the 3D avatar.
 *
 * This is NOT a React hook. It's a plain factory (`createLipSyncDriver`) whose
 * methods are called from inside AvatarModel's `useFrame`. Keeping it out of
 * React avoids re-renders on every audio frame.
 *
 * Two timing sources:
 *
 *   1. ElevenLabs ("elevenlabs"): we have per-character alignment, so we read
 *      `audio.currentTime`, binary-search the active character, map it through
 *      visemeMap, and shape an attack/decay envelope inside the character's
 *      window so the mouth articulates instead of snapping. ~20% of the next
 *      character's viseme is blended in for cheap co-articulation.
 *
 *   2. Browser ("browser"): no alignment exists, so we pre-compute the viseme
 *      sequence from the announcement TEXT and advance through it at a fixed
 *      rate (~12 visemes/sec) while `speaking` is true, modulating the weight
 *      with a 4–6Hz energy envelope. The mouth then moves plausibly in sync-ish
 *      with whatever the browser voice is doing.
 *
 * sample(now) returns { viseme, weight } where:
 *   - viseme: the active Oculus viseme name (or "viseme_sil")
 *   - weight: 0..1 target influence for that viseme this frame
 */

import {
  graphemeToViseme,
  textToVisemeSequence,
} from "./visemeMap";

const SILENT = { viseme: "viseme_sil", weight: 0 };

/** Visemes per second for the browser pseudo-sequence path. */
const BROWSER_VISEMES_PER_SEC = 12;

/** Co-articulation: fraction of the *next* viseme blended into the current one. */
const COARTICULATION = 0.2;

/**
 * Attack/decay envelope inside a character window.
 * Ramps 0→1 over the first `attack` fraction, holds, then 1→0 over the last
 * `decay` fraction. Keeps a floor so adjacent identical visemes don't fully
 * close the mouth between them.
 */
function articulationEnvelope(progress, floor = 0.55) {
  const attack = 0.35;
  const decay = 0.35;
  let env;
  if (progress < attack) {
    env = progress / attack;
  } else if (progress > 1 - decay) {
    env = (1 - progress) / decay;
  } else {
    env = 1;
  }
  return floor + (1 - floor) * Math.max(0, Math.min(1, env));
}

/**
 * Binary-search the alignment arrays for the character active at time `t`.
 * Returns the index whose [start, end) window contains `t`, or the nearest
 * preceding index. -1 if `t` is before the first character.
 */
function findActiveCharIndex(starts, ends, t) {
  const n = starts.length;
  if (n === 0) return -1;
  if (t < starts[0]) return -1;
  if (t >= ends[n - 1]) return n - 1;

  let lo = 0;
  let hi = n - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid] <= t) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

export function createLipSyncDriver() {
  // Active source state.
  let engine = null; // 'elevenlabs' | 'browser' | null
  let audio = null; // HTMLAudioElement (elevenlabs)
  let alignment = null; // { characters, character_start_times_seconds, character_end_times_seconds }
  let text = ""; // raw announcement text
  let browserSeq = []; // pre-computed viseme sequence (browser path)
  let browserStart = 0; // performance.now() when browser speaking began (ms)

  /** Resolve viseme + co-articulated weight for a char index in alignment. */
  function visemeFromAlignment(chars, i, t, starts, ends) {
    const char = chars[i];
    let viseme = graphemeToViseme(char, chars[i + 1], chars[i - 1]);

    // Digraph tail / silent h → fall back to the previous emitted viseme so the
    // mouth holds the shape rather than blinking to silence mid-word.
    if (viseme === null) {
      viseme = graphemeToViseme(chars[i - 1], chars[i], chars[i - 2]) || "viseme_sil";
    }

    const start = starts[i];
    const end = ends[i];
    const dur = Math.max(1e-3, end - start);
    const progress = (t - start) / dur;
    let weight = articulationEnvelope(progress);

    // Co-articulation: near the end of this char, lean toward the next viseme.
    // We don't change the returned viseme (single channel) but soften weight so
    // the lerp toward the upcoming shape feels smoother.
    if (progress > 1 - COARTICULATION && i + 1 < chars.length) {
      const nextV = graphemeToViseme(chars[i + 1], chars[i + 2], chars[i]);
      if (nextV && nextV !== viseme) {
        weight *= 1 - COARTICULATION * 0.5;
      }
    }

    if (viseme === "viseme_sil") return { viseme: "viseme_sil", weight: 0 };
    return { viseme, weight };
  }

  return {
    /**
     * Point the driver at a new announcement.
     * @param {{ engine: string, audio?: HTMLAudioElement, alignment?: object, text?: string }} source
     */
    setSource(source) {
      engine = source?.engine || null;
      audio = source?.audio || null;
      alignment = source?.alignment || null;
      text = source?.text || "";

      if (engine === "browser") {
        browserSeq = textToVisemeSequence(text);
        browserStart = typeof performance !== "undefined" ? performance.now() : Date.now();
      } else {
        browserSeq = [];
      }
    },

    /** Drop the current source — mouth returns to rest. */
    clear() {
      engine = null;
      audio = null;
      alignment = null;
      text = "";
      browserSeq = [];
    },

    /**
     * Sample the mouth target for this frame.
     * @param {number} now performance.now()-style timestamp in ms (frame time)
     * @returns {{ viseme: string, weight: number }}
     */
    sample(now) {
      // ── ElevenLabs: precise alignment ──────────────────────────────────────
      if (
        engine === "elevenlabs" &&
        audio &&
        alignment &&
        Array.isArray(alignment.characters) &&
        Array.isArray(alignment.character_start_times_seconds) &&
        Array.isArray(alignment.character_end_times_seconds)
      ) {
        // If the audio finished or hasn't started, rest.
        if (audio.ended || audio.paused) return SILENT;

        const t = audio.currentTime;
        const chars = alignment.characters;
        const starts = alignment.character_start_times_seconds;
        const ends = alignment.character_end_times_seconds;

        const i = findActiveCharIndex(starts, ends, t);
        if (i < 0) return SILENT;
        return visemeFromAlignment(chars, i, t, starts, ends);
      }

      // ── Browser: pseudo-sequence at fixed rate + energy envelope ───────────
      if (engine === "browser" && browserSeq.length > 0) {
        const elapsedSec = (now - browserStart) / 1000;
        const idx = Math.floor(elapsedSec * BROWSER_VISEMES_PER_SEC);

        // Past the end of the sequence: hold silence (speaking flag will clear us).
        if (idx >= browserSeq.length) return SILENT;

        const viseme = browserSeq[idx];
        if (viseme === "viseme_sil") return SILENT;

        // 4–6Hz energy envelope so the mouth pulses with speech-like rhythm.
        const energy =
          0.55 +
          0.3 * Math.abs(Math.sin(elapsedSec * Math.PI * 2 * 5)) +
          0.15 * Math.abs(Math.sin(elapsedSec * Math.PI * 2 * 4.3 + 0.7));
        return { viseme, weight: Math.min(1, energy) };
      }

      return SILENT;
    },

    /** Introspection helper (tests / debug). */
    getEngine() {
      return engine;
    },
  };
}
