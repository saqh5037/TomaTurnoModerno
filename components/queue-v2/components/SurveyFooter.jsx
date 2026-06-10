import { AnimatePresence, motion } from "framer-motion";
import QRCode from "react-qr-code";
import { Users } from "lucide-react";
import styles from "../styles/queueV2.module.css";

const SURVEY_URL = "https://redcap-iner.com.mx/surveys/?s=KXTEHHDT8C";

export default function SurveyFooter({ phrase, overflowCount }) {
  return (
    <footer className={styles.footer}>
      <div className={styles.surveyBlock}>
        <div className={styles.qrWrap}>
          <QRCode size={64} value={SURVEY_URL} viewBox="0 0 256 256" />
        </div>
        <div className={styles.surveyText}>
          <span className={styles.surveyTitle}>Califica el servicio</span>
          <span className={styles.surveySub}>Escanea el código</span>
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.p
          key={phrase}
          className={styles.phrase}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.5 }}
        >
          {phrase}
        </motion.p>
      </AnimatePresence>

      {overflowCount > 0 && (
        <div className={styles.footerCount}>
          <Users size={16} strokeWidth={2.4} />
          +{overflowCount} en espera
        </div>
      )}
    </footer>
  );
}
