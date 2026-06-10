import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import AvatarModel from "./AvatarModel";
import AvatarFallback from "./AvatarFallback";
import useAvatarHealth from "./useAvatarHealth";
import styles from "../styles/queueV2.module.css";

/**
 * Avatar3D — top-level avatar component.
 * Imported via next/dynamic (ssr:false) in CallingStage to keep three.js
 * off the server render path.
 *
 * @param {{ announcer?: { speaking: boolean } }} props
 */
export default function Avatar3D({ announcer }) {
  const { healthy } = useAvatarHealth();

  if (!healthy) {
    return <AvatarFallback />;
  }

  return (
    <div className={styles.avatarCanvas}>
      <Canvas
        dpr={[1, 1.5]}
        shadows={false}
        gl={{ alpha: true, antialias: true }}
        camera={{ position: [0, 0.15, 0.6], fov: 42 }}
        style={{ background: "transparent" }}
      >
        {/* Ambient fill */}
        <ambientLight intensity={0.7} />
        {/* Key light from slightly above-left */}
        <directionalLight
          position={[1.2, 2.5, 2]}
          intensity={1.1}
          castShadow={false}
        />
        {/* Subtle rim from the right */}
        <directionalLight position={[-1.5, 1, -1]} intensity={0.3} />

        <Suspense fallback={null}>
          <AvatarModel announcer={announcer} />
        </Suspense>
      </Canvas>
    </div>
  );
}
