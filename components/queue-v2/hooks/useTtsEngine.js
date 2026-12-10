/**
 * useTtsEngine — hybrid TTS engine for queue-v2.
 *
 * Priority chain:
 *   1. ElevenLabs via /api/tts/announce (high-quality, alignment data for lip-sync)
 *   2. Browser speechSynthesis as fallback (same voice-picker as useCallAnnouncer)
 *
 * Exports:
 *   speak(text)  → Promise<{ engine, audio?, alignment? }>
 *   speakAndWait(text, { onStart?, onEnd? })  → Promise<{ engine, audio?, alignment? }>
 *
 * Phase-4 avatar contract:
 *   The resolved value of speakAndWait includes:
 *     { engine: 'elevenlabs', audio: HTMLAudioElement, alignment: { characters[], character_start_times_seconds[], character_end_times_seconds[] } }
 *   The avatar should consume `audio` (for timing) and `alignment` (for phoneme mapping).
 *   When engine === 'browser', audio and alignment are undefined — avatar can fall back to
 *   a generic speaking animation triggered by `onStart`/`onEnd`.
 */

/** How long to suppress ElevenLabs retries after a failure (ms). */
const EL_BACKOFF_MS = 60_000;

/** Max time we allow the /api/tts/announce fetch before aborting and falling back (ms). */
const EL_FETCH_TIMEOUT_MS = 4_000;

// Module-level backoff state — shared across all hook instances in the tab.
let elLastFailedAt = 0;

/**
 * Whether an HTTP failure from /api/tts/announce means ElevenLabs is
 * unavailable for everyone (5xx, rate limit) rather than a problem with this
 * request's input (other 4xx, e.g. a text over the length limit). Only the
 * former may start the shared backoff.
 */
export function shouldBackoff(status) {
  return status === 429 || status >= 500;
}

/** Shared voice-picker logic (es-MX preference). Used by both EL fallback and browser path. */
export function pickSpanishVoice() {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const mexicanNames = ["Paulina", "Juan", "Monica", "Carlos", "Angelica", "Maria"];
  const isMexican = (v) =>
    mexicanNames.some((n) => v.name.toLowerCase().includes(n.toLowerCase()));

  return (
    voices.find((v) => v.lang === "es-MX" && isMexican(v)) ||
    voices.find((v) => v.lang === "es-MX") ||
    voices.find((v) => v.lang === "es-419") ||
    voices.find((v) => v.lang.startsWith("es") && !v.lang.includes("ES")) ||
    voices.find((v) => v.lang.startsWith("es")) ||
    voices[0]
  );
}

/**
 * Play text through browser speechSynthesis.
 * Returns Promise<void> that resolves when speech ends or errors.
 */
function browserSpeak(text) {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      resolve();
      return;
    }

    const doSpeak = () => {
      const utterance = new SpeechSynthesisUtterance(text);
      const voice = pickSpanishVoice();
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = "es-MX";
      }
      utterance.rate = 0.9;
      utterance.pitch = 1.0;
      utterance.volume = 0.85;

      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };

      utterance.onend = finish;
      utterance.onerror = (e) => {
        console.warn("[TtsEngine] Browser TTS error:", e);
        finish();
      };

      if (window.speechSynthesis.speaking) window.speechSynthesis.cancel();

      setTimeout(() => {
        try {
          window.speechSynthesis.speak(utterance);
          // Hard safety: the full announcement ("Atención... Repito...") at
          // rate 0.9 takes up to ~18s — the guard must outlive it.
          setTimeout(() => {
            if (!done) {
              console.warn("[TtsEngine] Browser TTS 25s safety timeout");
              window.speechSynthesis.cancel();
              finish();
            }
          }, 25_000);
        } catch (err) {
          console.error("[TtsEngine] Browser TTS speak() threw:", err);
          finish();
        }
      }, 500); // brief delay required on some browsers before speak()
    };

    if (window.speechSynthesis.getVoices().length === 0) {
      const t = setTimeout(doSpeak, 2_000);
      window.speechSynthesis.onvoiceschanged = () => {
        clearTimeout(t);
        window.speechSynthesis.onvoiceschanged = null;
        doSpeak();
      };
    } else {
      doSpeak();
    }
  });
}

/**
 * Attempt ElevenLabs TTS.
 * Returns { audio: HTMLAudioElement, alignment } on success, or null on any failure.
 * Updates elLastFailedAt on failure.
 */
