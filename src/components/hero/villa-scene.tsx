"use client";

import { useFrame } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, Sky } from "@react-three/drei";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { Sky as SkyImpl } from "three-stdlib";

/**
 * A procedural modernist villa. Everything is built from primitives so there
 * are no model downloads or licences, and each storey is its own group so the
 * house can "explode" floor by floor to reveal the interiors.
 *
 * One scalar drives the whole lighting rig: timeOfDay (0 sunrise → 0.5 noon →
 * ~0.9 sunset → 1 night). Scroll progress drives camera, explode and time.
 */

export type TimeMode = "auto" | "day" | "night";

const smoothstep = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ── Materials (shared instances keep draw-call state changes low) ───────────
// Module-level: the scene mounts once, and useFrame mutates these every frame
// (React state would be far too slow for per-frame values).
function createMaterials() {
  return {
      render: new THREE.MeshStandardMaterial({ color: "#eeebe5", roughness: 0.85 }),
      concrete: new THREE.MeshStandardMaterial({ color: "#c9c3b9", roughness: 0.9 }),
      stone: new THREE.MeshStandardMaterial({ color: "#2f2c28", roughness: 0.75 }),
      wood: new THREE.MeshStandardMaterial({ color: "#8b5d3d", roughness: 0.55 }),
      floor: new THREE.MeshStandardMaterial({ color: "#b9a58a", roughness: 0.6 }),
      fabric: new THREE.MeshStandardMaterial({ color: "#d8d0c2", roughness: 1 }),
      dark: new THREE.MeshStandardMaterial({ color: "#1c1b1a", roughness: 0.4 }),
      glass: new THREE.MeshPhysicalMaterial({
        color: "#a9c3cf",
        metalness: 0.2,
        roughness: 0.04,
        transparent: true,
        opacity: 0.28,
        envMapIntensity: 2.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      water: new THREE.MeshStandardMaterial({
        color: "#1f8aa0",
        roughness: 0.04,
        metalness: 0.35,
        emissive: new THREE.Color("#22d3ee"),
        emissiveIntensity: 0,
      }),
      lawn: new THREE.MeshStandardMaterial({ color: "#3b4a33", roughness: 1 }),
      deck: new THREE.MeshStandardMaterial({ color: "#a89c8b", roughness: 0.85 }),
      leaf: new THREE.MeshStandardMaterial({ color: "#4d6b3c", roughness: 0.9, flatShading: true }),
      // Interior glow panels: colour is pushed above 1.0 at night so Bloom picks them up
      glow: new THREE.MeshBasicMaterial({ color: "#000000", toneMapped: false }),
  };
}

type M = ReturnType<typeof createMaterials>;
const materials = createMaterials();
const starMat = new THREE.PointsMaterial({ color: "#fff8e7", size: 0.7, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
const fog = new THREE.Fog("#c9b8a3", 45, 160);
const tmp = { sunPos: new THREE.Vector3(), look: new THREE.Vector3(), warm: new THREE.Color(), cool: new THREE.Color(), c: new THREE.Color() };

function Box({
  size,
  position,
  material,
  cast = true,
  receive = true,
}: {
  size: [number, number, number];
  position: [number, number, number];
  material: THREE.Material;
  cast?: boolean;
  receive?: boolean;
}) {
  return (
    <mesh position={position} material={material} castShadow={cast} receiveShadow={receive}>
      <boxGeometry args={size} />
    </mesh>
  );
}

function Sofa({ m, position, rotation = 0 }: { m: M; position: [number, number, number]; rotation?: number }) {
  return (
    <group position={position} rotation-y={rotation}>
      <Box size={[3, 0.45, 1]} position={[0, 0.22, 0]} material={m.fabric} />
      <Box size={[3, 0.5, 0.25]} position={[0, 0.65, -0.38]} material={m.fabric} />
      <Box size={[1.2, 0.35, 0.7]} position={[0, 0.18, 1.3]} material={m.wood} />
    </group>
  );
}

function Bed({ m, position, rotation = 0 }: { m: M; position: [number, number, number]; rotation?: number }) {
  return (
    <group position={position} rotation-y={rotation}>
      <Box size={[2, 0.45, 2.3]} position={[0, 0.22, 0]} material={m.fabric} />
      <Box size={[2.2, 0.9, 0.12]} position={[0, 0.45, -1.15]} material={m.wood} />
      <Box size={[0.5, 0.5, 0.5]} position={[1.5, 0.25, -0.8]} material={m.wood} />
    </group>
  );
}

function Tree({ position, scale = 1, m }: { position: [number, number, number]; scale?: number; m: M }) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 1.2, 0]} castShadow material={m.wood}>
        <cylinderGeometry args={[0.12, 0.18, 2.4, 6]} />
      </mesh>
      <mesh position={[0, 3, 0]} castShadow material={m.leaf}>
        <icosahedronGeometry args={[1.4, 0]} />
      </mesh>
      <mesh position={[0.5, 2.4, 0.3]} castShadow material={m.leaf}>
        <icosahedronGeometry args={[0.9, 0]} />
      </mesh>
    </group>
  );
}

