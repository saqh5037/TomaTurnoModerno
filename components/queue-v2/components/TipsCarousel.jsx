import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import styles from "../styles/queueV2.module.css";

/**
 * Rotating patient-guidance slides — the idle protagonist of the TV screen.
 *
 * - Rotation pauses while a call is active (`paused`) and resumes on the same
 *   slide, so an announcement never steals a half-read tip.
 * - Upcoming images are pre-fetched with Image() so the crossfade never
 *   flashes an empty frame on kiosk hardware.
 */
export default function TipsCarousel({ slides, paused, intervalMs = 11000 }) {
  const [index, setIndex] = useState(0);
  const preloadedRef = useRef(new Set());

  useEffect(() => {
    if (paused || slides.length < 2) return undefined;
    const t = setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, intervalMs);
    return () => clearInterval(t);
  }, [paused, slides.length, intervalMs]);

  // Pre-fetch the next image one rotation ahead
  useEffect(() => {
    const next = slides[(index + 1) % slides.length];
    if (!next || preloadedRef.current.has(next.image)) return;
    preloadedRef.current.add(next.image);
    const img = new Image();
    img.src = next.image;
  }, [index, slides]);

  const slide = slides[index];
  if (!slide) return null;

  return (
    <div className={styles.tipsCarousel} aria-live="off">
      <AnimatePresence mode="wait">
        <motion.div
          key={slide.id}
          className={styles.tipSlide}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className={styles.tipImageWrap}>
            {/* eslint-disable-next-line @next/next/no-img-element -- local static slide assets; next/image adds nothing on a kiosk */}
            <img className={styles.tipImage} src={slide.image} alt="" />
          </div>
          <div className={styles.tipText}>
            <span className={styles.tipKicker}>
              Indicaciones para tu toma de muestra
            </span>
            <span className={styles.tipTitle}>{slide.title}</span>
            <span className={styles.tipBody}>{slide.body}</span>
          </div>
        </motion.div>
      </AnimatePresence>

      <div className={styles.tipDots}>
        {slides.map((s, i) => (
          <span
            key={s.id}
            className={`${styles.tipDot} ${i === index ? styles.tipDotActive : ""}`}
          />
        ))}
      </div>
    </div>
  );
}
