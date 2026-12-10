import { useState, useEffect, useCallback } from "react";

/**
 * Auto-habilitación de audio para modo kiosco.
 * Replica pages/turns/queue.js:
 *  - Intenta autoplay silencioso al montar (funciona con autoplay policy permisiva).
 *  - Si falla, queda audioEnabled=false y la UI muestra un banner no-bloqueante.
 *  - Cualquier interacción (click/touch) habilita el audio.
 *
 * Las redes de seguridad de cierre de modal (13s/20s/30s) viven en
 * useCallAnnouncer porque dependen del paciente en curso.
 */
export function useKioskWatchdog() {
  const [audioEnabled, setAudioEnabled] = useState(false);

  const enableAudio = useCallback(async () => {
    try {
      const audio = new Audio("/airport-sound.mp3");
      audio.volume = 0.01;
      await audio.play();
      audio.pause();
      if (window.speechSynthesis) {
        const utterance = new SpeechSynthesisUtterance("");
        utterance.volume = 0;
        window.speechSynthesis.speak(utterance);
        window.speechSynthesis.cancel();
      }
      setAudioEnabled(true);
      console.log("[QueueV2] Audio habilitado correctamente");
    } catch (err) {
      console.error("[QueueV2] Error al habilitar audio:", err);
      setAudioEnabled(true);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const tryAutoEnable = async () => {
      try {
        const audio = new Audio("/airport-sound.mp3");
        audio.volume = 0.01;
        await audio.play();
        audio.pause();
        if (window.speechSynthesis) {
          const utterance = new SpeechSynthesisUtterance("");
          utterance.volume = 0;
          window.speechSynthesis.speak(utterance);
          window.speechSynthesis.cancel();
        }
        if (!cancelled) {
          setAudioEnabled(true);
          console.log("[QueueV2] Audio auto-habilitado (modo kiosco)");
        }
      } catch (err) {
        console.log("[QueueV2] Auto-enable falló, mostrando banner para clic manual");
      }
    };
    tryAutoEnable();

    const handleFirstInteraction = () => {
      setAudioEnabled((prev) => {
        if (!prev) enableAudio();
        return prev;
      });
      document.removeEventListener("click", handleFirstInteraction);
      document.removeEventListener("touchstart", handleFirstInteraction);
    };
    document.addEventListener("click", handleFirstInteraction, { passive: true });
    document.addEventListener("touchstart", handleFirstInteraction, { passive: true });

    return () => {
      cancelled = true;
      document.removeEventListener("click", handleFirstInteraction);
      document.removeEventListener("touchstart", handleFirstInteraction);
    };
  }, [enableAudio]);

  return { audioEnabled, enableAudio };
}
