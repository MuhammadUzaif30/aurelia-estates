"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, useTexture } from "@react-three/drei";
import { Suspense, useEffect, useRef } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

function Panorama({ url, onReady }: { url: string; onReady: () => void }) {
  const texture = useTexture(url, (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
  });
  useEffect(onReady, [onReady]);
  return (
    // Viewed from inside: BackSide renders the inner faces; x-scale -1 un-mirrors the image
    // (three.js auto-flips culling for negative scale, so the scale alone would not do it)
    <mesh scale={[-1, 1, 1]}>
      <sphereGeometry args={[50, 96, 64]} />
      <meshBasicMaterial map={texture} side={THREE.BackSide} toneMapped={false} />
    </mesh>
  );
}

// Wheel/pinch zoom by narrowing the field of view (moving the camera inside a
// panorama would distort it).
function FovZoom() {
  const gl = useThree((s) => s.gl);
  const target = useRef(70);
  useEffect(() => {
    const el = gl.domElement;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      target.current = THREE.MathUtils.clamp(target.current + e.deltaY * 0.03, 30, 90);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [gl]);
  useFrame((state, dt) => {
    const camera = state.camera as THREE.PerspectiveCamera;
    const next = THREE.MathUtils.damp(camera.fov, target.current, 6, dt);
    if (Math.abs(next - camera.fov) > 0.01) {
      camera.fov = next;
      camera.updateProjectionMatrix();
    }
  });
  return null;
}

export default function TourScene({ url, onReady }: { url: string; onReady: () => void }) {
  const controls = useRef<OrbitControlsImpl>(null);
  return (
    <Canvas camera={{ fov: 70, position: [0, 0, 0.1] }} dpr={[1, 2]} data-lenis-prevent>
      <Suspense fallback={null}>
        <Panorama url={url} onReady={onReady} />
      </Suspense>
      <OrbitControls
        ref={controls}
        enableZoom={false}
        enablePan={false}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={-0.35}
        autoRotate
        autoRotateSpeed={0.35}
        onStart={() => controls.current && (controls.current.autoRotate = false)}
      />
      <FovZoom />
    </Canvas>
  );
}
