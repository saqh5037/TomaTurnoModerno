import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import QueueV2Screen from "../QueueV2Screen";
import { useCallAnnouncer } from "../hooks/useCallAnnouncer";
import { useKioskWatchdog } from "../hooks/useKioskWatchdog";
import { useScreenContent } from "../content/useScreenContent";

/**
 * QA harness for screen content (used only by pages/queue-v2-demo.js, which
 * is a 404 in production). Runs the real announcer, playback machine and
 * playlist hook with no database: a fetch shim answers the playlist with a
 * static list of files under /media/screen/, acknowledges updateCall and
 * refuses the ElevenLabs route (so the voice falls back to the browser and no
 * text leaves the machine).
 *
 * Simulated calls: the "Simular llamado" button or `window.__queueV2DemoCall()`.
 */
export const DEFAULT_DEMO_MEDIA = [
  "89951311a56b7f1a28c69ad014659da7.mp4",
  "78fb83946466bc5cc0543522bb665cd3.png",
];

const DEMO_CALLS = [
  { patientName: "PACIENTE DEMO UNO", cubicleName: "2" },
  { patientName: "PACIENTE DEMO DOS", cubicleName: "3" },
];

function buildDemoPlaylist(files, graceSeconds, imageSeconds) {
  return {
    success: true,
    data: {
      config: { enabled: files.length > 0, graceSeconds },
      items: files.map((file, index) => {
        const isVideo = /\.mp4$/i.test(file);
        return {
          id: index + 1,
          kind: isVideo ? "video" : "image",
          url: `/media/screen/${file}`,
          durationMs: null,
          imageSeconds: isVideo ? null : imageSeconds,
          key: file,
        };
      }),
    },
  };
}

function headerValue(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === "function") return headers.get(name);
  return headers[name] ?? null;
}

export default function ContentDemo({
  currentTime,
  files,
  graceSeconds,
  imageSeconds,
  pendingTurns,
  inProgressTurns,
}) {
  const playlistBody = JSON.stringify(buildDemoPlaylist(files, graceSeconds, imageSeconds));
  const etag = `"demo-${playlistBody.length}-${graceSeconds}-${imageSeconds}"`;

  // Layout effect: installed before any passive effect (the playlist poll).
  useLayoutEffect(() => {
    const originalFetch = window.fetch;
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input?.url || "";
      if (url.startsWith("/api/screen-content/playlist")) {
        if (headerValue(init?.headers, "If-None-Match") === etag) {
          return Promise.resolve(new Response(null, { status: 304, headers: { ETag: etag } }));
        }
        return Promise.resolve(
          new Response(playlistBody, {
            status: 200,
            headers: { "Content-Type": "application/json", ETag: etag },
          })
        );
      }
      if (url.startsWith("/api/queue/updateCall")) {
        return Promise.resolve(Response.json({ success: true }));
      }
      if (url.startsWith("/api/tts/announce")) {
        return Promise.resolve(new Response(null, { status: 503 }));
      }
      return originalFetch(input, init);
    };
    return () => {
      window.fetch = originalFetch;
    };
  }, [playlistBody, etag]);

  const { audioEnabled, enableAudio } = useKioskWatchdog();
  const screenContent = useScreenContent({ audioEnabled });
  const { ingest, announcer } = useCallAnnouncer({
    mounted: true,
    audioEnabled,
    onCallStart: screenContent.interruptNow,
    onCallEnd: screenContent.callEnded,
  });

  const callCountRef = useRef(0);
  const simulateCall = useCallback(() => {
    const n = callCountRef.current;
    callCountRef.current += 1;
    ingest([{ id: 90000 + n, callCount: 1, ...DEMO_CALLS[n % DEMO_CALLS.length] }], false);
  }, [ingest]);

  useEffect(() => {
    window.__queueV2DemoCall = simulateCall;
    return () => {
      delete window.__queueV2DemoCall;
    };
  }, [simulateCall]);

  return (
    <>
      <QueueV2Screen
        currentTime={currentTime}
        pendingTurns={pendingTurns}
        inProgressTurns={inProgressTurns}
        callingPaused={false}
        announcer={announcer}
        phrase="Cuidamos de ti con tecnología y calidad humana"
        audioEnabled={audioEnabled}
        onEnableAudio={enableAudio}
        content={screenContent.content}
      />
      <button
        type="button"
        onClick={simulateCall}
        style={{
          position: "fixed",
          left: 16,
          bottom: 16,
          zIndex: 9000,
          padding: "8px 14px",
          borderRadius: 8,
          border: "1px solid rgba(34, 211, 238, 0.55)",
          background: "rgba(7, 11, 20, 0.85)",
          color: "#f8fafc",
          font: "600 14px system-ui, sans-serif",
          cursor: "pointer",
        }}
      >
        Simular llamado
      </button>
    </>
  );
}
