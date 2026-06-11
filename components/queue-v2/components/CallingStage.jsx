import { AnimatePresence, motion } from "framer-motion";
import { BellRing } from "lucide-react";
import AvatarVideo from "../avatar-video/AvatarVideo";
import styles from "../styles/queueV2.module.css";

/**
 * Tamaño de fuente del nombre en el overlay de llamado.
 * Portado de getNameFontSize en pages/turns/queue.js (rama lg, en px).
 * Rango 60-130px según longitud.
 */
function getNameFontSize(name) {
  if (!name) return 100;
  const length = name.length;
  if (length <= 15) return 130;
  if (length <= 20) return 110;
  if (length <= 25) return 90;
  if (length <= 30) return 75;
  return 60;
}

/**
 * Main stage of the calling screen.
 * - Idle: photoreal nurse video loop on top, waiting count below.
 * - Calling: fullscreen overlay; the SAME video wrapper (never remounted)
 *   rises above the backdrop and sits centered over the patient name while
 *   the talking loop plays.
 *
 * The avatar wrapper lives outside the overlay and only changes its
 * position/scale/z-index via framer-motion (transform) — videos keep playing
 * the whole time, so the swap is gapless.
 *
 * Receives `announcer` ({ currentCall, speaking, audioState, ttsResult }) —
 * the same seam the old 3D avatar consumed.
 */
export default function CallingStage({ announcer, waitingCount }) {
  const { currentCall } = announcer;
  const isCalling = Boolean(currentCall);

  return (
    <div className={styles.stage}>
      {/* Avatar slot + idle state */}
      <div className={styles.avatarSlot} data-avatar-slot>
        {/* Patient count — stays visible below the avatar in idle */}
        <div className={styles.idleCount}>
          <span className={styles.idleCountNum}>{waitingCount}</span>
          <span className={styles.idleCountLabel}>Pacientes en espera</span>
        </div>
        <span className={styles.idleHint}>
          Por favor, espere a ser llamado por su nombre
        </span>
      </div>

      {/* Nurse video — single mounted pair of loops. The wrapper animates
          between the idle spot (top of stage) and the calling spot (above the
          overlay backdrop, centered over the patient name). Never remounted. */}
      <motion.div
        className={`${styles.avatarStageWrap} ${
          isCalling ? styles.avatarStageWrapCalling : ""
        }`}
        initial={false}
        animate={{
          scale: isCalling ? 1.18 : 1,
          opacity: 1,
        }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <AvatarVideo announcer={announcer} />
      </motion.div>

      {/* Overlay de llamado (takeover). El backdrop NO cubre al avatar: el
          wrapper del avatar tiene z-index 10001 > overlay 9999. */}
      <AnimatePresence>
        {currentCall && (
          <motion.div
            className={styles.overlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
          >
            <motion.div
              className={styles.overlayInner}
              initial={{ scale: 0.92, filter: "blur(12px)", opacity: 0 }}
              animate={{ scale: 1, filter: "blur(0px)", opacity: 1 }}
              exit={{ scale: 0.96, filter: "blur(8px)", opacity: 0 }}
              transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            >
              {/* The big circular bell was replaced by the live avatar hovering
                  above; a small bell badge now sits inline next to "Llamando a". */}
              <div className={styles.overlayLabelRow}>
                <span className={styles.overlayBellInline}>
                  <BellRing size={30} strokeWidth={2} />
                </span>
                <span className={styles.overlayLabel}>Llamando a</span>
              </div>

              <span
                className={styles.overlayName}
                style={{ fontSize: getNameFontSize(currentCall.patientName) }}
                data-text={currentCall.patientName}
              >
                {currentCall.patientName}
              </span>

              <div className={styles.overlayCubicle}>
                <span className={styles.overlayCubicleLabel}>CUBÍCULO</span>
                <span className={styles.overlayCubicleNum}>
                  {currentCall.cubicleName || "-"}
                </span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
