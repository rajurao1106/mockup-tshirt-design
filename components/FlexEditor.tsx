"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ArrowLeft, Download, ImagePlus, RotateCcw, Trash2 } from "lucide-react";
import { jsPDF } from "jspdf";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/* ================= Flag types =================
   Naya flag type add karne ke liye FLAG_SHAPES mein ek entry add karein:
   - sizes: inches mein (w, h) portrait orientation mein
   - pocketPos: "left" (pole pocket) ya "top" (crossbar sleeve)
   - pole: "alu" | "rod" | "arm"
   - outline(W, H): flag ki shape ka Path2D (artwork isi shape mein cut hota hai)
   Baaki editor (colors, design, logo, text, views, base, download) automatically kaam karega. */
type BaseId = "spike" | "cross" | "water" | "square" | "drive";
type ViewId = "front" | "side" | "back";
type FlagShape = {
  id: string;
  label: string;
  icon: string; // svg path, viewBox 0 0 24 32
  sizes: { id: string; label: string; w: number; h: number }[];
  pockets: number[];
  defPocket: number;
  pocketPos: "left" | "top";
  hasOrientation: boolean;
  pole: "alu" | "rod" | "arm";
  defBase: BaseId;
  outline: (W: number, H: number) => Path2D;
  /* feather jaisi flags mein pole upar se mura hua hota hai: y = kahan se mudna shuru, pts = mude hue hisse ke points */
  bend?: { y: number; pts: (W: number, H: number) => [number, number][] };
};

const cubic = (p0: [number, number], c1: [number, number], c2: [number, number], p3: [number, number], n = 24): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t;
    return [u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1]];
  });

const rectPath = (W: number, H: number) => { const p = new Path2D(); p.rect(0, 0, W, H); return p; };

const FLAG_SHAPES: FlagShape[] = [
  // {
  // id: "feather", label: "Feather", icon: "M3 2C13 2 21 5 21 11V27Q21 30 16 30H3Z",
  // sizes: [
  // { id: "7ft", label: "7 ft · 30×84 in", w: 30, h: 84 },
  // { id: "10ft", label: "10 ft · 42×120 in", w: 42, h: 120 },
  // { id: "13ft", label: "13 ft · 54×156 in", w: 54, h: 156 },
  // ],
  // pockets: [2, 3], defPocket: 3, pocketPos: "left", hasOrientation: false, pole: "rod", defBase: "water",
  // outline: (W, H) => { const p = new Path2D(); p.moveTo(0, H); p.lineTo(0, H * 0.3); p.bezierCurveTo(0, H * 0.12, W * 0.12, H * 0.02, W * 0.38, 0); p.bezierCurveTo(W * 0.72, 0, W, H * 0.1, W, H * 0.34); p.lineTo(W, H * 0.9); p.quadraticCurveTo(W, H, W * 0.6, H); p.closePath(); return p; },
  // bend: { y: 0.3, pts: (W, H) => cubic([0, H * 0.3], [0, H * 0.12], [W * 0.12, H * 0.02], [W * 0.38, 0]) },
  // },
  // {
  // id: "teardrop", label: "Teardrop", icon: "M3 30V10C3 0 21 0 21 10C21 20 9 27 3 30Z",
  // sizes: [
  // { id: "7ft", label: "7 ft · 28×84 in", w: 28, h: 84 },
  // { id: "10ft", label: "10 ft · 34×120 in", w: 34, h: 120 },
  // { id: "13ft", label: "13 ft · 40×156 in", w: 40, h: 156 },
  // ],
  // pockets: [2, 3], defPocket: 3, pocketPos: "left", hasOrientation: false, pole: "rod", defBase: "water",
  // outline: (W, H) => { const p = new Path2D(); p.moveTo(0, H); p.lineTo(0, H * 0.25); p.bezierCurveTo(0, -H * 0.03, W, -H * 0.03, W, H * 0.27); p.bezierCurveTo(W, H * 0.62, W * 0.22, H * 0.86, 0, H); p.closePath(); return p; },
  // },
  {
    id: "rectangle", label: "Rectangle", icon: "M4 3H20V29H4Z",
    sizes: [
      { id: "30x40", label: "30 × 40 in", w: 30, h: 40 },
      { id: "42x60", label: "3.5 × 5 ft", w: 42, h: 60 },
      // { id: "24x72", label: "24 × 72 in (tall)", w: 24, h: 72 },
    ],
    pockets: [3, 6], defPocket: 6, pocketPos: "left", hasOrientation: true, pole: "alu", defBase: "square",
    outline: rectPath,
  },
  // {
  // id: "razor", label: "Razor", icon: "M3 2L21 6V30H3Z",
  // sizes: [
  // { id: "6ft", label: "6.5 ft · 24×78 in", w: 24, h: 78 },
  // { id: "9ft", label: "9 ft · 28×108 in", w: 28, h: 108 },
  // { id: "12ft", label: "12 ft · 32×144 in", w: 32, h: 144 },
  // ],
  // pockets: [2, 3], defPocket: 3, pocketPos: "left", hasOrientation: false, pole: "rod", defBase: "spike",
  // outline: (W, H) => { const p = new Path2D(); p.moveTo(0, 0); p.lineTo(W, H * 0.1); p.lineTo(W, H); p.lineTo(0, H); p.closePath(); return p; },
  // },
  // {
  // id: "square", label: "Square", icon: "M3 7H21V26H3Z",
  // sizes: [
  // { id: "36x36", label: "36 × 36 in", w: 36, h: 36 },
  // { id: "48x48", label: "48 × 48 in", w: 48, h: 48 },
  // { id: "36x48", label: "36 × 48 in", w: 36, h: 48 },
  // ],
  // pockets: [2, 3], defPocket: 3, pocketPos: "top", hasOrientation: false, pole: "arm", defBase: "cross",
  // outline: rectPath,
  // },
];

