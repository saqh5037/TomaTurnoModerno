import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { BellRing } from "lucide-react";
import AvatarVideo from "../avatar-video/AvatarVideo";
import TipsCarousel from "./TipsCarousel";
import ContentStage from "../content/ContentStage";
import { TIPS } from "../tipsConfig";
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

const layerFade = { duration: 0.6, ease: [0.22, 1, 0.36, 1] };

/**
 * Main stage of the calling screen.
 * - Idle: the patient-guidance carousel is the protagonist (rotation pauses
 *   during calls). The nurse is NOT visible in idle.
 * - Calling: the nurse video mounts on demand and enters from the
 *   waiting-room backdrop (fade + scale), waits through the bells with her
 *   idle loop, crossfades to the talking loop while the voice speaks, and
 *   exits together with the overlay. The ~7s bell phase between `ringing`
 *   and `speaking` covers video decode warm-up, so the crossfade stays
 *   gapless even though she mounts per call.
 *
 * Receives `announcer` ({ currentCall, speaking, audioState, ttsResult }) and,
 * optionally, `content` from useScreenContent. Idle with a selected content
 * item shows ContentStage over the tips (crossfade in); EMPTY / FALLBACK /
 * GRACE show the tips exactly as before. During a call the content layer is
 * hidden instantly (its media is already unmounted by the machine).
 */
export default function CallingStage({ announcer, content }) {
  const { currentCall } = announcer;
  const isCalling = Boolean(currentCall);
  const showContent = Boolean(content?.current) && !isCalling;
  const reduceMotion = useReducedMotion();
  const fade = reduceMotion ? { duration: 0 } : layerFade;

  return (
    <div className={styles.stage}>
      <motion.div
        className={styles.stageLayer}
        initial={false}
        animate={{ opacity: showContent ? 0 : 1 }}
        transition={fade}
      >
        <TipsCarousel slides={TIPS} paused={isCalling || showContent} />
      </motion.div>

      {content && (
        <motion.div
          className={styles.stageLayer}
          initial={false}
          animate={{ opacity: showContent ? 1 : 0 }}
          transition={showContent ? fade : { duration: 0 }}
          aria-hidden={!showContent}
        >
          <ContentStage content={content} isCalling={isCalling} />
        </motion.div>
      )}

      {/* Nurse — mounts only while a call is active, above the overlay */}
      <AnimatePresence>
        {isCalling && (
          <motion.div
            className={styles.avatarCalling}
            initial={{ opacity: 0, scale: 0.82, y: 28 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 20 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          >
            <AvatarVideo announcer={announcer} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Calling overlay (takeover). The backdrop does NOT cover the nurse:
          her wrapper has z-index 10001 > overlay 9999. */}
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
