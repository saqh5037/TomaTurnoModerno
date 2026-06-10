import { AnimatePresence, motion } from "framer-motion";
import { OctagonPause } from "lucide-react";
import styles from "../styles/queueV2.module.css";

/**
 * Banner de llamados pausados. Reemplaza el emoji 🛑 del original
 * por un ícono SVG de lucide.
 */
export default function StatusBanner({ paused }) {
  return (
    <AnimatePresence>
      {paused && (
        <motion.div
          className={styles.pausedBanner}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.3 }}
        >
          <OctagonPause size={26} strokeWidth={2.2} />
          LLAMADOS PAUSADOS — Los anuncios están temporalmente suspendidos
        </motion.div>
      )}
    </AnimatePresence>
  );
}