// ── Storeys ─────────────────────────────────────────────────────────────────
// Ground floor: open-plan living, fully glazed to the pool.
function GroundFloor({ m }: { m: M }) {
  return (
    <group>
      <Box size={[15, 0.3, 9]} position={[0, 0.15, 0]} material={m.concrete} />
      <Box size={[13.6, 0.02, 7.6]} position={[0, 0.31, 0]} material={m.floor} cast={false} />
      {/* Feature stone wall that runs through the house */}
      <Box size={[0.6, 3.4, 9]} position={[-7.2, 2, 0]} material={m.stone} />
      <Box size={[14, 3.2, 0.25]} position={[0, 1.9, -4.4]} material={m.render} />
      {/* Glazing */}
      <mesh position={[0.3, 1.9, 4.45]} material={m.glass}>
        <planeGeometry args={[14, 3.2]} />
      </mesh>
      <mesh position={[6.95, 1.9, 0]} rotation-y={Math.PI / 2} material={m.glass}>
        <planeGeometry args={[9, 3.2]} />
      </mesh>
      {/* Mullions */}
      {[-4.5, -1.5, 1.5, 4.5].map((x) => (
        <Box key={x} size={[0.08, 3.2, 0.08]} position={[x, 1.9, 4.45]} material={m.dark} />
      ))}
      {/* Interior */}
      <Sofa m={m} position={[-2.5, 0.32, 0.5]} />
      <Box size={[3.2, 0.9, 1]} position={[3.5, 0.77, -2.6]} material={m.render} /> {/* kitchen island */}
      <Box size={[2.4, 0.06, 1.1]} position={[3.5, 1.1, 1.2]} material={m.wood} /> {/* dining table */}
      {/* Warm light planes behind the glass: they glow at dusk/night */}
      <mesh position={[0, 3.32, 0]} rotation-x={Math.PI / 2} material={m.glow}>
        <planeGeometry args={[12, 6.5]} />
      </mesh>
    </group>
  );
}

// First floor: a cantilevered white volume with bedrooms and a ribbon window.
function FirstFloor({ m }: { m: M }) {
  return (
    <group position={[2.2, 3.5, -0.6]}>
      <Box size={[16, 0.35, 8]} position={[0, 0.17, 0]} material={m.render} />
      <Box size={[15, 0.02, 7.2]} position={[0, 0.36, 0]} material={m.floor} cast={false} />
      <Box size={[16, 3.1, 0.3]} position={[0, 1.9, -3.85]} material={m.render} />
      <Box size={[0.3, 3.1, 8]} position={[7.85, 1.9, 0]} material={m.render} />
      <Box size={[0.3, 3.1, 8]} position={[-7.85, 1.9, 0]} material={m.render} />
      {/* Front: solid bands above/below a ribbon window */}
      <Box size={[16, 0.9, 0.3]} position={[0, 0.8, 3.85]} material={m.render} />
      <Box size={[16, 0.5, 0.3]} position={[0, 3.2, 3.85]} material={m.render} />
      <mesh position={[0, 2.05, 3.86]} material={m.glass}>
        <planeGeometry args={[15.4, 1.8]} />
      </mesh>
      {/* Timber screen */}
      {Array.from({ length: 14 }, (_, i) => (
        <Box key={i} size={[0.08, 1.8, 0.12]} position={[-7.2 + i * 0.35, 2.05, 4.1]} material={m.wood} />
      ))}
      <Bed m={m} position={[-3.5, 0.37, -1.2]} />
      <Bed m={m} position={[3.8, 0.37, -1.2]} />
      <Box size={[0.2, 2.6, 4]} position={[0.2, 1.67, -1.8]} material={m.render} /> {/* partition */}
      <mesh position={[0, 3.3, 0]} rotation-x={Math.PI / 2} material={m.glow}>
        <planeGeometry args={[14, 6]} />
      </mesh>
    </group>
  );
}

