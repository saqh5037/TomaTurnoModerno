import { AnimatePresence, motion } from "framer-motion";
import { Volume2 } from "lucide-react";
import styles from "../styles/queueV2.module.css";

/**
 * Banner no-bloqueante para activar el audio del llamado.
 * La pantalla funciona sin audio; este banner solo aparece si el
 * auto-enable de kiosco falló.
 */
export default function AudioEnablePrompt({ visible, onEnable }) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className={styles.audioPrompt}
          onClick={onEnable}
          initial={{ y: -60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -60, opacity: 0 }}
          transition={{ duration: 0.35 }}
        >
          <Volume2 size={22} strokeWidth={2.4} />
          Toque aquí para activar el audio del llamado
        </motion.div>
      )}
    </AnimatePresence>
  );
}
