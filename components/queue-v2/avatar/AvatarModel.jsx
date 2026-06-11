import { useRef, useEffect } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { createLipSyncDriver } from "./useLipSync";
import { VISEME_NAMES, OPEN_VOWELS } from "./visemeMap";

useGLTF.preload("/models/avatar.glb");

// Vertical offset that frames the full-body RPM model (feet at y=0, head ~1.65)
// so the head lands near the camera's eye line.
const BASE_Y = -1.6;

// All viseme channels we drive (used to lerp the inactive ones back toward 0).
const ALL_VISEMES = [...VISEME_NAMES, "jawOpen"];

/**
 * Apply one frame of lip-sync.
 *
 * Each frame: relax every viseme channel toward 0 (lerp 0.35), then push the
 * single active viseme toward its target weight (lerp 0.5). Open vowels also add
 * proportional jawOpen so the mouth physically opens, not just reshapes.
 *
 * @param {Float32Array} influences morphTargetInfluences (write by-ref)
 * @param {Object} dict morphTargetDictionary { name: index }
 * @param {{ viseme: string, weight: number }} frame driver sample for this tick
 */
function applyMouthFrame(influences, dict, frame) {
  // Relax all viseme channels toward rest.
  for (let i = 0; i < ALL_VISEMES.length; i++) {
    const idx = dict[ALL_VISEMES[i]];
    if (idx !== undefined) {
      influences[idx] = THREE.MathUtils.lerp(influences[idx] ?? 0, 0, 0.35);
    }
  }

  if (!frame || frame.weight <= 0 || frame.viseme === "viseme_sil") return;

  // Drive the active viseme toward its weight.
  const idx = dict[frame.viseme];
  if (idx !== undefined) {
    influences[idx] = THREE.MathUtils.lerp(
      influences[idx] ?? 0,
      frame.weight,
      0.5
    );
  }

  // Open vowels also open the jaw.
  if (OPEN_VOWELS.has(frame.viseme)) {
    const jawIdx = dict["jawOpen"];
    if (jawIdx !== undefined) {
      influences[jawIdx] = THREE.MathUtils.lerp(
        influences[jawIdx] ?? 0,
        frame.weight * 0.35,
        0.5
      );
    }
  }
}

/**
 * AvatarModel
 * Renders the Wolf3D (RPM) half-body avatar with idle behaviors:
 * - Eye blink (eyeBlinkLeft / eyeBlinkRight)
 * - Breathing (subtle sine on root group Y position)
 * - Head micro-sway (sine rotation on whole group if head bone not found)
 * - Talking placeholder when announcer.speaking is true
 */
