"use client";

import { useEffect, useRef } from "react";
import { gsap } from "@/lib/gsap";

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  vUv.y = 1.0 - vUv.y;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

// Liquid morph between two photos: fbm noise drives a dissolve mask and a flow
// field; a ripple radiates from the cursor; RGB channels split with pointer speed.
const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex1;
uniform sampler2D uTex2;
uniform vec2 uRes;
uniform vec2 uSize1;
uniform vec2 uSize2;
uniform vec2 uMouse;
uniform vec2 uVel;
uniform float uHover;
uniform float uTime;

vec2 cover(vec2 uv, vec2 img) {
  float rs = uRes.x / uRes.y, ri = img.x / img.y;
  vec2 scale = rs > ri ? vec2(1.0, ri / rs) : vec2(rs / ri, 1.0);
  return (uv - 0.5) * scale + 0.5;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = vUv;
  float h = uHover;
  float t = uTime * 0.35;

  // Flow field strongest mid-transition
  float mid = sin(h * 3.14159);
  vec2 flow = vec2(fbm(uv * 3.0 + t), fbm(uv * 3.0 - t + 4.0)) - 0.5;
  uv += flow * 0.08 * mid;

  // Ripple from the cursor
  vec2 m = uMouse;
  float d = distance(vUv * vec2(uRes.x / uRes.y, 1.0), m * vec2(uRes.x / uRes.y, 1.0));
  float ripple = sin(d * 38.0 - uTime * 5.0) * exp(-d * 7.0) * 0.012 * h;
  uv += normalize(vUv - m + 1e-4) * ripple;

  // Gentle zoom while hovered
  uv = (uv - 0.5) * (1.0 - 0.06 * h) + 0.5;

  // Dissolve mask: noisy edge that sweeps outward from the cursor
  float n = fbm(vUv * 4.0 + t * 0.5);
  float mask = smoothstep(h * 1.6 - 0.35, h * 1.6 - 0.1, d + n * 0.45);
  mask = 1.0 - mask;

  vec2 shift = uVel * 0.02;
  vec2 a = cover(uv, uSize1), b = cover(uv, uSize2);
  vec3 c1 = vec3(texture(uTex1, a + shift).r, texture(uTex1, a).g, texture(uTex1, a - shift).b);
  vec3 c2 = vec3(texture(uTex2, b + shift).r, texture(uTex2, b).g, texture(uTex2, b - shift).b);
  outColor = vec4(mix(c1, c2, mask), 1.0);
}`;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader error");
  return s;
}

function texture(gl: WebGL2RenderingContext, img: HTMLImageElement) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  return tex;
}

/**
 * Drop inside a relatively-positioned image container that holds one or two
 * <img>s. On hover (fine pointers only) it overlays a WebGL canvas that melts
 * image 1 into image 2. Without WebGL it does nothing and the CSS fallback shows.
 */
export function LiquidHover() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = canvas?.parentElement;
    const hoverTarget = container?.closest<HTMLElement>(".group") ?? container;
    if (!canvas || !container || !hoverTarget) return;
    if (!window.matchMedia("(pointer: fine)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    container.dataset.liquid = "ready"; // disables the CSS cross-fade fallback
    let gl: WebGL2RenderingContext | null = null;
    let raf = 0;
    let cleanupGl: (() => void) | null = null;
    const state = { hover: 0, mx: 0.5, my: 0.5, vx: 0, vy: 0, lastX: 0, lastY: 0 };
    const start = performance.now();

    const setup = () => {
      const imgs = Array.from(container.querySelectorAll("img"));
      const [img1, img2 = imgs[0]] = imgs;
      if (!img1?.complete || !img2?.complete || !img1.naturalWidth) return false;
      gl = canvas.getContext("webgl2", { premultipliedAlpha: false, antialias: false });
      if (!gl) return false;
      const prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "aPos");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      const t1 = texture(gl, img1);
      gl.activeTexture(gl.TEXTURE1);
      const t2 = texture(gl, img2);
      const u = (n: string) => gl!.getUniformLocation(prog, n);
      gl.uniform1i(u("uTex1"), 0);
      gl.uniform1i(u("uTex2"), 1);
      gl.uniform2f(u("uSize1"), img1.naturalWidth, img1.naturalHeight);
      gl.uniform2f(u("uSize2"), img2.naturalWidth, img2.naturalHeight);
      const uni = { res: u("uRes"), mouse: u("uMouse"), vel: u("uVel"), hover: u("uHover"), time: u("uTime") };

      const draw = () => {
        if (!gl) return;
        const dpr = Math.min(window.devicePixelRatio, 1.5);
        const w = container.clientWidth, h = container.clientHeight;
        if (canvas.width !== Math.round(w * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          gl.viewport(0, 0, canvas.width, canvas.height);
        }
        state.vx *= 0.9;
        state.vy *= 0.9;
        gl.uniform2f(uni.res, w, h);
        gl.uniform2f(uni.mouse, state.mx, state.my);
        gl.uniform2f(uni.vel, state.vx, state.vy);
        gl.uniform1f(uni.hover, state.hover);
        gl.uniform1f(uni.time, (performance.now() - start) / 1000);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);

      cleanupGl = () => {
        cancelAnimationFrame(raf);
        gl?.deleteTexture(t1);
        gl?.deleteTexture(t2);
        gl?.deleteBuffer(buf);
        gl?.deleteProgram(prog);
        gl?.getExtension("WEBGL_lose_context")?.loseContext(); // free the context slot
        gl = null;
      };
      return true;
    };

    const onEnter = (e: PointerEvent) => {
      if (!gl && !setup()) return;
      const r = container.getBoundingClientRect();
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.mx = (e.clientX - r.left) / r.width;
      state.my = (e.clientY - r.top) / r.height;
      canvas.style.opacity = "1";
      gsap.to(state, { hover: 1, duration: 1.4, ease: "power3.out", overwrite: true });
    };
    const onMove = (e: PointerEvent) => {
      const r = container.getBoundingClientRect();
      state.mx = (e.clientX - r.left) / r.width;
      state.my = (e.clientY - r.top) / r.height;
      state.vx = gsap.utils.clamp(-1, 1, (e.clientX - state.lastX) / 30);
      state.vy = gsap.utils.clamp(-1, 1, (e.clientY - state.lastY) / 30);
      state.lastX = e.clientX;
      state.lastY = e.clientY;
    };
    const onLeave = () => {
      gsap.to(state, {
        hover: 0,
        duration: 1,
        ease: "power3.inOut",
        overwrite: true,
        onComplete: () => {
          canvas.style.opacity = "0";
          cleanupGl?.();
          cleanupGl = null;
        },
      });
    };

    hoverTarget.addEventListener("pointerenter", onEnter);
    hoverTarget.addEventListener("pointermove", onMove);
    hoverTarget.addEventListener("pointerleave", onLeave);
    return () => {
      delete container.dataset.liquid;
      hoverTarget.removeEventListener("pointerenter", onEnter);
      hoverTarget.removeEventListener("pointermove", onMove);
      hoverTarget.removeEventListener("pointerleave", onLeave);
      gsap.killTweensOf(state);
      cleanupGl?.();
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 size-full opacity-0" />;
}