const BASES: { id: BaseId; label: string }[] = [
  { id: "spike", label: "Ground spike" },
  { id: "cross", label: "Cross base" },
  { id: "water", label: "Water base" },
  { id: "square", label: "Square base" },
  { id: "drive", label: "Drive-on base" },
];
const VIEWS: { id: ViewId; label: string }[] = [
  { id: "front", label: "Front" },
  { id: "side", label: "Angle" },
  { id: "back", label: "Back" },
];

type DesignId = "corporate" | "diagonal" | "bands" | "frame" | "waves" | "none";
type BgStyle = "solid" | "gradient" | "stripes" | "dots" | "image";
const DESIGNS: { id: DesignId; label: string }[] = [
  { id: "corporate", label: "Corporate" },
  { id: "diagonal", label: "Diagonal" },
  { id: "bands", label: "Bands" },
  { id: "frame", label: "Frame" },
  { id: "waves", label: "Waves" },
  { id: "none", label: "Plain" },
];
const BG_STYLES: { id: Exclude<BgStyle, "image">; label: string }[] = [
  { id: "solid", label: "Solid" },
  { id: "gradient", label: "Gradient" },
  { id: "stripes", label: "Stripes" },
  { id: "dots", label: "Dots" },
];
const COLORS = ["#ffffff", "#1b3a7a", "#1d5ea8", "#c8102e", "#e8590c", "#f2b705", "#2e8b57", "#0a7c86", "#7a2bb5", "#d6336c", "#111111"];

const PRINT_PPI = 100;
const PREVIEW_PPI = 14; // 3D flag ki texture ka quality (pixels per inch)
const REF_S = 11.75; // pixels per inch the design motifs were drawn for

const rgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const lum = (hex: string) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const mix = (hex: string, t: number) => { const [r, g, b] = rgb(hex); return `rgb(${Math.round(r + (255 - r) * t)},${Math.round(g + (255 - g) * t)},${Math.round(b + (255 - b) * t)})`; };

type FlexState = {
  shapeId: string; sizeId: string; orient: "portrait" | "landscape"; pocket: number;
  design: DesignId; bgStyle: BgStyle; bg: string; acc: string; pc: string;
  logoPct: number; logoY: number; text: string; textDir: "horizontal" | "vertical";
  bgZoom: number; bgX: number; bgY: number; view: ViewId; base: BaseId;
  customW: number; customH: number; // sizeId === "custom" hone par (inch)
};
const INITIAL: FlexState = {
  shapeId: "rectangle", sizeId: "30x40", orient: "portrait", pocket: 6,
  design: "corporate", bgStyle: "solid", bg: "#ffffff", acc: "#1b3a7a", pc: "#1d5ea8",
  logoPct: 45, logoY: 50, text: "", textDir: "horizontal",
  bgZoom: 1, bgX: 0, bgY: 0, view: "front", base: "square",
  customW: 36, customH: 48,
};
const CUSTOM_MIN = 12, CUSTOM_MAX = 72; // custom size ki limit (inch)
const clampSize = (n: number) => Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, Math.round(n * 10) / 10 || CUSTOM_MIN));

const initFor = (shapeId?: string): FlexState => {
  const sh = FLAG_SHAPES.find((x) => x.id === shapeId);
  return sh ? { ...INITIAL, shapeId: sh.id, sizeId: sh.sizes[0].id, pocket: sh.defPocket, base: sh.defBase } : INITIAL;
};
const shapeOf = (id: string) => FLAG_SHAPES.find((x) => x.id === id) ?? FLAG_SHAPES[0];
const dimsFor = (s: FlexState) => {
  const sh = shapeOf(s.shapeId);
  const sz = s.sizeId === "custom"
    ? { w: clampSize(s.customW), h: clampSize(s.customH) }
    : sh.sizes.find((x) => x.id === s.sizeId) ?? sh.sizes[0];
  return s.orient === "landscape" && sh.hasOrientation ? { w: sz.h, h: sz.w } : { w: sz.w, h: sz.h };
};