export default function AvatarModel({ announcer }) {
  const speaking = announcer?.speaking ?? false;
  const ttsResult = announcer?.ttsResult ?? null;

  const { scene } = useGLTF("/models/avatar.glb");

  // Collect all skinned meshes that have morphTargetDictionary
  const morphMeshesRef = useRef([]);
  const groupRef = useRef();
  const headBoneRef = useRef(null);

  // Lip-sync driver — created once, fed via setSource/clear on speaking edges.
  const driverRef = useRef(null);
  if (driverRef.current === null) {
    driverRef.current = createLipSyncDriver();
  }

  // Feed the driver when speaking begins, clear it when it ends.
  // We depend on ttsResult too so the elevenlabs audio/alignment (published at
  // playback start) reaches the driver as soon as it's available.
  useEffect(() => {
    const driver = driverRef.current;
    if (speaking && ttsResult) {
      driver.setSource({
        engine: ttsResult.engine,
        audio: ttsResult.audio,
        alignment: ttsResult.alignment,
        text: ttsResult.text,
      });
    } else if (!speaking) {
      driver.clear();
    }
  }, [speaking, ttsResult]);

  // Blink state
  const blinkRef = useRef({
    nextBlink: Math.random() * 2 + 3, // first blink in 3-5s
    blinkPhase: 0, // 0=idle, 1=closing, 2=opening
    blinkT: 0,
  });

  // Eye saccades: small random gaze shifts make the face read as alive.
  // Driven via the LeftEye/RightEye bones (RPM rig).
  const saccadeRef = useRef({
    nextAt: 1.5,
    targetYaw: 0,
    targetPitch: 0,
  });
  const eyeBonesRef = useRef([]);

  // Gather morph meshes once on mount
  useEffect(() => {
    const meshes = [];
    eyeBonesRef.current = [];
    scene.traverse((obj) => {
      if (
        obj.isSkinnedMesh &&
        obj.morphTargetDictionary &&
        Object.keys(obj.morphTargetDictionary).length > 0
      ) {
        meshes.push(obj);
      }
      // Try to find the head bone for micro-sway
      if (
        obj.isBone &&
        (obj.name === "Head" || obj.name === "head" || obj.name.includes("Head"))
      ) {
        headBoneRef.current = obj;
      }
      // The GLB ships in T-pose (rigging neutral); rest the arms at the sides.
      if (obj.isBone && obj.name === "LeftArm") obj.rotation.z = 1.4;
      if (obj.isBone && obj.name === "RightArm") obj.rotation.z = -1.4;
      if (obj.isBone && obj.name === "LeftForeArm") obj.rotation.z = 0.15;
      if (obj.isBone && obj.name === "RightForeArm") obj.rotation.z = -0.15;
      if (obj.isBone && (obj.name === "LeftEye" || obj.name === "RightEye")) {
        eyeBonesRef.current.push(obj);
      }
    });
    morphMeshesRef.current = meshes;
  }, [scene]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const meshes = morphMeshesRef.current;

    // ── Breathing: subtle Y sine on root group ──────────────────────────────
    if (groupRef.current) {
      const breathY = Math.sin(t * (Math.PI * 2) / 4) * 0.004;
      groupRef.current.position.y = BASE_Y + breathY;

      // ── Head micro-sway ─────────────────────────────────────────────────
      const swayTarget = speaking
        ? Math.sin(t * 1.4) * 0.01 // lean toward camera when speaking
        : Math.sin(t * 0.7) * 0.02;

      if (headBoneRef.current) {
        headBoneRef.current.rotation.y = THREE.MathUtils.lerp(
          headBoneRef.current.rotation.y,
          swayTarget,
          delta * 1.5
        );
        // Lean forward slightly when speaking
        const pitchTarget = speaking ? -0.04 : 0;
        headBoneRef.current.rotation.x = THREE.MathUtils.lerp(
          headBoneRef.current.rotation.x,
          pitchTarget,
          delta * 2
        );
      } else {
        groupRef.current.rotation.y = THREE.MathUtils.lerp(
          groupRef.current.rotation.y,
          swayTarget,
          delta * 1.5
        );
      }
    }

    // ── Eye saccades: quick random gaze shifts, recentering while speaking ──
    const saccade = saccadeRef.current;
    if (t >= saccade.nextAt) {
      saccade.nextAt = t + 1 + Math.random() * 3; // next shift in 1-4s
      if (speaking) {
        // Look at the "camera" (the patient) while announcing.
        saccade.targetYaw = 0;
        saccade.targetPitch = 0;
      } else {
        saccade.targetYaw = (Math.random() - 0.5) * 0.12;
        saccade.targetPitch = (Math.random() - 0.5) * 0.06;
      }
    }
    eyeBonesRef.current.forEach((eye) => {
      eye.rotation.y = THREE.MathUtils.lerp(eye.rotation.y, saccade.targetYaw, delta * 10);
      eye.rotation.x = THREE.MathUtils.lerp(eye.rotation.x, saccade.targetPitch, delta * 10);
    });

    // ── Blink & morph targets ───────────────────────────────────────────────
    if (meshes.length === 0) return;

    // Blink logic
    const blink = blinkRef.current;
    blink.nextBlink -= delta;
    if (blink.nextBlink <= 0 && blink.blinkPhase === 0) {
      blink.blinkPhase = 1; // start closing
      blink.blinkT = 0;
    }

    let blinkValue = 0;
    if (blink.blinkPhase === 1) {
      // Closing: 0 → 1 over ~75ms
      blink.blinkT += delta;
      blinkValue = Math.min(1, blink.blinkT / 0.075);
      if (blinkValue >= 1) {
        blink.blinkPhase = 2;
        blink.blinkT = 0;
      }
    } else if (blink.blinkPhase === 2) {
      // Opening: 1 → 0 over ~75ms
      blink.blinkT += delta;
      blinkValue = Math.max(0, 1 - blink.blinkT / 0.075);
      if (blinkValue <= 0) {
        blink.blinkPhase = 0;
        blink.nextBlink = Math.random() * 2 + 3; // next blink in 3-5s
      }
    }

    // Sample the lip-sync driver once per frame (shared across all meshes).
    // When not speaking the driver is cleared, so it returns silence and the
    // mouth relaxes to rest inside applyMouthFrame.
    const now =
      typeof performance !== "undefined" ? performance.now() : t * 1000;
    const mouthFrame = speaking
      ? driverRef.current.sample(now)
      : null;

    // Apply blink + mouth to all morph meshes
    meshes.forEach((mesh) => {
      const influences = mesh.morphTargetInfluences;
      const d = mesh.morphTargetDictionary;

      // Blink
      const blinkL = d["eyeBlinkLeft"];
      const blinkR = d["eyeBlinkRight"];
      if (blinkL !== undefined) influences[blinkL] = blinkValue;
      if (blinkR !== undefined) influences[blinkR] = blinkValue;

      // Resting warmth: a faint smile, slightly stronger while idle.
      const smileTarget = speaking ? 0.06 : 0.14;
      const smileL = d["mouthSmileLeft"];
      const smileR = d["mouthSmileRight"];
      if (smileL !== undefined) {
        influences[smileL] = THREE.MathUtils.lerp(influences[smileL] ?? 0, smileTarget, 0.06);
      }
      if (smileR !== undefined) {
        influences[smileR] = THREE.MathUtils.lerp(influences[smileR] ?? 0, smileTarget, 0.06);
      }

      // Mouth (real lip-sync — Phase 4)
      applyMouthFrame(influences, d, mouthFrame);
    });
  });

  return (
    <group ref={groupRef} position={[0, BASE_Y, 0]}>
      <primitive object={scene} />
    </group>
  );
}
