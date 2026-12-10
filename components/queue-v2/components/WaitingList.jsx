import { AnimatePresence, motion } from "framer-motion";
import { Clock, Accessibility, Hourglass, ChevronUp } from "lucide-react";
import styles from "../styles/queueV2.module.css";

const PRIORITY_TYPES = ["MuyEspecial", "Prioritario", "PrioritarioRiesgo", "Special"];

function rowClass(turn) {
  if (turn.isDeferred) return styles.waitRowDeferred;
  if (turn.tipoAtencion === "RiesgoCaida") return styles.waitRowRisk;
  if (PRIORITY_TYPES.includes(turn.tipoAtencion)) return styles.waitRowPriority;
  return "";
}

function RowIcon({ turn }) {
  if (turn.isDeferred) {
    return (
      <span className={`${styles.rowIcon} ${styles.rowIconDeferred}`}>
        <Hourglass size={30} strokeWidth={2} />
      </span>
    );
  }
  if (turn.tipoAtencion === "RiesgoCaida") {
    return (
      <span className={`${styles.rowIcon} ${styles.rowIconRisk}`}>
        <Accessibility size={32} strokeWidth={2} />
      </span>
    );
  }
  if (PRIORITY_TYPES.includes(turn.tipoAtencion)) {
    return (
      <span className={`${styles.rowIcon} ${styles.rowIconPriority}`}>
        <Accessibility size={32} strokeWidth={2} />
      </span>
    );
  }
  return null;
}

export default function WaitingList({ pendingTurns }) {
  const visible = pendingTurns.slice(0, 6);
  const overflow = pendingTurns.length - 6;

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <span className={`${styles.panelHeadIcon} ${styles.panelHeadIconAmber}`}>
          <Clock size={22} strokeWidth={2.2} />
        </span>
        <span className={styles.panelTitle}>Pacientes en espera</span>
        <span className={`${styles.countBadge} ${styles.countBadgeAmber}`}>
          {pendingTurns.length}
        </span>
      </div>

      <div className={styles.panelBody}>
        {pendingTurns.length === 0 ? (
          <div className={styles.emptyState}>
            <span className={styles.emptyStateIcon}>
              <Clock size={36} strokeWidth={1.6} />
            </span>
            No hay pacientes en espera
          </div>
        ) : (
          <AnimatePresence initial={false} mode="popLayout">
            {visible.map((turn) => (
              <motion.div
                key={turn.id}
                layout
                className={`${styles.waitRow} ${rowClass(turn)}`}
                initial={{ opacity: 0, x: 36, scale: 0.98 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -24, scale: 0.98 }}
                transition={{ type: "spring", stiffness: 220, damping: 26 }}
              >
                {turn.assignedTurn != null && (
                  <span className={styles.turnBadge}>{turn.assignedTurn}</span>
                )}
                <RowIcon turn={turn} />
                <span className={styles.waitName}>{turn.patientName}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        )}

        {overflow > 0 && (
          <div className={styles.moreBadge}>
            <ChevronUp
              size={16}
              strokeWidth={2.4}
              style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }}
            />
            +{overflow} pacientes más en espera
          </div>
        )}
      </div>
    </section>
  );
}