function drawDesign(f: CanvasRenderingContext2D, mw: number, H: number, A: string, id: DesignId) {
  const L = mix(A, 0.8);
  const M = mix(A, 0.4);
  const twice = (fn: () => void) => { fn(); f.save(); f.translate(mw, H); f.rotate(Math.PI); fn(); f.restore(); };
  if (id === "corporate") {
    twice(() => {
      const b = H * 0.12;
      f.globalAlpha = 0.55; f.fillStyle = L;
      f.beginPath(); f.moveTo(0, b * 1.5); f.lineTo(mw * 0.42, b * 1.5); f.lineTo(0, H * 0.3); f.fill();
      f.globalAlpha = 1;
      f.fillStyle = L; f.fillRect(0, b, mw, b * 0.45);
      f.fillStyle = A; f.fillRect(0, 0, mw, b);
      f.fillStyle = M; f.beginPath(); f.moveTo(mw * 0.66, 0); f.lineTo(mw * 0.9, 0); f.lineTo(mw * 0.74, b); f.lineTo(mw * 0.5, b); f.fill();
      f.strokeStyle = M; f.lineWidth = 2; f.beginPath(); f.moveTo(mw * 0.55, b * 1.22); f.lineTo(mw, b * 1.22); f.stroke();
    });
  } else if (id === "diagonal") {
    twice(() => {
      f.fillStyle = L; f.beginPath(); f.moveTo(mw * 0.3, 0); f.lineTo(mw, 0); f.lineTo(mw, H * 0.42); f.fill();
      f.fillStyle = M; f.beginPath(); f.moveTo(mw * 0.5, 0); f.lineTo(mw, 0); f.lineTo(mw, H * 0.3); f.fill();
      f.fillStyle = A; f.beginPath(); f.moveTo(mw * 0.68, 0); f.lineTo(mw, 0); f.lineTo(mw, H * 0.2); f.fill();
    });
  } else if (id === "bands") {
    twice(() => {
      const b = H * 0.09;
      f.fillStyle = A; f.fillRect(0, 0, mw, b);
      f.fillStyle = M; f.fillRect(0, b + 6, mw, 4);
      f.fillStyle = L; f.fillRect(0, b + 14, mw, 2);
    });
  } else if (id === "frame") {
    f.strokeStyle = A; f.lineWidth = 6; f.strokeRect(16, 16, mw - 32, H - 32);
    f.lineWidth = 1.5; f.strokeStyle = M; f.strokeRect(28, 28, mw - 56, H - 56);
  } else if (id === "waves") {
    [L, M, A].forEach((c, k) => {
      const y = H * (0.8 + k * 0.06);
      f.fillStyle = c; f.beginPath(); f.moveTo(0, y + 10);
      f.bezierCurveTo(mw * 0.3, y - 28, mw * 0.6, y + 30, mw, y - 12);
      f.lineTo(mw, H); f.lineTo(0, H); f.fill();
    });
  }
}

/* Flat (unwaved) artwork, clipped to the flag shape. `s` = pixels per inch. */
function renderFlat(
  target: HTMLCanvasElement, st: FlexState, w: number, h: number, s: number, D: number,
  bgImg: HTMLImageElement | null, logoImg: HTMLImageElement | null, preview: boolean,
) {
  const shape = shapeOf(st.shapeId);
  const top = shape.pocketPos === "top";
  const W = Math.round(w * s), H = Math.round(h * s), P = Math.round(st.pocket * s);
  const k = s / REF_S;
  target.width = W * D;
  target.height = H * D;
  const f = target.getContext("2d")!;
  f.setTransform(D, 0, 0, D, 0, 0);
  f.clearRect(0, 0, W, H);
  const x0 = top ? 0 : P, y0 = top ? P : 0;
  const mw = top ? W : W - P, mh = top ? H - P : H;
  const path = shape.outline(W, H);

  f.fillStyle = st.bg; f.fillRect(0, 0, W, H);
  f.save();
  f.translate(x0, y0);
  f.beginPath(); f.rect(0, 0, mw, mh); f.clip();
  if (st.bgStyle === "gradient") {
    const g = f.createLinearGradient(0, 0, mw, mh);
    g.addColorStop(0, st.bg); g.addColorStop(1, mix(st.acc, 0.55));
    f.fillStyle = g; f.fillRect(0, 0, mw, mh);
  } else if (st.bgStyle === "stripes") {
    f.strokeStyle = mix(st.acc, 0.82); f.lineWidth = 12 * k;
    for (let i = -mh; i < mw + mh; i += 30 * k) { f.beginPath(); f.moveTo(i, mh); f.lineTo(i + mh, 0); f.stroke(); }
  } else if (st.bgStyle === "dots") {
    f.fillStyle = mix(st.acc, 0.78);
    const step = 24 * k;
    for (let y = 12 * k, row = 0; y < mh; y += step, row++)
      for (let x = 12 * k + (row % 2 ? step / 2 : 0); x < mw; x += step) { f.beginPath(); f.arc(x, y, 3.5 * k, 0, 7); f.fill(); }
  } else if (st.bgStyle === "image" && bgImg) {
    const r = Math.max(mw / bgImg.width, mh / bgImg.height) * st.bgZoom;
    const iw = bgImg.width * r, ih = bgImg.height * r;
    f.drawImage(bgImg, (mw - iw) / 2 + st.bgX * mw, (mh - ih) / 2 + st.bgY * mh, iw, ih);
  }
  if (!(st.bgStyle === "image" && bgImg)) {
    f.save(); f.scale(k, k); drawDesign(f, mw / k, mh / k, st.acc, st.design); f.restore();
  }
  f.restore();
  f.fillStyle = st.pc;
  if (top) f.fillRect(0, 0, W, P); else f.fillRect(0, 0, P, H);

  const ink = lum(st.bg) < 0.5 ? "#ffffff" : st.acc;
  const box = Math.min(mw, mh) * (st.logoPct / 100);
  const cx = x0 + mw / 2, cy = y0 + mh * (st.logoY / 100);
  let ly = cy;
  if (logoImg) {
    const r = Math.min(box / logoImg.width, box / logoImg.height);
    const lw = logoImg.width * r, lh = logoImg.height * r;
    f.drawImage(logoImg, cx - lw / 2, cy - lh / 2, lw, lh);
    ly = cy + lh / 2;
  } else if (preview) {
    const bh = box * 0.45;
    f.strokeStyle = ink; f.lineWidth = 2; f.strokeRect(cx - box / 2, cy - bh / 2, box, bh);
    f.fillStyle = ink; f.font = `500 ${Math.max(8, Math.round(bh * 0.5))}px system-ui,sans-serif`;
    f.textAlign = "center"; f.textBaseline = "middle"; f.fillText("LOGO", cx, cy + 1);
    ly = cy + bh / 2;
  }
  if (st.text) {
    f.fillStyle = ink; f.textAlign = "center"; f.textBaseline = "middle";
    if (st.textDir === "vertical") {
      let fs = 34 * k;
      f.font = `700 ${fs}px system-ui,sans-serif`;
      while (f.measureText(st.text).width > mh * 0.55 && fs > 10) { fs--; f.font = `700 ${fs}px system-ui,sans-serif`; }
      f.save(); f.translate(cx, y0 + mh * 0.33); f.rotate(-Math.PI / 2); f.fillText(st.text, 0, 0); f.restore();
    } else {
      let fs = 22 * k;
      f.font = `700 ${fs}px system-ui,sans-serif`;
      while (f.measureText(st.text).width > mw * 0.85 && fs > 8) { fs--; f.font = `700 ${fs}px system-ui,sans-serif`; }
      f.fillText(st.text, cx, ly + fs + 14 * k);
    }
  }
  if (preview) {
    f.lineWidth = 1;
    if (shape.id === "rectangle" || shape.id === "square") {
      f.setLineDash([4, 3]);
      const [rx, ry, rw, rh] = top ? [5, P + 5, W - 10, H - P - 10] : [P + 5, 5, W - P - 10, H - 10];
      f.strokeStyle = "rgba(255,255,255,.6)"; f.strokeRect(rx, ry, rw, rh);
      f.lineDashOffset = 3.5; f.strokeStyle = "rgba(0,0,0,.25)"; f.strokeRect(rx, ry, rw, rh);
      f.lineDashOffset = 0; f.setLineDash([]);
    } else {
      f.lineWidth = 10; f.strokeStyle = "rgba(0,0,0,.10)"; f.stroke(path); f.lineWidth = 1;
    }
    f.strokeStyle = "rgba(0,0,0,.35)"; f.beginPath();
    if (top) { f.moveTo(0, P); f.lineTo(W, P); } else { f.moveTo(P, 0); f.lineTo(P, H); }
    f.stroke();
    f.setLineDash([3, 3]); f.strokeStyle = "rgba(255,255,255,.55)"; f.beginPath();
    if (top) { f.moveTo(0, P - 4); f.lineTo(W, P - 4); } else { f.moveTo(P - 4, 0); f.lineTo(P - 4, H); }
    f.stroke(); f.setLineDash([]);
  }
  f.fillStyle = "#000"; // pehle wala fillStyle weave pattern tha (bahut transparent), usse clip karne par flag gayab ho jata tha
  f.globalCompositeOperation = "destination-in";
  f.fill(path);
  f.globalCompositeOperation = "source-over";
}