async function tryElevenLabs(text) {
  // Skip if we're in backoff window
  if (Date.now() - elLastFailedAt < EL_BACKOFF_MS) {
    return null;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), EL_FETCH_TIMEOUT_MS);

  try {
    const res = await fetch("/api/tts/announce", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      if (shouldBackoff(res.status)) elLastFailedAt = Date.now();
      else console.warn(`[TtsEngine] ElevenLabs rejected this text (${res.status}), no backoff`);
      return null;
    }

    const json = await res.json();
    if (!json.success || !json.data?.audio) {
      elLastFailedAt = Date.now();
      return null;
    }

    const { audio: audioB64, alignment } = json.data;

    // Build playable HTMLAudioElement from base64
    const audioEl = new Audio(`data:audio/mpeg;base64,${audioB64}`);

    return { audio: audioEl, alignment };
  } catch (err) {
    clearTimeout(timeoutId);
    const isAbort = err.name === "AbortError";
    console.warn(`[TtsEngine] ElevenLabs ${isAbort ? "timeout (>4s)" : "error"}:`, err.message);
    elLastFailedAt = Date.now();
    return null;
  }
}

/**
 * Plays an HTMLAudioElement and waits for it to finish.
 * Returns Promise<void>.
 */
function playAudioElement(audioEl) {
  return new Promise((resolve) => {
    let done = false;
    let safetyTimer = null;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(safetyTimer);
      resolve();
    };
    audioEl.onended = finish;
    // A caller that cancels the announcement pauses the element; resolve right
    // away instead of holding the wait until the safety cap.
    audioEl.onpause = finish;
    audioEl.onerror = (e) => {
      console.warn("[TtsEngine] Audio playback error:", e);
      finish();
    };
    audioEl.play().catch((err) => {
      console.warn("[TtsEngine] Audio.play() rejected:", err);
      finish();
    });
    // Safety: 30s hard cap for any single announcement
    safetyTimer = setTimeout(() => {
      if (!done) {
        console.warn("[TtsEngine] Audio element 30s safety timeout");
        audioEl.pause();
        finish();
      }
    }, 30_000);
  });
}

/**
 * Core speak function.
 * Returns { engine: 'elevenlabs'|'browser', audio?: HTMLAudioElement, alignment?: object }
 * Does NOT wait for playback — use speakAndWait for that.
 */
export async function speak(text) {
  const el = await tryElevenLabs(text);
  if (el) {
    return { engine: "elevenlabs", audio: el.audio, alignment: el.alignment };
  }
  // Fall back to browser
  return { engine: "browser" };
}

/**
 * speakAndWait — speak and wait for playback to finish.
 *
 * `onStart` is invoked with the resolved source the moment playback begins, so
 * a lip-sync consumer can grab `audio`/`alignment` (elevenlabs) while the
 * announcement plays rather than waiting for the final resolution.
 *
 * `isCancelled` is checked once the audio source is resolved: the fetch can take
 * seconds, and an announcement whose call already ended must never start
 * playing over the next one. A cancelled call resolves with `cancelled: true`
 * and fires neither `onStart` nor `onEnd`.
 *
 * @param {string} text
 * @param {{ onStart?: (source: { engine, audio?, alignment? }) => void, onEnd?: () => void, isCancelled?: () => boolean }} [callbacks]
 * @returns {Promise<{ engine: 'elevenlabs'|'browser', audio?: HTMLAudioElement, alignment?: object, cancelled?: boolean }>}
 */
export async function speakAndWait(text, { onStart, onEnd, isCancelled } = {}) {
  const el = await tryElevenLabs(text);

  if (isCancelled?.()) {
    return { engine: el ? "elevenlabs" : "browser", cancelled: true };
  }

  if (el) {
    const source = { engine: "elevenlabs", audio: el.audio, alignment: el.alignment };
    onStart?.(source);
    await playAudioElement(el.audio);
    onEnd?.();
    return source;
  }

  // Browser fallback — no audio element / alignment available.
  const source = { engine: "browser" };
  onStart?.(source);
  await browserSpeak(text);
  onEnd?.();
  return source;
}

/**
 * React hook wrapper — returns stable function refs.
 * Use this inside React components/hooks.
 */
export function useTtsEngine() {
  return { speak, speakAndWait };
}