// Roof: a thin, deep-overhang slab with a glass-railed terrace.
function Roof({ m }: { m: M }) {
  return (
    <group position={[1.5, 7.1, -0.4]}>
      <Box size={[19, 0.35, 10.5]} position={[0, 0.17, 0]} material={m.render} />
      <mesh position={[0, 0.85, 5.2]} material={m.glass}>
        <planeGeometry args={[19, 1]} />
      </mesh>
      <Box size={[4, 0.6, 1.2]} position={[4, 0.65, 1]} material={m.fabric} />
      <Box size={[0.25, 2.4, 0.25]} position={[-6, 1.5, 2]} material={m.dark} />
    </group>
  );
}

function Site({ m }: { m: M }) {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow material={m.lawn}>
        <circleGeometry args={[70, 48]} />
      </mesh>
      <Box size={[26, 0.12, 8]} position={[3, 0.06, 8.6]} material={m.deck} cast={false} />
      {/* Infinity pool */}
      <Box size={[12, 0.14, 4.4]} position={[4, 0.07, 9]} material={m.water} cast={false} />
      <Box size={[12.4, 0.16, 0.2]} position={[4, 0.08, 11.3]} material={m.concrete} />
      {/* Loungers */}
      {[-6, -3.6].map((x) => (
        <Box key={x} size={[0.9, 0.3, 2]} position={[x, 0.27, 9.2]} material={m.fabric} />
      ))}
      <Tree m={m} position={[-12, 0, 3]} scale={1.3} />
      <Tree m={m} position={[-10, 0, -6]} scale={1.1} />
      <Tree m={m} position={[14, 0, -4]} scale={1.4} />
      <Tree m={m} position={[15, 0, 7]} scale={0.9} />
      <Tree m={m} position={[-15, 0, 10]} scale={1.2} />
    </group>
  );
}

function Stars({ material }: { material: THREE.PointsMaterial }) {
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const n = 1400;
    const pos = new Float32Array(n * 3);
    // Deterministic pseudo-random so renders are stable
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(rand() * 0.95); // upper hemisphere only
      pos.set([Math.sin(phi) * Math.cos(theta) * 180, Math.cos(phi) * 180, Math.sin(phi) * Math.sin(theta) * 180], i * 3);
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);
  return <points geometry={geometry} material={material} />;
}

