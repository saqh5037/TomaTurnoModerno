import styles from "../styles/queueV2.module.css";

/**
 * Institutional logo. Drop the official INER emblem at
 * /public/queue-v2/brand/iner-logo.png and point LOGO_SRC at it — no other
 * change needed. Until then we show the Secretaría de Salud federal lockup.
 */
const LOGO_SRC = "/queue-v2/brand/salud-logo.png";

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
        <div className={styles.brandLogoCapsule}>
          {/* eslint-disable-next-line @next/next/no-img-element -- small local institutional asset */}
          <img
            className={styles.brandLogo}
            src={LOGO_SRC}
            alt="Secretaría de Salud"
          />
        </div>
        <div className={styles.brandText}>
          <span className={styles.brandTitle}>
            <span className={styles.brandInerBadge}>INER</span>
            {" "}Toma de Muestras
          </span>
          <span className={styles.brandSub}>
            Instituto Nacional de Enfermedades Respiratorias
            {" "}&ldquo;Ismael Cosío Villegas&rdquo;
          </span>
        </div>
      </div>

      <div className={styles.headerStatus}>
        <div className={`${styles.statusPill} ${paused ? styles.statusPillPaused : ""}`}>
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
