import { memo, useCallback, useLayoutEffect, useRef } from "react";
import { motion } from "framer-motion";
import { traceContent } from "./trace";
import styles from "../styles/queueV2.module.css";

const itemFade = { duration: 0.45, ease: [0.22, 1, 0.36, 1] };

/**
 * One video per play token. `src` is set imperatively so the unmount cleanup
 * can release the decoder (remove src + load) and a StrictMode re-mount can
 * set it again. No autoplay attribute: play() is called once mounted.
 */
function VideoItem({ item, token, audioMode, videoRef, handlers }) {
  const elementRef = useRef(null);

  const setElement = useCallback(
    (element) => {
      if (element) {
        elementRef.current = element;
        videoRef.current = element;
        return;
      }
      if (videoRef.current === elementRef.current) videoRef.current = null;
      elementRef.current = null;
    },
    [videoRef]
  );

  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element) return undefined;
    let disposed = false;

    element.muted = audioMode === "muted";
    element.src = item.url;

    const attempt = (allowMutedRetry) => {
      if (disposed || !handlers.canPlay()) return;
      Promise.resolve(element.play()).catch((error) => {
        if (disposed || !handlers.canPlay()) return;
        // Autoplay with sound blocked: the machine switches to muted and this
        // same element retries muted. Other failures are left to onError or
        // the stall watchdog.
        if (allowMutedRetry && error?.name === "NotAllowedError" && !element.muted) {
          handlers.audioBlocked();
          element.muted = true;
          attempt(false);
        }
      });
    };
    attempt(true);

    return () => {
      disposed = true;
      const wasPlaying = !element.paused;
      element.pause();
      element.muted = true;
      if (wasPlaying) traceContent("video-paused");
      element.removeAttribute("src");
      element.load();
    };
    // Mount-only: a new item or a restart always comes with a new key.
  }, []);

  return (
    <video
      ref={setElement}
      className={styles.contentMedia}
      playsInline
      preload="auto"
      disablePictureInPicture
      onEnded={() => handlers.itemEnded(token)}
      onError={() => handlers.mediaError(token)}
      onPlaying={handlers.progress}
      onTimeUpdate={handlers.progress}
    />
  );
}

/**
 * Educational content for the idle stage. Renders nothing unless the machine
 * selected an item (so during INTERRUPTED and GRACE the media is unmounted
 * and its audio output released).
 *
 * Net (c): if a call is visible while a video is somehow still playing, pause
 * and mute it in the same commit, before the browser paints.
 */
function ContentStage({ content, isCalling }) {
  const { current, videoRef, handlers } = content;

  useLayoutEffect(() => {
    if (!isCalling) return;
    const video = videoRef.current;
    if (!video) return;
    const wasPlaying = !video.paused;
    video.pause();
    video.muted = true;
    if (wasPlaying) traceContent("video-paused");
  }, [isCalling, videoRef]);

  if (!current) return null;
  const { item, playToken, audioMode } = current;

  return (
    <motion.div
      key={playToken}
      className={styles.contentStage}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={itemFade}
    >
      {item.kind === "video" ? (
        <VideoItem
          item={item}
          token={playToken}
          audioMode={audioMode}
          videoRef={videoRef}
          handlers={handlers}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- streamed admin media; next/image adds nothing on a kiosk
        <img
          className={styles.contentMedia}
          src={item.url}
          alt=""
          decoding="async"
          onError={() => handlers.mediaError(playToken)}
        />
      )}
    </motion.div>
  );
}

export default memo(ContentStage);
