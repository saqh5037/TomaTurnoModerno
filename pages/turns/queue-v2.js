import { useState, useEffect, useRef, useCallback } from "react";
import Head from "next/head";
import localFont from "next/font/local";
import QueueV2Screen from "../../components/queue-v2/QueueV2Screen";
import { useQueuePolling } from "../../components/queue-v2/hooks/useQueuePolling";
import { useCallAnnouncer } from "../../components/queue-v2/hooks/useCallAnnouncer";
import { useKioskWatchdog } from "../../components/queue-v2/hooks/useKioskWatchdog";
import { useScreenContent } from "../../components/queue-v2/content/useScreenContent";
import styles from "../../components/queue-v2/styles/queueV2.module.css";

// Fuentes self-hosted (woff2 variables) — el build NO depende de internet.
const sora = localFont({
  src: "../../public/fonts/Sora-latin.woff2",
  variable: "--font-sora",
  weight: "400 700",
  display: "swap",
});
const manrope = localFont({
  src: "../../public/fonts/Manrope-latin.woff2",
  variable: "--font-manrope",
  weight: "400 700",
  display: "swap",
});

// Frases motivacionales rotativas — emojis del original removidos (icono SVG/nada).
const PHRASES = [
  "Cuidamos de ti con tecnología y calidad humana",
  "El Instituto Nacional de Enfermedades Respiratorias trabaja para ti",
  "Tu bienestar es nuestra prioridad",
  "Respirar bien es vivir mejor",
  "Excelencia médica al servicio de México",
  "Juntos por una mejor calidad de vida",
  "Comprometidos con tu recuperación y bienestar",
  "Innovación y cuidado en cada atención",
  "Tu salud respiratoria en las mejores manos",
  "Prevenir es la mejor medicina",
];

export default function QueueV2() {
  const [mounted, setMounted] = useState(false);
  const [currentTime, setCurrentTime] = useState(null);
  const [phraseIndex, setPhraseIndex] = useState(0);

  const { audioEnabled, enableAudio } = useKioskWatchdog();

  // Screen content lives at page level so the announcer can pause the video
  // synchronously (onCallStart) before anything rings.
  const screenContent = useScreenContent({ audioEnabled });

  const { ingest, announcer } = useCallAnnouncer({
    mounted,
    audioEnabled,
    onCallStart: screenContent.interruptNow,
    onCallEnd: screenContent.callEnded,
  });

  const handleInCalling = useCallback(
    (inCallingTurns, paused) => ingest(inCallingTurns, paused),
    [ingest]
  );

  const { pendingTurns, inProgressTurns, callingPaused } = useQueuePolling({
    mounted,
    busy: !!announcer.currentCall,
    onInCalling: handleInCalling,
  });

  // Montaje + reloj
  useEffect(() => {
    setMounted(true);
    setCurrentTime(new Date());
    const t = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Rotación de frases (cada 8s)
  useEffect(() => {
    if (!mounted) return;
    const t = setInterval(
      () => setPhraseIndex((i) => (i + 1) % PHRASES.length),
      8000
    );
    return () => clearInterval(t);
  }, [mounted]);

  if (!mounted) {
    return (
      <div className={`${sora.variable} ${manrope.variable} ${styles.loading}`}>
        Cargando sistema...
      </div>
    );
  }

  return (
    <div className={`${sora.variable} ${manrope.variable}`}>
      {/* The nurse mounts on demand per call — preload her loops so the very
          first call after a cold page load has the bytes already cached. */}
      <Head>
        <link rel="preload" as="video" href="/queue-v2/nurse/idle.mp4?v=3" type="video/mp4" />
        <link rel="preload" as="video" href="/queue-v2/nurse/talking.mp4?v=3" type="video/mp4" />
      </Head>
      <QueueV2Screen
        currentTime={currentTime}
        pendingTurns={pendingTurns}
        inProgressTurns={inProgressTurns}
        callingPaused={callingPaused}
        announcer={announcer}
        phrase={PHRASES[phraseIndex]}
        audioEnabled={audioEnabled}
        onEnableAudio={enableAudio}
        content={screenContent.content}
      />
    </div>
  );
}
