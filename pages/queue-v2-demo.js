/**
 * Development / QA demo page for Queue v2.
 * Not linked from production navigation; used for visual regression testing.
 * Query params:
 *   ?state=calling   -> shows the calling overlay
 *   ?state=paused    -> shows the paused banner
 *   (default)        -> shows the idle carousel
 */
import { useState, useEffect } from "react";
import { useRouter } from "next/router";
import localFont from "next/font/local";
import QueueV2Screen from "../components/queue-v2/QueueV2Screen";
import styles from "../components/queue-v2/styles/queueV2.module.css";

const sora = localFont({
  src: "../public/fonts/Sora-latin.woff2",
  variable: "--font-sora",
  weight: "400 700",
  display: "swap",
});
const manrope = localFont({
  src: "../public/fonts/Manrope-latin.woff2",
  variable: "--font-manrope",
  weight: "400 700",
  display: "swap",
});

export default function QueueV2Demo() {
  const router = useRouter();
  const isPaused = router.query.state === "paused";
  const isCalling = router.query.state === "calling";
  const [mounted, setMounted] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    setMounted(true);
    const t = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  if (!mounted) {
    return (
      <div className={`${sora.variable} ${manrope.variable} ${styles.loading}`}>
        Cargando sistema...
      </div>
    );
  }

  return (
    <div className={`${sora.variable} ${manrope.variable}`}>
      <QueueV2Screen
        currentTime={currentTime}
        pendingTurns={[
          { id: 1, patientName: "MARÍA FERNANDA LÓPEZ HERNÁNDEZ", assignedTurn: 12, tipoAtencion: "Normal" },
          { id: 2, patientName: "CARLOS ANTONIO RAMÍREZ", assignedTurn: 13, tipoAtencion: "Prioritario" },
          { id: 3, patientName: "LUISA MARTÍNEZ", assignedTurn: 14, tipoAtencion: "RiesgoCaida" },
          { id: 4, patientName: "JORGE EDUARDO SÁNCHEZ", assignedTurn: 15, tipoAtencion: "Normal", isDeferred: true },
        ]}
        inProgressTurns={[
          { id: 10, patientName: "PACIENTE DEMO UNO", cubicleName: "2" },
          { id: 11, patientName: "PACIENTE DEMO DOS", cubicleName: "3" },
          { id: 12, patientName: "PACIENTE ESPECIAL FX3", cubicleName: "2" },
        ]}
        callingPaused={isPaused}
        announcer={{
          currentCall: isCalling ? {
            patientName: "MARÍA FERNANDA LÓPEZ HERNÁNDEZ",
            cubicleName: "5",
          } : null,
          speaking: false,
        }}
        phrase="Cuidamos de ti con tecnología y calidad humana"
        audioEnabled={true}
        onEnableAudio={() => {}}
      />
    </div>
  );
}

// QA-only page: never served in production builds.
export async function getStaticProps() {
  if (process.env.NODE_ENV === "production") {
    return { notFound: true };
  }
  return { props: {} };
}
