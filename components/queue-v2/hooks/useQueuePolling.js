import { useState, useEffect, useRef, useCallback } from "react";

/**
 * Polling de la cola con robustez de kiosco.
 * Replica el comportamiento de pages/turns/queue.js:
 *  - Intervalo adaptativo 3s (con pacientes/llamando) / 8s (vacío).
 *  - AbortController con timeout de 10s; un fetch colgado cuenta como error.
 *  - Reload tras 5 errores consecutivos.
 *  - Heartbeat watchdog: reload si no hay fetch exitoso en 60s.
 *  - visibilitychange: re-fetch inmediato al despertar la pantalla.
 *
 * Expone los datos crudos de la cola y un callback `onInCalling`
 * que recibe el array `inCallingTurns` en cada respuesta para que
 * el anunciador maneje su propia cola FIFO.
 */
export function useQueuePolling({ mounted, busy, onInCalling, onPausedChange }) {
  const [pendingTurns, setPendingTurns] = useState([]);
  const [inProgressTurns, setInProgressTurns] = useState([]);
  const [callingPaused, setCallingPaused] = useState(false);

  const errorCountRef = useRef(0);
  const lastSuccessfulFetchRef = useRef(Date.now());
  // refs para que el intervalo y los listeners siempre vean los últimos callbacks
  const onInCallingRef = useRef(onInCalling);
  const onPausedChangeRef = useRef(onPausedChange);
  onInCallingRef.current = onInCalling;
  onPausedChangeRef.current = onPausedChange;

  const fetchQueueData = useCallback(async () => {
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch("/api/queue/list", { signal: controller.signal });
      clearTimeout(abortTimer);
      if (!response.ok) throw new Error("Error al obtener los turnos");
      const data = await response.json();

      setPendingTurns(data.pendingTurns || []);
      setInProgressTurns(data.inProgressTurns || []);

      const paused = !!data.callingPaused;
      setCallingPaused(paused);
      onPausedChangeRef.current?.(paused);

      errorCountRef.current = 0;
      lastSuccessfulFetchRef.current = Date.now();

      if (paused) {
        // Llamados pausados: el anunciador limpia su estado.
        onInCallingRef.current?.([], true);
        return;
      }

      onInCallingRef.current?.(data.inCallingTurns || [], false);
    } catch (err) {
      clearTimeout(abortTimer);
      console.error("[QueueV2] Error al cargar los turnos:", err);
      errorCountRef.current = (errorCountRef.current || 0) + 1;
      console.log(`[QueueV2] Error consecutivo #${errorCountRef.current}`);
      if (errorCountRef.current >= 5) {
        console.log("[QueueV2] Demasiados errores, recargando página...");
        window.location.reload();
      }
    }
  }, []);

  // Polling adaptativo
  useEffect(() => {
    if (!mounted) return;
    fetchQueueData();
    const pollInterval = pendingTurns.length > 0 || busy ? 3000 : 8000;
    const interval = setInterval(fetchQueueData, pollInterval);
    return () => clearInterval(interval);
  }, [mounted, fetchQueueData, pendingTurns.length, busy]);

  // Heartbeat watchdog (E2a)
  useEffect(() => {
    if (!mounted) return;
    const heartbeat = setInterval(() => {
      if (Date.now() - lastSuccessfulFetchRef.current > 60000) {
        console.warn("[QueueV2] Heartbeat: sin fetch exitoso en 60s, recargando...");
        window.location.reload();
      }
    }, 15000);
    return () => clearInterval(heartbeat);
  }, [mounted]);

  // visibilitychange (E2b)
  useEffect(() => {
    if (!mounted) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        console.log("[QueueV2] visibilitychange: pestaña visible, fetch...");
        fetchQueueData();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [mounted, fetchQueueData]);

  return { pendingTurns, inProgressTurns, callingPaused, fetchQueueData };
}
