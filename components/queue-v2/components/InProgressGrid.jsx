import { AnimatePresence, motion } from "framer-motion";
import { HeartPulse } from "lucide-react";
import styles from "../styles/queueV2.module.css";

/**
 * Tira horizontal de cubículos en atención. Cada card: "Cubículo N -> paciente".
 */
export default function InProgressGrid({ inProgressTurns }) {
  const visible = inProgressTurns.slice(0, 3);
  const overflow = inProgressTurns.length - visible.length;

  return (
    <section className={styles.inProgress}>
      <div className={styles.inProgressHead}>
        <HeartPulse size={17} strokeWidth={2.4} />
        Pacientes en atención · {inProgressTurns.length}
        {overflow > 0 && (
          <span className={styles.inProgressOverflow}>+{overflow} más</span>
        )}
      </div>

      {visible.length === 0 ? (
        <div className={styles.inProgressEmpty}>No hay pacientes en atención</div>
      ) : (
        <div className={styles.inProgressTrack}>
          <AnimatePresence initial={false} mode="popLayout">
            {visible.map((turn) => (
              <motion.div
                key={turn.id}
                layout
                className={styles.cubicleCard}
                initial={{ opacity: 0, y: 24, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.96 }}
                transition={{ type: "spring", stiffness: 220, damping: 26 }}
              >
                <div className={styles.cubicleTag}>
                  <span className={styles.cubicleTagLabel}>Cubículo</span>
                  <span className={styles.cubicleTagNum}>{turn.cubicleName || "-"}</span>
                </div>
                <span className={styles.cubicleName} title={turn.patientName}>
                  {turn.patientName}
                </span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </section>
  );
}