/* ---------- 3D scene helpers (units = inches, ground at y = 0, pole axis at x = 0) ---------- */
const POLE_H = 90; // pole ki height (inch) - har size ke liye same, isliye flag ka size real lagta hai

function disposeTree(o: THREE.Object3D) {
  o.traverse((n) => {
    const m = n as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); });
  });
}

function makeBase(id: BaseId): THREE.Group {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9bec6, metalness: 0.75, roughness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x25272d, metalness: 0.3, roughness: 0.6 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m;
  };
  if (id === "spike") {
    const cone = add(new THREE.ConeGeometry(1.4, 16, 20), steel, 0, -8, 0); cone.rotation.x = Math.PI;
    add(new THREE.CylinderGeometry(2.2, 2.2, 2.6, 24), dark, 0, 1.3, 0);
  } else if (id === "cross") {
    add(new THREE.BoxGeometry(46, 1.6, 2.6), steel, 0, 0.8, 0, Math.PI / 4);
    add(new THREE.BoxGeometry(46, 1.6, 2.6), steel, 0, 0.8, 0, -Math.PI / 4);
    add(new THREE.CylinderGeometry(2.4, 2.8, 5, 24), dark, 0, 2.5, 0);
  } else if (id === "water") {
    add(new THREE.CylinderGeometry(11, 12, 5.5, 48), dark, 0, 2.75, 0);
    add(new THREE.CylinderGeometry(3.2, 3.8, 3, 24), steel, 0, 7, 0);
  } else if (id === "square") {
    add(new THREE.BoxGeometry(22, 1.3, 22), steel, 0, 0.65, 0);
    add(new THREE.BoxGeometry(5, 5, 5), dark, 0, 3.8, 0);
  } else {
    add(new THREE.BoxGeometry(42, 1.8, 20), dark, 0, 0.9, 0);
    add(new THREE.BoxGeometry(6, 6, 6), steel, 0, 4.5, 0);
  }
  g.traverse((n) => { if ((n as THREE.Mesh).isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  return g;
}

type Flag3D = { geo: THREE.PlaneGeometry; base: Float32Array; r: number; mw: number; h: number };
type Api = {
  apply: (s: FlexState, bg: HTMLImageElement | null, logo: HTMLImageElement | null) => void;
  setWave: (on: boolean, wind: number) => void;
  setSpin: (on: boolean) => void;
  setView: (v: ViewId) => void;
};

function createViewer(host: HTMLDivElement): { api: Api; destroy: () => void } {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const el = renderer.domElement;
  el.style.cssText = "display:block;width:100%;height:100%;cursor:grab;touch-action:none";
  host.appendChild(el);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.9;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3d55, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.position.set(90, 190, 150);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 20, far: 500 });
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(58, 64),
    new THREE.MeshStandardMaterial({ color: 0x151728, roughness: 0.95, metalness: 0, transparent: true, opacity: 0.8 }),
  );
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true;
  scene.add(ground);

  const camera = new THREE.PerspectiveCamera(32, 1, 1, 2000);
  const controls = new OrbitControls(camera, el);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 50; controls.maxDistance = 360;
  controls.maxPolarAngle = Math.PI * 0.56;
  controls.autoRotateSpeed = 3;
  controls.target.set(16, 40, 0);
  camera.position.set(16, 66, 232);
  controls.update();

  const rig = new THREE.Group();
  scene.add(rig);
  let flag: Flag3D | null = null;
  let waveOn = true, wind = 25;

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 44 : 32; // phone par thoda wide
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const clearRig = () => {
    while (rig.children.length) { const c = rig.children[0]; rig.remove(c); disposeTree(c); }
    flag = null;
  };

  const api: Api = {
    apply(s, bg, logo) {
      clearRig();
      const { w, h } = dimsFor(s);
      const P = s.pocket;
      const r = P / (2 * Math.PI);          // pocket = pole ka circumference -> sleeve ka radius
      const poleR = r * 0.82;
      const mw = w - P;                      // flag ka khula hissa (pocket ke baad)
      const topY = POLE_H - 4;

      // pole + finial
      const metal = new THREE.MeshStandardMaterial({ color: 0xd3d7de, metalness: 0.85, roughness: 0.28 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(poleR, poleR, POLE_H, 32), metal);
      pole.position.y = POLE_H / 2; pole.castShadow = true; pole.receiveShadow = true;
      const ball = new THREE.Mesh(new THREE.SphereGeometry(poleR * 1.55, 32, 20), metal);
      ball.position.y = POLE_H + poleR * 0.9; ball.castShadow = true;
      rig.add(pole, ball);

      // pole pocket: pole par chadha hua sleeve (tube)
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 1.04, r * 1.04, h, 40),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(s.pc), roughness: 0.72, metalness: 0 }),
      );
      sleeve.position.y = topY - h / 2; sleeve.castShadow = true; sleeve.receiveShadow = true;
      rig.add(sleeve);

      // flag ka kapda (texture = flat artwork, pocket wala hissa kaat kar)
      const cv = document.createElement("canvas");
      renderFlat(cv, s, w, h, PREVIEW_PPI, 1, bg, logo, true);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const pPx = Math.round(P * PREVIEW_PPI);
      tex.repeat.set((cv.width - pPx) / cv.width, 1);
      tex.offset.set(pPx / cv.width, 0);
      const geo = new THREE.PlaneGeometry(mw, h, Math.max(24, Math.round(mw / 1.2)), Math.max(12, Math.round(h / 2)));
      geo.translate(r + mw / 2, topY - h / 2, 0);
      const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, alphaTest: 0.5 }));
      cloth.castShadow = true; cloth.receiveShadow = true;
      rig.add(cloth);
      flag = { geo, base: Float32Array.from(geo.attributes.position.array as ArrayLike<number>), r, mw, h };

      rig.add(makeBase(s.base));

      // camera target flag ke hisaab se
      const nx = (r + mw / 2) * 0.6;
      const dx = nx - controls.target.x;
      controls.target.x = nx; camera.position.x += dx;
    },
    setWave(on, wd) { waveOn = on; wind = wd; },
    setSpin(on) { controls.autoRotate = on; },
    setView(v) {
      const off = camera.position.clone().sub(controls.target);
      const sph = new THREE.Spherical().setFromVector3(off);
      sph.theta = v === "front" ? 0 : v === "side" ? 0.85 : Math.PI;
      off.setFromSpherical(sph);
      camera.position.copy(controls.target).add(off);
      controls.update();
    },
  };

  const t0 = performance.now();
  let raf = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    const f = flag;
    if (f) {
      const t = waveOn ? (performance.now() - t0) / 1000 : 1.2;
      const amp = 0.5 + (wind / 100) * Math.min(f.mw, f.h) * 0.16;
      const pos = f.geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const bx = Math.max(0, f.base[i * 3] - f.r);        // pole se doori (0 .. mw)
        const u = Math.min(1, bx / f.mw);
        const ramp = Math.pow(u, 0.85);
        const ph = bx * 0.22 - t * 2.6 + Math.sin(t * 0.8 + u * 3) * 0.4;
        pos.setZ(i, Math.sin(ph) * amp * ramp);
      }
      pos.needsUpdate = true;
      f.geo.computeVertexNormals();
    }
    controls.update();
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(tick);

  return {
    api,
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      clearRig();
      disposeTree(ground);
      envTex.dispose(); pmrem.dispose();
      renderer.dispose();
      el.remove();
    },
  };
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image load nahi hui. PNG, JPG, WebP ya SVG try karein.")); };
    img.src = url;
  });
}

