import { useState, useEffect, useRef, useCallback } from "react";
import { speakAndWait } from "./useTtsEngine";
import { createFinishGate } from "./finishGate";
import { planIngest } from "./planIngest";
import { shouldAnnounce } from "./announceGuard";
import { createRecentFinishes } from "./recentFinishes";
import { putUpdateCall } from "./updateCall";
import { buildAnnouncementText } from "./announcementText";

/** Invoke a consumer callback without letting its errors reach the announcer. */
function notify(callback, name, ...args) {
  if (typeof callback !== "function") return;
  try {
    callback(...args);
  } catch (err) {
    console.error(`[QueueV2] ${name} consumer failed:`, err);
  }
}

/**
 * Anunciador de llamados con cola FIFO anti-interrupción.
 * Replica la lógica de pages/turns/queue.js:
 *  - Encola pacientes de `inCallingTurns` sin interrumpir el audio en curso.
 *  - Por anuncio: campana (airport-sound.mp3 x2) -> TTS es-MX -> PUT updateCall.
 *  - Redes de seguridad (en orden): anuncio 35s, dismiss 40s, watchdog 50s.
 *    El anuncio completo (campanas ~7s + voz con "Repito" hasta ~18s + cierre 2s)
 *    puede tomar ~27s — ningún timer puede ser menor o corta la voz a la mitad.
 *    Con audio deshabilitado no hay anuncio que proteger: dismiss en 13s.
 *
 * SEAM PARA AVATAR 3D
 * -------------------
 * Expone un objeto `announcer` con estado observable para que un avatar 3D
 * (futuro) pueda reaccionar al ciclo de llamado sin tocar esta lógica:
 *   - currentCall: paciente actualmente anunciado (o null en idle)
 *   - speaking:    true mientras el TTS está hablando
 *   - audioState:  'idle' | 'ringing' | 'speaking' | 'closing'
 *   - ttsResult:   { engine, audio?, alignment? } del anuncio activo.
 *                  Cuando engine === 'elevenlabs', `audio` es el HTMLAudioElement
 *                  y `alignment` tiene { characters[], character_start_times_seconds[],
 *                  character_end_times_seconds[] } para lip-sync del avatar.
 *                  Cuando engine === 'browser', audio y alignment son undefined.
 * El avatar solo lee estos valores. No necesita conocer la cola interna
 * ni los timeouts.
 *
 * CALL HOOK-OUTS (screen content, U5)
 * -----------------------------------
 *  - onCallStart(call): fired synchronously BEFORE the state update that leads
 *    to the bell (ingest start, queue promotion) and again as the first
 *    statement of the bell/voice sequence. It can fire more than once for the
 *    same call; consumers must be idempotent. No await or timer precedes it.
 *  - onCallEnd({ reason }): fired once when the announcer returns to idle with
 *    nothing queued. reason: "finished" | "paused" | "watchdog".
 * Both are read through refs, so a new function identity never re-runs an
 * effect. A consumer error is logged and the call proceeds.
 */
