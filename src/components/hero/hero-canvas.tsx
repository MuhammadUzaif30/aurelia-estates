"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, N8AO, Vignette } from "@react-three/postprocessing";
import { useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { VillaScene, type TimeMode } from "./villa-scene";

/** Calls back once a few frames have actually been drawn (shaders compiled, AO warmed up). */
function FirstFrames({ onReady }: { onReady: () => void }) {
  const frames = useRef(0);
  useFrame(() => {
    if (++frames.current === 4) onReady();
  });
  return null;
}

// Split out so three.js, R3F and postprocessing load only when the hero mounts.
export default function HeroCanvas({
  progress,
  mode,
  pointer,
  initialQuality,
  active,
  onReady,
}: {
  progress: RefObject<number>;
  mode: RefObject<TimeMode>;
  pointer: RefObject<{ x: number; y: number }>;
  initialQuality: "high" | "low";
  active: boolean;
  onReady: () => void;
}) {
  const [quality, setQuality] = useState(initialQuality);
  const [dpr, setDpr] = useState(initialQuality === "high" ? 1.75 : 1);

  return (
    <Canvas
      shadows={quality === "high"}
      dpr={dpr}
      frameloop={active ? "always" : "never"} // pause rendering when off-screen
      camera={{ fov: 32, near: 0.5, far: 6000, position: [0, 6, 28] }}
      gl={{ antialias: false, powerPreference: "high-performance", toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      aria-hidden
    >
      {/* Adaptive quality: drop resolution, shadows and bloom if FPS stays low */}
      <PerformanceMonitor
        onDecline={() => {
          setDpr(1);
          setQuality("low");
        }}
        onIncline={() => setDpr((d) => Math.min(d + 0.25, 1.75))}
        flipflops={3}
      >
        <VillaScene progress={progress} mode={mode} pointer={pointer} quality={quality} />
        <FirstFrames onReady={onReady} />
        <EffectComposer multisampling={quality === "high" ? 4 : 0} enableNormalPass={false}>
          {/* Ambient occlusion grounds furniture, slabs and walls: biggest realism win per ms */}
          <N8AO enabled={quality === "high"} aoRadius={2.2} intensity={2.6} distanceFalloff={1.2} quality="medium" halfRes />
          <Bloom mipmapBlur intensity={quality === "high" ? 1.1 : 0.6} luminanceThreshold={1} luminanceSmoothing={0.2} />
          <Vignette eskil={false} offset={0.25} darkness={0.7} />
        </EffectComposer>
      </PerformanceMonitor>
    </Canvas>
  );
}