export default function FlexEditor({ onBack, initialShape }: { onBack: () => void; initialShape?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<Api | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);

  const [st, setSt] = useState<FlexState>(() => initFor(initialShape));
  const [wave, setWave] = useState(() => (typeof window === "undefined" ? true : !window.matchMedia("(prefers-reduced-motion: reduce)").matches));
  const [wind, setWind] = useState(25);
  const [spin, setSpin] = useState(false);
  const [hasBgImg, setHasBgImg] = useState(false);
  const [hasLogo, setHasLogo] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const shape = shapeOf(st.shapeId);
  const top = shape.pocketPos === "top";
  const update = <K extends keyof FlexState>(key: K, value: FlexState[K]) => setSt((p) => ({ ...p, [key]: value }));

  // 3D viewer: ek baar banta hai, baaki effects usko update karte hain
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const viewer = createViewer(host);
    apiRef.current = viewer.api;
    return () => { apiRef.current = null; viewer.destroy(); };
  }, []);
  useEffect(() => { apiRef.current?.apply(st, bgImgRef.current, logoImgRef.current); }, [st, hasBgImg, hasLogo]);
  useEffect(() => { apiRef.current?.setWave(wave, wind); }, [wave, wind]);
  useEffect(() => { apiRef.current?.setSpin(spin); }, [spin]);
  useEffect(() => { apiRef.current?.setView(st.view); }, [st.view]);

  const chooseBg = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      bgImgRef.current = await loadImage(file);
      setHasBgImg(true); setError("");
      setSt((p) => ({ ...p, bgStyle: "image", bgZoom: 1, bgX: 0, bgY: 0 }));
    } catch (err) { setError(err instanceof Error ? err.message : "Image add nahi ho saki."); }
  };
  const chooseLogo = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try { logoImgRef.current = await loadImage(file); setHasLogo(true); setError(""); }
    catch (err) { setError(err instanceof Error ? err.message : "Logo add nahi ho saka."); }
  };
  const removeLogo = () => { logoImgRef.current = null; setHasLogo(false); };
  const resetAll = () => {
    bgImgRef.current = null; logoImgRef.current = null;
    setHasBgImg(false); setHasLogo(false); setSt(initFor(initialShape)); setError(""); setNotice("");
  };
  const pickShape = (sh: FlagShape) =>
    setSt((p) => ({ ...p, shapeId: sh.id, sizeId: sh.sizes[0].id, pocket: sh.defPocket, base: sh.defBase, orient: "portrait", logoY: p.textDir === "vertical" ? 75 : 50 }));
  const setTextDir = (d: FlexState["textDir"]) => setSt((p) => ({ ...p, textDir: d, logoY: d === "vertical" && p.logoY === 50 ? 75 : d === "horizontal" && p.logoY === 75 ? 50 : p.logoY }));

  // print-ready export: flat artwork in flag shape (no waves, no dimensions)
  const exportCanvas = () => {
    const { w, h } = dimsFor(st);
    const ppi = Math.max(20, Math.min(PRINT_PPI, 12000 / Math.max(w, h), Math.sqrt(30e6 / (w * h))));
    const c = document.createElement("canvas");
    renderFlat(c, st, w, h, ppi, 1, bgImgRef.current, logoImgRef.current, false);
    return { c, w, h, ppi: Math.round(ppi) };
  };
  const downloadPng = () => {
    const { c, w, h, ppi } = exportCanvas();
    const a = document.createElement("a");
    a.download = `Flex_${shape.label}_${w}x${h}in.png`;
    a.href = c.toDataURL("image/png");
    a.click();
    setNotice(`PNG download ho gayi (${w}×${h} inch, ${ppi} PPI).`);
  };
  const downloadPdf = () => {
    const { c, w, h, ppi } = exportCanvas();
    const flat = document.createElement("canvas");
    flat.width = c.width; flat.height = c.height;
    const fc = flat.getContext("2d")!;
    fc.fillStyle = "#ffffff"; fc.fillRect(0, 0, c.width, c.height); fc.drawImage(c, 0, 0);
    const pdf = new jsPDF({ orientation: w > h ? "landscape" : "portrait", unit: "in", format: [w, h], compress: true });
    pdf.addImage(flat.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, w, h);
    pdf.save(`Flex_${shape.label}_${w}x${h}in.pdf`);
    setNotice(`Print PDF ban gayi (${w}×${h} inch, ${ppi} PPI).`);
  };

  const fieldClass = "w-full rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-sm text-[#f1f0fa] outline-none focus:border-[#8d4bff]";
  const headerButton = "flex cursor-pointer items-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-xs font-semibold text-[#ececf7] hover:bg-[#24263a] sm:text-sm";
  const heading = "mb-2 mt-5 text-[11px] font-semibold uppercase tracking-[.12em] text-[#9a9a90]";
  const chip = (on: boolean) =>
    `rounded-xl border px-3 py-2 text-xs font-semibold transition ${on ? "border-[#8d4bff] bg-[#661cff]/25 text-white" : "border-[#34364a] bg-[#171927] text-[#d8d9eb] hover:border-[#8d4bff]"}`;

  const Swatches = ({ value, onPick, label }: { value: string; onPick: (c: string) => void; label: string }) => (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      {COLORS.map((c) => (
        <button key={c} type="button" aria-label={`${label} ${c}`} aria-pressed={value === c} onClick={() => onPick(c)} style={{ background: c }}
          className={`size-7 rounded-full border-2 ${value === c ? "border-white ring-2 ring-[#8d4bff]" : "border-[#34364a]"}`} />
      ))}
      <input type="color" value={value} onChange={(e) => onPick(e.target.value)} aria-label={`${label} custom`} className="size-[34px] cursor-pointer rounded-[10px] border border-white/20 bg-transparent p-0" />
    </div>
  );

  const { w: dw, h: dh } = dimsFor(st);

  return (
    <section className="fixed inset-0 z-[60] flex flex-col bg-[#090a14] text-[#f5f4ff]" aria-label="Flex flag editor">
      <header className="flex h-[68px] shrink-0 items-center justify-between gap-2 border-b border-[#26283b] bg-[#0e101c]/95 px-3 sm:px-5">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} aria-label="Back to products" className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
            <ArrowLeft aria-hidden="true" className="size-4" />
          </button>
          <div>
            <h1 className="text-sm font-bold sm:text-base">Flex Flag Editor</h1>
            <p className="hidden text-[10px] text-[#9699af] sm:block">{shape.label} flag · {dw} × {dh} in · {top ? "Top sleeve" : "Pole pocket"} {st.pocket} in</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={downloadPdf} className={headerButton}>
            <Download aria-hidden="true" className="size-4" />
            <span className="hidden sm:inline">Print PDF</span>
          </button>
          <button type="button" onClick={downloadPng} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#5e19ff] to-[#a51eff] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-110 sm:text-sm">
            <Download aria-hidden="true" className="size-4" />
            PNG
          </button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_380px] md:grid-rows-1">
        <div className="relative min-h-[40vh] overflow-hidden bg-[radial-gradient(ellipse_at_50%_42%,#24253b_0%,#11131f_55%,#080912_100%)]">
          <div ref={hostRef} role="img" aria-label={`${shape.label} flag 3D view`} className="absolute inset-0" />
          <p className="pointer-events-none absolute bottom-3 left-4 text-[11px] text-[#9699af]">Drag to rotate 360° · Scroll / pinch to zoom</p>
        </div>

        <aside className="max-h-[46vh] min-h-0 overflow-y-auto border-t border-[#26283b] bg-[#10121f] p-4 md:max-h-none md:border-l md:border-t-0 md:p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold">Flag settings</h2>
              <p className="mt-1 text-[11px] text-[#9699af]">Changes live preview mein dikhte hain.</p>
            </div>
            <button type="button" title="Reset everything" aria-label="Reset everything" onClick={resetAll} className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
              <RotateCcw aria-hidden="true" className="size-4" />
            </button>
          </div>

          <h3 className={heading}>Flag type</h3>
          <div className="grid grid-cols-3 gap-1.5">
            {FLAG_SHAPES.map((x) => (
              <button key={x.id} type="button" aria-pressed={st.shapeId === x.id} onClick={() => pickShape(x)}
                className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[10px] font-semibold transition ${st.shapeId === x.id ? "border-[#8d4bff] bg-[#661cff]/25 text-white" : "border-[#34364a] bg-[#171927] text-[#d8d9eb] hover:border-[#8d4bff]"}`}>
                <svg viewBox="0 0 24 32" className="h-8 w-6" aria-hidden="true"><path d={x.icon} fill="currentColor" fillOpacity="0.85" /><rect x="1" y="1" width="2" height="30" fill="currentColor" /></svg>
                {x.label}
              </button>
            ))}
          </div>

          <h3 className={heading}>View</h3>
          <div className="flex gap-2">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" aria-pressed={st.view === v.id} onClick={() => update("view", v.id)} className={`${chip(st.view === v.id)} flex-1`}>{v.label}</button>
            ))}
          </div>
          <button type="button" aria-pressed={spin} onClick={() => setSpin((v) => !v)} className={`${chip(spin)} mt-2 w-full`}>360° auto spin: {spin ? "on" : "off"}</button>

          <h3 className={heading}>Size</h3>
          <div className="flex flex-wrap gap-2">
            {shape.sizes.map((x) => (
              <button key={x.id} type="button" aria-pressed={st.sizeId === x.id} onClick={() => update("sizeId", x.id)} className={chip(st.sizeId === x.id)}>{x.label}</button>
            ))}
            <button type="button" aria-pressed={st.sizeId === "custom"} onClick={() => update("sizeId", "custom")} className={chip(st.sizeId === "custom")}>Custom</button>
          </div>
          {st.sizeId === "custom" && (
            <div className="mt-3">
              <div className="flex items-end gap-2">
                <label className="block flex-1 text-[11px] font-medium text-[#aeb0c4]">
                  Width (in)
                  <input type="number" inputMode="decimal" min={CUSTOM_MIN} max={CUSTOM_MAX} step={1} value={st.customW}
                    onChange={(e) => update("customW", Number(e.target.value))} onBlur={() => update("customW", clampSize(st.customW))} className={`${fieldClass} mt-1`} />
                </label>
                <span className="pb-2 text-sm text-[#9699af]">×</span>
                <label className="block flex-1 text-[11px] font-medium text-[#aeb0c4]">
                  Height (in)
                  <input type="number" inputMode="decimal" min={CUSTOM_MIN} max={CUSTOM_MAX} step={1} value={st.customH}
                    onChange={(e) => update("customH", Number(e.target.value))} onBlur={() => update("customH", clampSize(st.customH))} className={`${fieldClass} mt-1`} />
                </label>
              </div>
              <p className="mt-1.5 text-[10px] text-[#9699af]">{CUSTOM_MIN} se {CUSTOM_MAX} inch tak. Pole pocket width mein se kata jata hai.</p>
            </div>
          )}

          {shape.hasOrientation && (
            <>
              <h3 className={heading}>Orientation</h3>
              <div className="flex gap-2">
                {(["portrait", "landscape"] as const).map((o) => (
                  <button key={o} type="button" aria-pressed={st.orient === o} onClick={() => update("orient", o)} className={`${chip(st.orient === o)} capitalize`}>{o}</button>
                ))}
              </div>
            </>
          )}

          <h3 className={heading}>{top ? "Top sleeve (crossbar)" : "Pole pocket"}</h3>
          <div className="flex gap-2">
            {shape.pockets.map((p) => (
              <button key={p} type="button" aria-pressed={st.pocket === p} onClick={() => update("pocket", p)} className={chip(st.pocket === p)}>{p} in</button>
            ))}
          </div>

          <h3 className={heading}>Base</h3>
          <div className="grid grid-cols-2 gap-2">
            {BASES.map((b) => (
              <button key={b.id} type="button" aria-pressed={st.base === b.id} onClick={() => update("base", b.id)} className={chip(st.base === b.id)}>{b.label}</button>
            ))}
          </div>

          <h3 className={heading}>Design</h3>
          <div className="grid grid-cols-3 gap-2">
            {DESIGNS.map((d) => (
              <button key={d.id} type="button" aria-pressed={st.design === d.id} onClick={() => update("design", d.id)} className={chip(st.design === d.id)}>{d.label}</button>
            ))}
          </div>

          <h3 className={heading}>Colours</h3>
          <p className="mb-1.5 text-[11px] text-[#aeb0c4]">Background</p>
          <Swatches value={st.bg} onPick={(c) => update("bg", c)} label="Background colour" />
          <p className="mb-1.5 mt-3 text-[11px] text-[#aeb0c4]">Design colour</p>
          <Swatches value={st.acc} onPick={(c) => update("acc", c)} label="Design colour" />
          <p className="mb-1.5 mt-3 text-[11px] text-[#aeb0c4]">{top ? "Top sleeve" : "Pole pocket"}</p>
          <Swatches value={st.pc} onPick={(c) => update("pc", c)} label="Pocket colour" />

          <h3 className={heading}>Background style</h3>
          <div className="grid grid-cols-4 gap-2">
            {BG_STYLES.map((b) => (
              <button key={b.id} type="button" aria-pressed={st.bgStyle === b.id} onClick={() => update("bgStyle", b.id)} className={chip(st.bgStyle === b.id)}>{b.label}</button>
            ))}
          </div>
          <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#34364a] bg-[#171927] px-3 py-3 text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff]">
            <ImagePlus aria-hidden="true" className="size-4 text-[#c9a8ff]" />
            {hasBgImg ? "Change your design image" : "Upload your own design"}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => void chooseBg(e)} />
          </label>
          {st.bgStyle === "image" && hasBgImg && (
            <div className="mt-3">
              <label className="block text-[11px] font-medium text-[#aeb0c4]">
                Design zoom
                <input type="range" min={30} max={400} value={Math.round(st.bgZoom * 100)} onChange={(e) => update("bgZoom", Number(e.target.value) / 100)} className="mt-1 w-full accent-[#8d4bff]" />
              </label>
              <label className="mt-2 block text-[11px] font-medium text-[#aeb0c4]">
                Design left / right
                <input type="range" min={-50} max={50} value={Math.round(st.bgX * 100)} onChange={(e) => update("bgX", Number(e.target.value) / 100)} className="mt-1 w-full accent-[#8d4bff]" />
              </label>
              <label className="mt-2 block text-[11px] font-medium text-[#aeb0c4]">
                Design up / down
                <input type="range" min={-50} max={50} value={Math.round(st.bgY * 100)} onChange={(e) => update("bgY", Number(e.target.value) / 100)} className="mt-1 w-full accent-[#8d4bff]" />
              </label>
              <button type="button" onClick={() => setSt((p) => ({ ...p, bgZoom: 1, bgX: 0, bgY: 0 }))} className={`${chip(false)} mt-2`}>Reset position</button>
              <p className="mt-2 text-[10px] leading-relaxed text-[#9699af]">Sliders se design flag par move/zoom karein. Koi bhi Background style chunne par image hat jati hai.</p>
            </div>
          )}

          <h3 className={heading}>Logo &amp; text</h3>
          <div className="flex gap-2">
            <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-3 text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff]">
              <ImagePlus aria-hidden="true" className="size-4 text-[#c9a8ff]" />
              {hasLogo ? "Change logo" : "Add logo"}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => void chooseLogo(e)} />
            </label>
            {hasLogo && (
              <button type="button" onClick={removeLogo} aria-label="Remove logo" className="grid size-[46px] place-items-center rounded-xl border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
                <Trash2 aria-hidden="true" className="size-4" />
              </button>
            )}
          </div>
          <label className="mt-3 block text-[11px] font-medium text-[#aeb0c4]">
            Logo size
            <input type="range" min={20} max={80} value={st.logoPct} onChange={(e) => update("logoPct", Number(e.target.value))} className="mt-1 w-full accent-[#8d4bff]" />
          </label>
          <label className="mt-3 block text-[11px] font-medium text-[#aeb0c4]">
            Logo position (up / down)
            <input type="range" min={15} max={90} value={st.logoY} onChange={(e) => update("logoY", Number(e.target.value))} className="mt-1 w-full accent-[#8d4bff]" />
          </label>
          <label className="mt-3 block text-[11px] font-medium text-[#aeb0c4]">
            Event text (optional)
            <input value={st.text} maxLength={40} onChange={(e) => update("text", e.target.value)} placeholder="e.g. Annual Meet 2027" className={`${fieldClass} mt-1`} />
          </label>
          <div className="mt-2 flex gap-2">
            {(["horizontal", "vertical"] as const).map((d) => (
              <button key={d} type="button" aria-pressed={st.textDir === d} onClick={() => setTextDir(d)} className={`${chip(st.textDir === d)} capitalize`}>{d}</button>
            ))}
          </div>

          <h3 className={heading}>Preview</h3>
          <label className="block text-[11px] font-medium text-[#aeb0c4]">
            Wind
            <input type="range" min={0} max={100} value={wind} onChange={(e) => setWind(Number(e.target.value))} className="mt-1 w-full accent-[#8d4bff]" />
          </label>
          <button type="button" aria-pressed={wave} onClick={() => setWave((v) => !v)} className={`${chip(wave)} mt-2`}>Waving: {wave ? "on" : "off"}</button>

          {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-900/70 bg-emerald-950/50 p-3 text-xs text-emerald-200">{notice}</p>}
          {error && <p role="alert" className="mt-4 rounded-xl border border-red-900/70 bg-red-950/50 p-3 text-xs text-red-200">{error}</p>}
        </aside>
      </div>
    </section>
  );
}