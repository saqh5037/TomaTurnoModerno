/**
 * Rendered when WebGL is unavailable or FPS is too low.
 * Returns null — the existing idle stage content (glow, count, hint)
 * remains fully visible behind the slot, so the screen stays functional.
 */
export default function AvatarFallback() {
  return null;
}
