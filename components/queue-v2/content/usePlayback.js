import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { MODES, createInitialState, reduce, selectCurrent } from "./playbackMachine";
import { STALL_CHECK_MS, isStalled, planTimer } from "./timerPlan";
import { traceContent } from "./trace";

/**
 * Owns the playback machine and every timer it needs (grace, image duration,
 * video stall, failed-item retry). Media elements report through `handlers`;
 * the announcer drives `interruptNow` / `callEnded`.
 *
 * `videoRef` points at the single mounted <video> (set by ContentStage), so
 * `interruptNow` can pause and mute it synchronously, before any React render.
 */
export function usePlayback() {
  const [state, dispatch] = useReducer(reduce, null, () => createInitialState(Date.now()));
  const stateRef = useRef(state);
  stateRef.current = state;

  const videoRef = useRef(null);
  // Set synchronously by interruptNow; a pending muted retry checks it before
  // play() so nothing can resume between the call start and the next render.
  const callActiveRef = useRef(false);
  const progressAtRef = useRef(Date.now());
  const startedRef = useRef({ token: -1, at: 0 });

  const send = useCallback((type, extra) => dispatch({ ...extra, type, now: Date.now() }), []);

  // Net (a)/(b): every onCallStart lands here; idempotent by construction.
  const interruptNow = useCallback(() => {
    callActiveRef.current = true;
    traceContent("interrupt");
    try {
      const video = videoRef.current;
      if (video) {
        const wasPlaying = !video.paused;
        video.pause();
        video.muted = true;
        if (wasPlaying) traceContent("video-paused");
      }
    } finally {
      send("CALL_STARTED");
    }
  }, [send]);

  const callEnded = useCallback(() => {
    callActiveRef.current = false;
    send("CALL_ENDED");
  }, [send]);

  const loadPlaylist = useCallback((payload) => send("PLAYLIST_LOADED", { payload }), [send]);
  const audioUnlocked = useCallback(() => send("AUDIO_UNLOCKED"), [send]);

  const handlers = useMemo(
    () => ({
      itemEnded: (token) => send("ITEM_ENDED", { token }),
      mediaError: (token) => send("MEDIA_ERROR", { token }),
      audioBlocked: () => send("AUDIO_BLOCKED"),
      progress: () => {
        progressAtRef.current = Date.now();
      },
      canPlay: () => !callActiveRef.current,
    }),
    [send]
  );

  // Time-driven events. Re-planned on every state change from absolute
  // timestamps, cleared on unmount and whenever the state (and so the play
  // token) changes.
  useEffect(() => {
    const now = Date.now();
    if (startedRef.current.token !== state.playToken) {
      startedRef.current = { token: state.playToken, at: now };
      progressAtRef.current = now;
    }

    let timer = null;
    const fire = () => {
      const at = Date.now();
      const plan = planTimer(stateRef.current, at, startedRef.current.at);
      if (!plan) return;
      if (plan.delayMs > 0) {
        timer = setTimeout(fire, plan.delayMs);
        return;
      }
      dispatch({ type: plan.type, token: plan.token, now: at });
    };

    const plan = planTimer(state, now, startedRef.current.at);
    if (plan) timer = setTimeout(fire, plan.delayMs);
    return () => clearTimeout(timer);
  }, [state]);

  // Stall watchdog for videos: no `playing`/`timeupdate` for STALL_TIMEOUT_MS.
  const playingKind =
    state.mode === MODES.PLAYING && !state.callActive ? state.items[state.index]?.kind : null;
  useEffect(() => {
    if (playingKind !== "video") return undefined;
    const token = state.playToken;
    progressAtRef.current = Date.now();
    const interval = setInterval(() => {
      const now = Date.now();
      // A hidden tab may pause media on its own; that is not a broken file.
      if (document.hidden) {
        progressAtRef.current = now;
        return;
      }
      if (isStalled(progressAtRef.current, now)) {
        clearInterval(interval);
        dispatch({ type: "STALL_TIMEOUT", token, now });
      }
    }, STALL_CHECK_MS);
    return () => clearInterval(interval);
  }, [playingKind, state.playToken]);

  const previousModeRef = useRef(state.mode);
  useEffect(() => {
    if (previousModeRef.current === MODES.GRACE && state.mode === MODES.PLAYING) {
      traceContent("content-resumed");
    }
    previousModeRef.current = state.mode;
  }, [state.mode]);

  const current = useMemo(
    () => selectCurrent(state),
    [state.mode, state.callActive, state.items, state.index, state.playToken, state.audioMode]
  );

  const content = useMemo(
    () => ({ mode: state.mode, current, videoRef, handlers }),
    [state.mode, current, handlers]
  );

  return {
    mode: state.mode,
    current,
    playToken: state.playToken,
    audioMode: state.audioMode,
    content,
    interruptNow,
    callEnded,
    loadPlaylist,
    audioUnlocked,
  };
}
