import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { ACESFilmicToneMapping } from "three";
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
        gl={{
          alpha: true,
          antialias: true,
          toneMapping: ACESFilmicToneMapping,
          toneMappingExposure: 1.15,
        }}
        camera={{ position: [0, 0.15, 0.6], fov: 42 }}
        style={{ background: "transparent" }}
      >
        {/* Cinematic three-point lighting: warm key, cool fill, brand-cyan rim */}
        <hemisphereLight args={["#cfe7ff", "#1a2740", 0.55]} />
        <directionalLight
          position={[1.4, 2.2, 2.2]}
          intensity={1.6}
          color="#fff1e0"
          castShadow={false}
        />
        <directionalLight position={[-2.2, 0.6, 1.6]} intensity={0.45} color="#bcd7ff" />
        <directionalLight position={[0, 1.6, -2.2]} intensity={0.9} color="#22d3ee" />

        <Suspense fallback={null}>
          <AvatarModel announcer={announcer} />
        </Suspense>
      </Canvas>
    </div>
  );
}