// ── Scene ───────────────────────────────────────────────────────────────────
export function VillaScene({
  progress,
  mode,
  pointer,
  quality,
}: {
  progress: RefObject<number>;
  mode: RefObject<TimeMode>;
  pointer: RefObject<{ x: number; y: number }>;
  quality: "high" | "low";
}) {
  const m = materials;
  const first = useRef<THREE.Group>(null);
  const roof = useRef<THREE.Group>(null);
  const house = useRef<THREE.Group>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sky = useRef<SkyImpl>(null);
  const interior = useRef<THREE.PointLight>(null);
  const s = useRef({ p: 0, t: 0 }); // smoothed values

  useFrame(({ camera }, delta) => {
    const dt = Math.min(delta, 0.05);
    // Smooth toward targets: scroll feels weighty, mode switches glide
    s.current.p = THREE.MathUtils.damp(s.current.p, progress.current ?? 0, 4, dt);
    const p = s.current.p;
    const targetT = mode.current === "day" ? 0.42 : mode.current === "night" ? 1 : p;
    s.current.t = THREE.MathUtils.damp(s.current.t, targetT, 2.5, dt);
    const t = s.current.t;

    // Explode the storeys apart mid-scroll, then reassemble
    const e = easeInOut(smoothstep(0.2, 0.42, p) - smoothstep(0.55, 0.72, p));
    if (first.current) {
      first.current.position.y = e * 4.2;
      first.current.rotation.y = e * 0.12;
    }
    if (roof.current) {
      roof.current.position.y = e * 9;
      roof.current.rotation.y = -e * 0.1;
    }
    if (house.current) house.current.rotation.y = Math.sin(performance.now() / 6000) * 0.01;

    // Camera: orbit + rise with scroll, gentle parallax from the pointer
    const angle = THREE.MathUtils.lerp(-0.55, 1.25, easeInOut(p));
    const radius = 27 + e * 6 - p * 3;
    const height = 5.5 + p * 4 + e * 7;
    const px = pointer.current?.x ?? 0;
    const py = pointer.current?.y ?? 0;
    camera.position.set(Math.sin(angle + px * 0.06) * radius, height + py * 0.8, Math.cos(angle + px * 0.06) * radius);
    tmp.look.set(1.5, 3 + e * 4.5, 0);
    camera.lookAt(tmp.look);

    // Sun path: east → overhead → west → below the horizon
    const elevation = THREE.MathUtils.degToRad(58 * Math.sin(Math.PI * (t * 1.05 + 0.02)));
    const azimuth = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(75, 285, t));
    tmp.sunPos.set(Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(azimuth));
    const night = smoothstep(0.84, 0.97, t);
    const golden = smoothstep(0.62, 0.86, t) * (1 - night) + (1 - smoothstep(0, 0.14, t)) * 0.8;

    if (sun.current) {
      sun.current.position.copy(tmp.sunPos).multiplyScalar(60);
      sun.current.intensity = Math.max(0, Math.sin(elevation)) * 3.2 + 0.05;
      tmp.warm.set("#ffb36b");
      tmp.cool.set("#fff6e8");
      sun.current.color.copy(tmp.cool).lerp(tmp.warm, golden);
    }
    if (hemi.current) {
      hemi.current.intensity = THREE.MathUtils.lerp(0.9, 0.08, night);
      hemi.current.color.set("#dfe9ff").lerp(tmp.c.set("#2a3550"), night);
    }
    if (sky.current) {
      const u = sky.current.material.uniforms;
      u.sunPosition.value.copy(tmp.sunPos);
      u.rayleigh.value = THREE.MathUtils.lerp(1.2, 3, golden);
      u.turbidity.value = THREE.MathUtils.lerp(6, 10, golden);
    }
    fog.color.set("#d8cdbd").lerp(tmp.c.set("#e9a87a"), golden * 0.7).lerp(tmp.c.set("#070a14"), night);
    starMat.opacity = night;

    // Interiors and pool come alive at dusk; values > 1 feed the Bloom pass
    const glow = smoothstep(0.7, 0.95, t);
    m.glow.color.setRGB(2.4 * glow, 1.55 * glow, 0.8 * glow);
    m.water.emissiveIntensity = glow * 1.6;
    m.glass.opacity = THREE.MathUtils.lerp(0.28, 0.14, glow);
    if (interior.current) interior.current.intensity = glow * 60;
  });

  return (
    <>
      <primitive attach="fog" object={fog} />
      <Sky ref={sky} distance={4500} mieCoefficient={0.005} mieDirectionalG={0.8} />
      <Stars material={starMat} />
      <hemisphereLight ref={hemi} args={["#dfe9ff", "#3b4a33", 0.9]} />
      <directionalLight
        ref={sun}
        castShadow={quality === "high"}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-25}
        shadow-camera-right={25}
        shadow-camera-top={25}
        shadow-camera-bottom={-25}
        shadow-bias={-0.0004}
      />
      <pointLight ref={interior} position={[1, 2.6, 1]} color="#ffb070" distance={22} decay={1.6} intensity={0} />

      {/* Procedural studio environment: reflections on glass and water, no HDR download */}
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={2} position={[0, 10, 10]} scale={[30, 8, 1]} color="#fff4e6" />
        <Lightformer form="rect" intensity={1} position={[-20, 5, -10]} scale={[20, 10, 1]} color="#cfe0ff" />
        <Lightformer form="ring" intensity={1.5} position={[20, 8, 0]} scale={6} color="#ffd2a1" />
      </Environment>

      <group ref={house}>
        <GroundFloor m={m} />
        <group ref={first}>
          <FirstFloor m={m} />
        </group>
        <group ref={roof}>
          <Roof m={m} />
        </group>
      </group>
      <Site m={m} />
      {quality === "low" && <ContactShadows position={[0, 0.02, 0]} opacity={0.5} scale={40} blur={2.4} far={10} />}
    </>
  );
}
