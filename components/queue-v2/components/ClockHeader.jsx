import { Activity } from "lucide-react";
import styles from "../styles/queueV2.module.css";

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

function formatTime(date) {
  const h = date.getHours().toString().padStart(2, "0");
  const m = date.getMinutes().toString().padStart(2, "0");
  const s = date.getSeconds().toString().padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function formatDate(date) {
  const day = date.getDate().toString().padStart(2, "0");
  return `${day} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export default function ClockHeader({ currentTime, paused }) {
  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <div className={styles.brandMark}>
          <Activity size={26} strokeWidth={2.2} />
        </div>
        <div className={styles.brandText}>
          <span className={styles.brandTitle}>GESTIÓN DE TURNOS</span>
          <span className={styles.brandSub}>
            Instituto Nacional de Enfermedades Respiratorias
          </span>
        </div>
      </div>

      <div className={styles.headerStatus}>
        <div className={styles.statusPill}>
          <span
            className={`${styles.statusDot} ${paused ? styles.statusDotPaused : ""}`}
          />
          {paused ? "Pausado" : "En línea"}
        </div>
        <div className={styles.clock}>
          <span className={styles.clockTime}>
            {currentTime ? formatTime(currentTime) : "--:--:--"}
          </span>
          <span className={styles.clockDate}>
            {currentTime ? formatDate(currentTime) : ""}
          </span>
        </div>
      </div>
    </header>
  );
}
