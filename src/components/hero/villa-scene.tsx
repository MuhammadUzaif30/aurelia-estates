"use client";

import { useFrame } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";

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
const fog = new THREE.Fog("#c9b8a3", 40, 175);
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
        <circleGeometry args={[300, 64]} />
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

// ── Sky: art-directed gradient dome with a glowing sun ─────────────────────
// Physically-based sky shaders look washed out at low sun angles; a hand-tuned
// palette per time of day reads far more cinematic.
type Palette = { at: number; top: string; horizon: string; ground: string; sun: string };
const PALETTES: Palette[] = [
  { at: 0.0, top: "#27355f", horizon: "#f2a679", ground: "#3a2f2c", sun: "#ffc68f" }, // dawn
  { at: 0.22, top: "#3d6fb0", horizon: "#e9d6bf", ground: "#3d3a30", sun: "#fff0d6" }, // morning
  { at: 0.5, top: "#2f6db8", horizon: "#cfe2f0", ground: "#39402f", sun: "#fffaf0" }, // noon
  { at: 0.78, top: "#33406f", horizon: "#f39a57", ground: "#3a2c22", sun: "#ffad5e" }, // golden hour
  { at: 0.9, top: "#161a37", horizon: "#b0566e", ground: "#1d1620", sun: "#ff7b54" }, // dusk
  { at: 1.0, top: "#04060e", horizon: "#121a33", ground: "#05060a", sun: "#8fa8ff" }, // night
];
const pal = PALETTES.map((p) => ({
  at: p.at,
  top: new THREE.Color(p.top),
  horizon: new THREE.Color(p.horizon),
  ground: new THREE.Color(p.ground),
  sun: new THREE.Color(p.sun),
}));
function samplePalette(t: number, key: "top" | "horizon" | "ground" | "sun", out: THREE.Color) {
  for (let i = 0; i < pal.length - 1; i++) {
    const a = pal[i], b = pal[i + 1];
    if (t <= b.at) return out.copy(a[key]).lerp(b[key], smoothstep(a.at, b.at, t));
  }
  return out.copy(pal[pal.length - 1][key]);
}

const skyMaterial = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: {
    uTop: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGround: { value: new THREE.Color() },
    uSunColor: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunVisible: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uTop, uHorizon, uGround, uSunColor, uSunDir;
    uniform float uSunVisible;
    varying vec3 vDir;
    void main() {
      vec3 d = normalize(vDir);
      float h = d.y;
      vec3 col = h > 0.0
        ? mix(uHorizon, uTop, pow(smoothstep(0.0, 0.65, h), 0.7))
        : mix(uHorizon, uGround, smoothstep(0.0, 0.12, -h));
      float s = max(dot(d, normalize(uSunDir)), 0.0);
      // Disc (pushed past 1.0 so Bloom catches it) + soft halo + wide glow on the horizon
      col += uSunColor * (smoothstep(0.9993, 0.9997, s) * 6.0 + pow(s, 64.0) * 0.6 + pow(s, 6.0) * 0.25) * uSunVisible;
      gl_FragColor = vec4(col, 1.0);
    }`,
});

function SkyDome() {
  return (
    <mesh material={skyMaterial} renderOrder={-1}>
      <sphereGeometry args={[400, 48, 24]} />
    </mesh>
  );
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
  const interior = useRef<THREE.PointLight>(null);
  const s = useRef({ p: 0, t: 0 }); // smoothed values

  useFrame(({ camera }, delta) => {
    const dt = Math.min(delta, 0.05);
    // Smooth toward targets: scroll feels weighty, mode switches glide
    s.current.p = THREE.MathUtils.damp(s.current.p, progress.current ?? 0, 4, dt);
    const p = s.current.p;
    // Scroll maps to 06:30 → 23:00; the first frame is already sunlit
    const targetT = mode.current === "day" ? 0.42 : mode.current === "night" ? 1 : 0.1 + p * 0.9;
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
    const angle = THREE.MathUtils.lerp(-0.7, 1.15, easeInOut(p));
    const radius = 38 + e * 7 - p * 4;
    const height = 7 + p * 4 + e * 8;
    const px = pointer.current?.x ?? 0;
    const py = pointer.current?.y ?? 0;
    camera.position.set(Math.sin(angle + px * 0.06) * radius, height + py * 0.8, Math.cos(angle + px * 0.06) * radius);
    // Aim left of the house so it sits in the right two-thirds, clear of the headline
    tmp.look.set(-Math.cos(angle) * 7 * (1 - e), 3.2 + e * 5, Math.sin(angle) * 7 * (1 - e));
    camera.lookAt(tmp.look);

    // Sun path: east → overhead → west → below the horizon
    const elevation = THREE.MathUtils.degToRad(58 * Math.sin(Math.PI * (t * 1.05 + 0.02)));
    const azimuth = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(75, 285, t));
    tmp.sunPos.set(Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(azimuth));
    const night = smoothstep(0.84, 0.97, t);
    const golden = smoothstep(0.62, 0.86, t) * (1 - night) + (1 - smoothstep(0, 0.14, t)) * 0.8;

    if (sun.current) {
      sun.current.position.copy(tmp.sunPos).multiplyScalar(60);
      sun.current.intensity = smoothstep(-0.05, 0.25, Math.sin(elevation)) * (3.4 + golden * 0.6);
      samplePalette(t, "sun", sun.current.color);
    }
    if (hemi.current) {
      hemi.current.intensity = THREE.MathUtils.lerp(1.1, 0.18, night);
      samplePalette(t, "top", hemi.current.color).lerp(tmp.c.set("#ffffff"), 0.45);
    }
    const su = skyMaterial.uniforms;
    samplePalette(t, "top", su.uTop.value);
    samplePalette(t, "horizon", su.uHorizon.value);
    samplePalette(t, "ground", su.uGround.value);
    samplePalette(t, "sun", su.uSunColor.value);
    su.uSunDir.value.copy(tmp.sunPos);
    su.uSunVisible.value = smoothstep(-0.08, 0.02, tmp.sunPos.y);
    // Fog = horizon colour, so the ground dissolves seamlessly into the sky
    fog.color.copy(su.uHorizon.value).lerp(su.uGround.value, 0.25);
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
      <SkyDome />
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
