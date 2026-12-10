import { motion } from "framer-motion";
import ClockHeader from "./components/ClockHeader";
import StatusBanner from "./components/StatusBanner";
import CallingStage from "./components/CallingStage";
import WaitingList from "./components/WaitingList";
import InProgressGrid from "./components/InProgressGrid";
import SurveyFooter from "./components/SurveyFooter";
import AudioEnablePrompt from "./components/AudioEnablePrompt";
import styles from "./styles/queueV2.module.css";

const reveal = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0 },
};

const container = {
  hidden: {},
  show: { transition: { staggerChildren: 0.14, delayChildren: 0.15 } },
};

/**
 * Root del layout fullscreen "Mission Control médico".
 * Solo presentación: recibe datos y el seam `announcer` por props.
 */
export default function QueueV2Screen({
  currentTime,
  pendingTurns,
  inProgressTurns,
  callingPaused,
  announcer,
  phrase,
  audioEnabled,
  onEnableAudio,
  content,
}) {
  const overflowCount = Math.max(0, pendingTurns.length - 6);

  return (
    <div className={styles.root}>
      <div className={styles.bgScene} />

      {/* Hidden during a call so the pill never floats over the takeover overlay */}
      <AudioEnablePrompt
        visible={!audioEnabled && !announcer.currentCall}
        onEnable={onEnableAudio}
      />

      <motion.div
        className={styles.stack}
        variants={container}
        initial="hidden"
        animate="show"
      >
        <motion.div variants={reveal}>
          <ClockHeader currentTime={currentTime} paused={callingPaused} />
        </motion.div>

        <StatusBanner paused={callingPaused} />

        <div className={styles.main}>
          <motion.div className={styles.left} variants={reveal}>
            <CallingStage announcer={announcer} content={content} />
            <InProgressGrid inProgressTurns={inProgressTurns} />
          </motion.div>

          <motion.div className={styles.right} variants={reveal}>
            <WaitingList pendingTurns={pendingTurns} />
          </motion.div>
        </div>

        <motion.div variants={reveal}>
          <SurveyFooter phrase={phrase} overflowCount={overflowCount} />
        </motion.div>
      </motion.div>
    </div>
  );
}