export function useCallAnnouncer({ mounted, audioEnabled, onCallStart, onCallEnd }) {
  const [currentCall, setCurrentCall] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const [audioState, setAudioState] = useState("idle"); // idle | ringing | speaking | closing
  // ttsResult holds { engine, audio?, alignment? } for the current announcement.
  // Phase-4 avatar reads this for lip-sync when engine === 'elevenlabs'.
  const [ttsResult, setTtsResult] = useState(null);

  const queueRef = useRef([]); // cola FIFO de pacientes pendientes
  const currentCallIdRef = useRef(null);
  const currentCallRef = useRef(null);
  const isCallingRef = useRef(false);
  // Call whose bell sequence already started; guards against replays.
  const announcedCallRef = useRef(null);
  const finishGateRef = useRef(null);
  if (finishGateRef.current === null) finishGateRef.current = createFinishGate();
  // Calls just finished; a stale or out-of-order poll must not announce them again.
  const recentFinishesRef = useRef(null);
  if (recentFinishesRef.current === null) recentFinishesRef.current = createRecentFinishes();

  const onCallStartRef = useRef(onCallStart);
  const onCallEndRef = useRef(onCallEnd);
  onCallStartRef.current = onCallStart;
  onCallEndRef.current = onCallEnd;

  // ---- Transitions ----
  const startCall = useCallback((patient) => {
    // Content must stop before anything can ring: notify first, then update.
    notify(onCallStartRef.current, "onCallStart", patient);
    currentCallIdRef.current = patient.id;
    currentCallRef.current = patient;
    isCallingRef.current = true;
    setCurrentCall(patient);
    setSpeaking(false);
    setAudioState("ringing");
    setTtsResult(null); // clear previous announcement data
  }, []);

  const goIdle = useCallback((reason) => {
    const wasActive = currentCallIdRef.current != null || isCallingRef.current;
    currentCallIdRef.current = null;
    currentCallRef.current = null;
    isCallingRef.current = false;
    setCurrentCall(null);
    setSpeaking(false);
    setAudioState("idle");
    setTtsResult(null);
    if (wasActive) notify(onCallEndRef.current, "onCallEnd", { reason });
  }, []);

  // ---- Promoción FIFO ----
  const promoteNext = useCallback(
    (reason = "finished") => {
      const next = queueRef.current.shift() || null;
      if (next) startCall(next);
      else goIdle(reason);
    },
    [startCall, goIdle]
  );

  // ---- updateCall + avanzar cola ----
  // Callers MUST pass the id of the patient they intend to finish; the gate
  // rejects stale calls (patient already promoted) and concurrent double
  // finishes of the same patient, which would shift() twice and skip a
  // patient in the queue.
  const finishCurrent = useCallback(
    async (expectedId) => {
      const gate = finishGateRef.current;
      const finished = currentCallIdRef.current;
      if (!gate.begin(finished, expectedId)) return;
      const finishedCall = currentCallRef.current;
      // Mark before and after the PUT: polls that left before the server
      // committed isCalled=true must not bring this call back.
      recentFinishesRef.current.mark(finishedCall, Date.now());
      setAudioState("closing");
      const result = await putUpdateCall(finished);
      if (!result.ok) {
        console.error(
          "[QueueV2] Error al actualizar estado:",
          result.timedOut ? "timeout" : result.error || result.status
        );
      }
      recentFinishesRef.current.mark(finishedCall, Date.now());
      // The 50s watchdog may have force-cleared the call while we awaited.
      if (gate.shouldPromote(currentCallIdRef.current, finished)) {
        promoteNext();
      }
      gate.end();
    },
    [promoteNext]
  );

  /**
   * Recibe el array inCallingTurns del polling. Encola sin interrumpir.
   * `paused` limpia todo el estado de audio.
   */
  const ingest = useCallback(
    (inCallingTurns, paused) => {
      const plan = planIngest(
        {
          currentCallId: currentCallIdRef.current,
          isCalling: isCallingRef.current,
          queueIds: queueRef.current.map((p) => p.id),
          finishedKeys: recentFinishesRef.current.keys(Date.now()),
        },
        inCallingTurns,
        paused
      );

      switch (plan.action) {
        case "reset":
          queueRef.current = [];
          goIdle("paused");
          return;
        case "start":
          // No hay audio activo: empezar con el primero, encolar el resto.
          queueRef.current.push(...plan.enqueue);
          startCall(plan.start);
          return;
        case "promote":
          queueRef.current.push(...plan.enqueue);
          promoteNext();
          return;
        case "enqueue":
          queueRef.current.push(...plan.enqueue);
          return;
        default:
      }
    },
    [goIdle, startCall, promoteNext]
  );

  // ---- Ciclo de anuncio (campana -> voz -> updateCall) ----
  useEffect(() => {
    if (
      !shouldAnnounce({
        mounted,
        audioEnabled,
        call: currentCall,
        announcedCall: announcedCallRef.current,
      })
    ) {
      return;
    }
    console.log("[QueueV2] Anuncio activado para:", currentCall.patientName);

    let isActive = true;
    let audio = null;
    // ElevenLabs element of this run, kept so the cleanup can silence it.
    let voiceAudio = null;

    const run = async () => {
      try {
        notify(onCallStartRef.current, "onCallStart", currentCall);
        setAudioState("ringing");
        audio = new Audio("/airport-sound.mp3");
        audio.volume = 1.0;
        audio.preload = "auto";

        const ua = navigator.userAgent.toLowerCase();
        if (ua.includes("safari") && !ua.includes("chrome")) {
          audio.muted = false;
          audio.autoplay = false;
        }

        for (let bell = 0; bell < 2 && isActive; bell++) {
          audio.currentTime = 0;
          if (bell === 0 && window.__screenContentTrace) window.__screenContentTrace.push({ t: performance.now(), event: "bell-start" });
          // Promise.resolve also covers browsers whose play() returns undefined.
          await Promise.resolve(audio.play()).catch((err) =>
            console.warn("[QueueV2] Audio bloqueado:", err)
          );
          // Mark the call as announced once its first bell started. A
          // StrictMode remount cancels the run before this point and must still
          // announce; an audioEnabled toggle after it must not replay the call.
          if (bell === 0 && isActive) announcedCallRef.current = currentCall;
          if (bell < 1 && isActive) {
            await new Promise((resolve) => {
              audio.onended = resolve;
              setTimeout(resolve, 3500);
            });
          }
        }
        if (!isActive) return;

        let modalClosed = false;
        const MODAL_TIMEOUT = 35000;
        const safetyTimer = setTimeout(() => {
          if (!modalClosed && isActive) {
            console.log("[QueueV2] Cierre por timeout de seguridad (35s)");
            modalClosed = true;
            finishCurrent(currentCall.id);
          }
        }, MODAL_TIMEOUT);

        await new Promise((resolve) => setTimeout(resolve, 3000));

        if (isActive) {
          try {
            setSpeaking(true);
            setAudioState("speaking");
            const messageText = buildAnnouncementText(currentCall);
            const result = await speakAndWait(messageText, {
              // The call may end while the audio is still being fetched; a
              // cancelled run must not start speaking over the next call.
              isCancelled: () => !isActive,
              onStart: (started) => {
                voiceAudio = started?.audio || null;
                // Publish ttsResult AT PLAYBACK START so the avatar's lip-sync
                // driver can read `audio` + `alignment` (or `text`) while the
                // announcement is still playing. `started` carries the resolved
                // engine/audio/alignment for elevenlabs; browser has no audio.
                if (isActive) {
                  setTtsResult({ ...(started || {}), text: messageText });
                }
              },
            });
            // A stale run must not touch the state of the call that replaced it.
            if (!isActive) return;
            setTtsResult({ ...result, text: messageText });
            setSpeaking(false);
            await new Promise((resolve) => setTimeout(resolve, 2000));
          } catch (voiceErr) {
            console.error("[QueueV2] Error en síntesis de voz:", voiceErr);
            if (!isActive) return;
            setSpeaking(false);
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
        }

        if (!modalClosed && isActive) {
          clearTimeout(safetyTimer);
          modalClosed = true;
          finishCurrent(currentCall.id);
        }
      } catch (error) {
        console.error("[QueueV2] Error en el proceso de llamado:", error);
        if (isActive) {
          setTimeout(() => {
            if (isActive) finishCurrent(currentCall.id);
          }, 3000);
        }
      }
    };

    run();

    return () => {
      isActive = false;
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      // Silence the ElevenLabs voice too: without this the patient's name kept
      // playing after the call was paused, dismissed or force-cleared.
      if (voiceAudio) {
        voiceAudio.pause();
        voiceAudio = null;
      }
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    };
  }, [mounted, currentCall, audioEnabled, finishCurrent]);

  // E1 — Safety dismiss. With audio enabled it must outlive the full
  // announcement (bells + voice + close ≈ 27s) or it cuts the voice mid
  // sentence; with audio disabled there is no announcement to protect.
  useEffect(() => {
    if (!mounted || !currentCall) return;
    const patientId = currentCall.id;
    const t = setTimeout(() => {
      if (currentCallIdRef.current === patientId) {
        console.log("[QueueV2] E1 safety dismiss para", patientId);
        finishCurrent(patientId);
      }
    }, audioEnabled ? 40000 : 13000);
    return () => clearTimeout(t);
  }, [mounted, currentCall, audioEnabled, finishCurrent]);

  // E2c — Watchdog 50s (force-clear directo, último recurso). It advances the
  // FIFO instead of only clearing: leaving patients queued while idle made the
  // next poll start a patient that was still queued (announced twice).
  useEffect(() => {
    if (!mounted || !currentCall) return;
    const patientId = currentCall.id;
    const t = setTimeout(() => {
      if (currentCallIdRef.current === patientId) {
        console.warn("[QueueV2] E2c watchdog: force-clear de", patientId);
        promoteNext("watchdog");
      }
    }, 50000);
    return () => clearTimeout(t);
  }, [mounted, currentCall, promoteNext]);

  return {
    ingest,
    // seam expuesto para el avatar 3D y la UI
    announcer: { currentCall, speaking, audioState, ttsResult },
  };
}
