"use client";

import { useTemplate } from "@/lib/templateBus";
import { TemplatePanel, templatesFor, useCatalog } from "./TemplatePicker";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ArrowLeft, ChevronDown, ChevronUp, Download, Flag as FlagIcon, ImagePlus, LayoutGrid, Palette, Paintbrush, Rotate3d, RotateCcw, Trash2 } from "lucide-react";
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
type ViewId = "front" | "side" | "back" | "top";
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
  { id: "side", label: "3/4 View" },
  { id: "back", label: "Back" },
  { id: "top", label: "Top" },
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

/* ---------- 3D scene helpers (units = inches, ground at y = 0) ----------
   Look: "3D Rectangular Pole Flag Customizer" HTML jaisa - real pole diameter (circumference / pi),
   pole par chadha stitched sleeve + rings, weave bump, studio lighting, floor grid, cloth physics. */
const BOTTOM_CLEAR = 42; // flag ke neeche pole (stick) ki lambai (inch)
const FINIAL_OFF = 0;    // flag ke upar pole ka hissa (inch) - 0 = flag ke top par hi khatam, upar kuch nahi dikhta

function disposeTree(o: THREE.Object3D) {
  o.traverse((n) => {
    const m = n as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (mat) (Array.isArray(mat) ? mat : [mat]).forEach((x) => {
      const mm = x as THREE.MeshStandardMaterial;
      mm.map?.dispose(); mm.bumpMap?.dispose(); x.dispose();
    });
  });
}

/** Halka polyester weave (bump) texture */
function createWeaveTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#808080"; ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const v = (x + y) % 4 === 0 ? 148 : 108;
      ctx.fillStyle = `rgb(${v},${v},${v})`; ctx.fillRect(x, y, 2, 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeBase(id: BaseId, poleR: number): THREE.Group {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9bec6, metalness: 0.8, roughness: 0.32 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.35 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m;
  };
  const collar = (h: number, y: number) => add(new THREE.CylinderGeometry(poleR * 1.65, poleR * 2.1, h, 28), dark, 0, y, 0);
  if (id === "spike") {
    const cone = add(new THREE.ConeGeometry(1.4, 16, 20), steel, 0, -8, 0); cone.rotation.x = Math.PI;
    collar(2.7, 1.35);
  } else if (id === "cross") {
    add(new THREE.BoxGeometry(46, 1.6, 2.6), steel, 0, 0.8, 0, Math.PI / 4);
    add(new THREE.BoxGeometry(46, 1.6, 2.6), steel, 0, 0.8, 0, -Math.PI / 4);
    collar(4, 2.6);
  } else if (id === "water") {
    add(new THREE.CylinderGeometry(11, 12, 5.5, 48), dark, 0, 2.75, 0);
    add(new THREE.CylinderGeometry(3.2, 3.8, 3, 24), steel, 0, 7, 0);
  } else if (id === "square") {
    add(new THREE.CylinderGeometry(9.3, 10.1, 0.8, 40), dark, 0, 0.4, 0); // HTML wali heavy round plate
    collar(2.7, 2.15);
  } else {
    add(new THREE.BoxGeometry(42, 1.8, 20), dark, 0, 0.9, 0);
    add(new THREE.BoxGeometry(6, 6, 6), steel, 0, 4.5, 0);
  }
  g.traverse((n) => { if ((n as THREE.Mesh).isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  return g;
}

type Flag3D = { geo: THREE.PlaneGeometry; base: Float32Array; startX: number; bottomY: number; mw: number; h: number };
type Api = {
  apply: (s: FlexState, bg: HTMLImageElement | null, logo: HTMLImageElement | null) => void;
  setWave: (on: boolean, wind: number) => void;
  setSpin: (on: boolean) => void;
  setView: (v: ViewId) => void;
};

function createViewer(host: HTMLDivElement): { api: Api; destroy: () => void } {
  const BG = 0x0f172a;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const el = renderer.domElement;
  el.style.cssText = "display:block;width:100%;height:100%;cursor:grab;touch-action:none";
  host.appendChild(el);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.fog = new THREE.Fog(BG, 190, 520);

  // metal ke reflection ke liye halka environment
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.35;

  // studio three-point lighting
  scene.add(new THREE.HemisphereLight(0xffffff, 0x1e293b, 2.6));
  const key = new THREE.DirectionalLight(0xffffff, 3.6);
  key.position.set(72, 124, 95);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 20, far: 520 });
  key.shadow.bias = -0.0004;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x93c5fd, 1.6);
  rim.position.set(-78, 90, -68);
  scene.add(rim);

  // floor + grid
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(270, 64),
    new THREE.MeshStandardMaterial({ color: 0x162033, roughness: 0.45, metalness: 0.2 }),
  );
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  scene.add(floor);
  const grid = new THREE.GridHelper(540, 48, 0x334155, 0x1e293b);
  grid.position.y = 0.02;
  scene.add(grid);

  const FOV = 42;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 3000);
  const controls = new OrbitControls(camera, el);
  controls.enableDamping = true; controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = 40; controls.maxDistance = 520;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.autoRotateSpeed = 2.2;
  let userMoved = false;
  controls.addEventListener("start", () => { userMoved = true; });

  const weave = createWeaveTexture();
  const rig = new THREE.Group();
  scene.add(rig);
  let flag: Flag3D | null = null;
  let waveOn = true, wind = 25;
  let fitKey = "";
  let fitSize = { w: 30, h: 40 };

  // flag poora frame mein aaye: size + screen aspect ke hisaab se camera ki doori
  const fitDistance = () => {
    const tv = Math.tan((FOV * Math.PI) / 360);
    const th = tv * camera.aspect;
    const dv = (BOTTOM_CLEAR + fitSize.h + FINIAL_OFF + 8) / (2 * tv); // poori stick (base se finial tak) frame mein
    const dh = (fitSize.w + 24) / (2 * th);
    return Math.max(dv, dh) * 1.06;
  };
  const refit = () => {
    const off = camera.position.clone().sub(controls.target);
    if (off.lengthSq() < 1e-6) off.set(0.1, 0.12, 1);
    off.setLength(fitDistance());
    camera.position.copy(controls.target).add(off);
    controls.update();
  };

  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!userMoved) refit();
  };

  controls.target.set(0, BOTTOM_CLEAR + 40 * 0.46, 0);
  camera.position.set(8, controls.target.y + 6, 90);
  controls.update();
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
      const P = s.pocket;                       // pocket = pole ka circumference
      const poleR = P / (2 * Math.PI);          // real pole radius
      const sleeveR = poleR + 0.18;             // pole par chadhe kapde ki moti
      const mw = w - P;                         // flag ka khula hissa
      const bottomY = BOTTOM_CLEAR, topY = BOTTOM_CLEAR + h;
      const poleH = BOTTOM_CLEAR + h + FINIAL_OFF;
      rig.position.x = -w * 0.42;               // assembly centre ke paas, taaki 360° orbit saaf ghume

      // pole (flag ke top par khatam, upar koi ball/stick nahi)
      const poleMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.22, metalness: 0.88 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(poleR, poleR, poleH, 32), poleMat);
      pole.position.y = poleH / 2; pole.castShadow = true; pole.receiveShadow = true;
      rig.add(pole);

      // stitched fabric sleeve + retaining rings
      const sBump = weave.clone(); sBump.needsUpdate = true;
      sBump.repeat.set((P * 1.2) / 1.25, h / 1.25);
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(sleeveR, sleeveR, h + 0.09, 48, 1, true),
        new THREE.MeshStandardMaterial({ color: new THREE.Color(s.pc), bumpMap: sBump, bumpScale: 0.05, roughness: 0.78, metalness: 0.04, side: THREE.DoubleSide }),
      );
      sleeve.position.y = (bottomY + topY) / 2; sleeve.castShadow = true; sleeve.receiveShadow = true;
      rig.add(sleeve);
      const cap = new THREE.Mesh(new THREE.CircleGeometry(sleeveR, 48), sleeve.material); // sleeve ka top band
      cap.rotation.x = -Math.PI / 2; cap.position.y = topY + 0.045; cap.castShadow = true; rig.add(cap);
      const ringMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.6 });
      for (const y of [topY - 0.22, bottomY + 0.22]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(sleeveR + 0.05, 0.09, 12, 48), ringMat);
        ring.rotation.x = Math.PI / 2; ring.position.y = y; rig.add(ring);
      }

      // flag ka kapda: front artwork (pocket kaat kar) + back par readable print
      const cv = document.createElement("canvas");
      renderFlat(cv, s, w, h, PREVIEW_PPI, 1, bg, logo, true);
      const front = new THREE.CanvasTexture(cv);
      front.colorSpace = THREE.SRGBColorSpace;
      front.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
      const pPx = Math.round(P * PREVIEW_PPI);
      const fr = (cv.width - pPx) / cv.width, fo = pPx / cv.width;
      front.repeat.set(fr, 1); front.offset.set(fo, 0);
      const back = front.clone(); back.needsUpdate = true;
      back.repeat.set(-fr, 1); back.offset.set(1, 0);   // pichhe se dekhne par bhi sidha padha jaye

      const cBump = weave.clone(); cBump.needsUpdate = true;
      cBump.repeat.set(mw / 1.25, h / 1.25);
      const startX = sleeveR * 0.7;
      const geo = new THREE.PlaneGeometry(mw, h, 56, 64);
      geo.translate(startX + mw / 2, bottomY + h / 2, 0);
      const common = { bumpMap: cBump, bumpScale: 0.06, roughness: 0.74, metalness: 0.03, alphaTest: 0.5 } as const;
      const frontMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ ...common, map: front, side: THREE.FrontSide }));
      const backMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ ...common, bumpMap: cBump, map: back, side: THREE.BackSide }));
      for (const m of [frontMesh, backMesh]) { m.castShadow = true; m.receiveShadow = true; rig.add(m); }
      flag = { geo, base: Float32Array.from(geo.attributes.position.array as ArrayLike<number>), startX, bottomY, mw, h };

      rig.add(makeBase(s.base, poleR));

      // camera: size/pocket badle to flag ke center par target aur naya fit
      controls.target.set(0, poleH / 2, 0);
      const key2 = `${w}x${h}`;
      fitSize = { w, h };
      if (key2 !== fitKey) { fitKey = key2; userMoved = false; refit(); } else controls.update();
    },
    setWave(on, wd) { waveOn = on; wind = wd; },
    setSpin(on) { controls.autoRotate = on; },
    setView(v) {
      userMoved = false;
      const sph = new THREE.Spherical(fitDistance(), Math.PI / 2 - 0.06, 0);
      if (v === "side") { sph.theta = 0.85; sph.phi = Math.PI / 2 - 0.17; }
      else if (v === "back") sph.theta = Math.PI;
      else if (v === "top") { sph.phi = 0.12; sph.radius *= 1.05; }
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
      controls.update();
    },
  };

  const t0 = performance.now();
  let raf = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    const f = flag;
    if (f) {
      // HTML wali cloth physics (inch mein): gravity sag + travelling wind wave
      const wnd = waveOn ? Math.max(0, Math.min(1, wind / 100)) : 0;
      const time = (performance.now() - t0) / 1000;
      const pos = f.geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const bx = f.base[i * 3], by = f.base[i * 3 + 1], bz = f.base[i * 3 + 2];
        const u = Math.max(0, Math.min(1, (bx - f.startX) / f.mw));
        const v = Math.max(0, Math.min(1, (by - f.bottomY) / f.h));
        const sag = -(1 - wnd * 0.85) * Math.pow(u, 1.6) * 1.0 * (1 - v * 0.4);
        let wz: number;
        if (wnd > 0.005) {
          const t = time * (2.2 + wnd * 2.5);
          const primary = Math.sin(u * 4.5 - t + v * 1.6) * 1.9;
          const secondary = Math.cos(u * 8 - t * 1.4 - v * 2.8) * 0.56;
          wz = (primary + secondary) * Math.pow(u, 1.25) * (wnd * 1.4);
        } else {
          wz = Math.sin(u * 4 + v * 1.5) * 0.33 * Math.pow(u, 1.3);
        }
        pos.setXYZ(i, bx - Math.abs(wz) * 0.12 * u, by + sag, bz + wz);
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
      disposeTree(floor); grid.geometry.dispose(); (grid.material as THREE.Material).dispose();
      weave.dispose(); envTex.dispose(); pmrem.dispose();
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

type PanelTab = "templates" | "flag" | "design" | "colors" | "logo";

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
  // mobile: neeche ka panel tabs mein bata hua hai (desktop par sab sections ek saath)
  const [tab, setTab] = useState<PanelTab>("flag");
  const [panelOpen, setPanelOpen] = useState(true);

  const shape = shapeOf(st.shapeId);
  const top = shape.pocketPos === "top";
  const catalog = useCatalog();
  const templateProduct = `flex-${st.shapeId}`;
  const templateCount = templatesFor(catalog.designs, templateProduct).length;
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
  useTemplate((file) => {
    if (!file) return;
    void loadImage(file).then((img) => {
      bgImgRef.current = img;
      setHasBgImg(true); setError("");
      setSt((p) => ({ ...p, bgStyle: "image", bgZoom: 1, bgX: 0, bgY: 0 }));
    }).catch(() => setError("Template add nahi ho saka."));
  });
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

  const fieldClass = "w-full rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2.5 text-base text-[#f1f0fa] outline-none focus:border-[#8d4bff] md:py-2 md:text-sm";
  const headerButton = "flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-xs font-semibold text-[#ececf7] hover:bg-[#24263a] sm:text-sm";
  const heading = "mb-2 mt-5 first:mt-0 md:first:mt-5 text-[11px] font-semibold uppercase tracking-[.12em] text-[#9a9a90]";
  const chip = (on: boolean) =>
    `min-h-10 rounded-xl border px-3 py-2 text-xs font-semibold transition md:min-h-0 ${on ? "border-[#8d4bff] bg-[#661cff]/25 text-white" : "border-[#34364a] bg-[#171927] text-[#d8d9eb] hover:border-[#8d4bff]"}`;

  const Swatches = ({ value, onPick, label }: { value: string; onPick: (c: string) => void; label: string }) => (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      {COLORS.map((c) => (
        <button key={c} type="button" aria-label={`${label} ${c}`} aria-pressed={value === c} onClick={() => onPick(c)} style={{ background: c }}
          className={`size-9 rounded-full border-2 md:size-7 ${value === c ? "border-white ring-2 ring-[#8d4bff]" : "border-[#34364a]"}`} />
      ))}
      <input type="color" value={value} onChange={(e) => onPick(e.target.value)} aria-label={`${label} custom`} className="size-10 cursor-pointer rounded-[10px] md:size-[34px] border border-white/20 bg-transparent p-0" />
    </div>
  );

  const { w: dw, h: dh } = dimsFor(st);

  // mobile par sirf active tab ka section dikhe, desktop (md+) par sab
  const show = (t: PanelTab) => (tab === t ? "block" : "hidden md:block");
  const tabs: { id: PanelTab; label: string; Icon: typeof LayoutGrid }[] = [
    { id: "templates", label: `Templates (${templateCount})`, Icon: LayoutGrid },
    { id: "flag", label: "Flag", Icon: FlagIcon },
    { id: "design", label: "Design", Icon: Paintbrush },
    { id: "colors", label: "Colors", Icon: Palette },
    { id: "logo", label: "Logo & text", Icon: ImagePlus },
  ];
  const pickTab = (id: PanelTab) => { setTab(id); setPanelOpen(true); };
  // keyboard khulne par focused field dikhta rahe
  const keepFocusVisible = (e: React.FocusEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || (el as HTMLInputElement).type === "range") return;
    if (window.matchMedia("(min-width: 768px)").matches) return;
    window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
  };

  return (
    <section className="fixed inset-0 z-[60] flex flex-col bg-[#090a14] text-[#f5f4ff]" aria-label="Flex flag editor">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#26283b] bg-[#0e101c]/95 px-2.5 sm:px-5 md:h-[68px]">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button type="button" onClick={onBack} aria-label="Back to products" className="grid size-10 shrink-0 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
            <ArrowLeft aria-hidden="true" className="size-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold sm:text-base">Flex Flag Editor</h1>
            <p className="hidden text-[10px] text-[#9699af] sm:block">{shape.label} flag · {dw} × {dh} in · {top ? "Top sleeve" : "Pole pocket"} {st.pocket} in</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button type="button" onClick={downloadPdf} aria-label="Download print PDF" className={`${headerButton} max-sm:px-2.5`}>
            <Download aria-hidden="true" className="size-4" />
            <span className="hidden sm:inline">Print PDF</span>
          </button>
          <button type="button" onClick={downloadPng} aria-label="Download PNG" className="flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-[#5e19ff] to-[#a51eff] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-110 sm:text-sm">
            <Download aria-hidden="true" className="size-4" />
            <span className="max-[380px]:hidden">PNG</span>
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[300px_minmax(0,1fr)_380px] md:grid-rows-1">
        <div className="relative min-h-[28dvh] flex-1 overflow-hidden md:col-start-2 md:row-start-1 md:min-h-0 bg-[radial-gradient(ellipse_at_50%_42%,#24253b_0%,#11131f_55%,#080912_100%)]">
          <div ref={hostRef} role="img" aria-label={`${shape.label} flag 3D view`} className="absolute inset-0" />
          <p className="pointer-events-none absolute bottom-3 left-4 hidden text-[11px] text-[#9699af] md:block">Drag to rotate 360° · Scroll / pinch to zoom</p>
          <p className="pointer-events-none absolute left-2.5 top-3 rounded-full bg-black/40 px-2.5 py-1 text-[10px] text-[#c9cbe0] backdrop-blur md:hidden">Drag = rotate · Pinch = zoom</p>
          <div className="absolute right-2.5 top-2.5 flex gap-2 md:hidden">
            <button type="button" onClick={resetAll} aria-label="Reset everything" className="grid size-10 place-items-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur active:scale-95">
              <RotateCcw aria-hidden="true" className="size-4" />
            </button>
            <button type="button" onClick={() => setSpin((v) => !v)} aria-label="360 degree auto spin" aria-pressed={spin} className={`grid size-10 place-items-center rounded-full border border-white/15 text-white backdrop-blur active:scale-95 ${spin ? "bg-[#661cff]" : "bg-black/45"}`}>
              <Rotate3d aria-hidden="true" className="size-4" />
            </button>
          </div>
          <div role="group" aria-label="View" className="absolute inset-x-2.5 bottom-2.5 flex gap-1 rounded-2xl border border-white/10 bg-black/45 p-1 backdrop-blur md:hidden">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" aria-pressed={st.view === v.id} onClick={() => update("view", v.id)} className={`min-h-10 flex-1 rounded-xl px-1 text-xs font-semibold ${st.view === v.id ? "bg-[#661cff] text-white" : "text-[#d8d9eb]"}`}>{v.label}</button>
            ))}
          </div>
        </div>

        {/* mobile: tab bar + bottom panel. md+: "contents" ban jata hai, 3 columns pehle jaise */}
        <div className="flex shrink-0 flex-col border-t border-[#26283b] bg-[#0e101c] pb-[env(safe-area-inset-bottom)] md:contents">
          <div className="flex shrink-0 items-center md:hidden">
            <nav aria-label="Editor sections" role="tablist" className="flex min-w-0 flex-1 gap-1 overflow-x-auto px-2 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {tabs.map(({ id, label, Icon }) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => pickTab(id)}
                  className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition ${tab === id && panelOpen ? "bg-[#661cff] text-white" : "bg-[#171927] text-[#b8b9cc]"}`}>
                  <Icon aria-hidden="true" className="size-4" />
                  {label}
                </button>
              ))}
            </nav>
            <button type="button" onClick={() => setPanelOpen((v) => !v)} aria-label={panelOpen ? "Panel chhupao, 3D bada dekho" : "Panel kholo"} aria-expanded={panelOpen} className="mr-2 grid size-10 shrink-0 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7]">
              {panelOpen ? <ChevronDown aria-hidden="true" className="size-5" /> : <ChevronUp aria-hidden="true" className="size-5" />}
            </button>
          </div>

        {/* Templates: desktop par hamesha khula left panel, mobile par Templates tab */}
        <aside aria-label="Flag templates" className={`${panelOpen && tab === "templates" ? "flex" : "hidden"} h-[42dvh] min-h-0 flex-col border-t border-[#26283b] bg-[#0e101c] md:col-start-1 md:row-start-1 md:flex md:h-auto md:border-r md:border-t-0`}>
          <h2 className="px-3 pt-3 text-sm font-bold">Templates ({templateCount})</h2>
          <TemplatePanel designs={catalog.designs} product={templateProduct} loadError={catalog.error} />
        </aside>

        <aside onFocus={keepFocusVisible} className={`${panelOpen && tab !== "templates" ? "block" : "hidden"} h-[42dvh] min-h-0 overflow-y-auto overscroll-contain border-t border-[#26283b] bg-[#10121f] p-4 md:col-start-3 md:row-start-1 md:block md:h-auto md:border-l md:border-t-0 md:p-5`}>
          {notice && <p role="status" className="mb-4 rounded-xl border border-emerald-900/70 bg-emerald-950/50 p-3 text-xs text-emerald-200">{notice}</p>}
          {error && <p role="alert" className="mb-4 rounded-xl border border-red-900/70 bg-red-950/50 p-3 text-xs text-red-200">{error}</p>}
          <div className="hidden items-center justify-between md:flex">
            <div>
              <h2 className="text-sm font-bold">Flag settings</h2>
              <p className="mt-1 text-[11px] text-[#9699af]">Changes live preview mein dikhte hain.</p>
            </div>
            <button type="button" title="Reset everything" aria-label="Reset everything" onClick={resetAll} className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
              <RotateCcw aria-hidden="true" className="size-4" />
            </button>
          </div>

          <div className={show("flag")}>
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

          </div>
          <div className="hidden md:block">
          <h3 className={heading}>View</h3>
          <div className="flex gap-2">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" aria-pressed={st.view === v.id} onClick={() => update("view", v.id)} className={`${chip(st.view === v.id)} flex-1`}>{v.label}</button>
            ))}
          </div>
          <button type="button" aria-pressed={spin} onClick={() => setSpin((v) => !v)} className={`${chip(spin)} mt-2 w-full`}>360° auto spin: {spin ? "on" : "off"}</button>

          </div>
          <div className={show("flag")}>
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

          </div>
          <div className={show("design")}>
          <h3 className={heading}>Design</h3>
          <div className="grid grid-cols-3 gap-2">
            {DESIGNS.map((d) => (
              <button key={d.id} type="button" aria-pressed={st.design === d.id} onClick={() => update("design", d.id)} className={chip(st.design === d.id)}>{d.label}</button>
            ))}
          </div>

          </div>
          <div className={show("colors")}>
          <h3 className={heading}>Colours</h3>
          <p className="mb-1.5 text-[11px] text-[#aeb0c4]">Background</p>
          <Swatches value={st.bg} onPick={(c) => update("bg", c)} label="Background colour" />
          <p className="mb-1.5 mt-3 text-[11px] text-[#aeb0c4]">Design colour</p>
          <Swatches value={st.acc} onPick={(c) => update("acc", c)} label="Design colour" />
          <p className="mb-1.5 mt-3 text-[11px] text-[#aeb0c4]">{top ? "Top sleeve" : "Pole pocket"}</p>
          <Swatches value={st.pc} onPick={(c) => update("pc", c)} label="Pocket colour" />

          </div>
          <div className={show("design")}>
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
                <input type="range" min={30} max={400} value={Math.round(st.bgZoom * 100)} onChange={(e) => update("bgZoom", Number(e.target.value) / 100)} className="mt-1 h-8 w-full accent-[#8d4bff] md:h-auto" />
              </label>
              <label className="mt-2 block text-[11px] font-medium text-[#aeb0c4]">
                Design left / right
                <input type="range" min={-50} max={50} value={Math.round(st.bgX * 100)} onChange={(e) => update("bgX", Number(e.target.value) / 100)} className="mt-1 h-8 w-full accent-[#8d4bff] md:h-auto" />
              </label>
              <label className="mt-2 block text-[11px] font-medium text-[#aeb0c4]">
                Design up / down
                <input type="range" min={-50} max={50} value={Math.round(st.bgY * 100)} onChange={(e) => update("bgY", Number(e.target.value) / 100)} className="mt-1 h-8 w-full accent-[#8d4bff] md:h-auto" />
              </label>
              <button type="button" onClick={() => setSt((p) => ({ ...p, bgZoom: 1, bgX: 0, bgY: 0 }))} className={`${chip(false)} mt-2`}>Reset position</button>
              <p className="mt-2 text-[10px] leading-relaxed text-[#9699af]">Sliders se design flag par move/zoom karein. Koi bhi Background style chunne par image hat jati hai.</p>
            </div>
          )}

          </div>
          <div className={show("logo")}>
          <h3 className={heading}>Logo &amp; text</h3>
          <div className="flex gap-2">
            <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-3 text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff]">
              <ImagePlus aria-hidden="true" className="size-4 text-[#c9a8ff]" />
              {hasLogo ? "Change logo" : "Add logo"}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => void chooseLogo(e)} />
            </label>
            {hasLogo && (
              <button type="button" onClick={removeLogo} aria-label="Remove logo" className="grid size-12 place-items-center rounded-xl border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
                <Trash2 aria-hidden="true" className="size-4" />
              </button>
            )}
          </div>
          <label className="mt-3 block text-[11px] font-medium text-[#aeb0c4]">
            Logo size
            <input type="range" min={20} max={80} value={st.logoPct} onChange={(e) => update("logoPct", Number(e.target.value))} className="mt-1 h-8 w-full accent-[#8d4bff] md:h-auto" />
          </label>
          <label className="mt-3 block text-[11px] font-medium text-[#aeb0c4]">
            Logo position (up / down)
            <input type="range" min={15} max={90} value={st.logoY} onChange={(e) => update("logoY", Number(e.target.value))} className="mt-1 h-8 w-full accent-[#8d4bff] md:h-auto" />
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

          </div>
          <div className={show("flag")}>
          <h3 className={heading}>Preview</h3>
          <label className="block text-[11px] font-medium text-[#aeb0c4]">
            Wind
            <input type="range" min={0} max={100} value={wind} onChange={(e) => setWind(Number(e.target.value))} className="mt-1 h-8 w-full accent-[#8d4bff] md:h-auto" />
          </label>
          <button type="button" aria-pressed={wave} onClick={() => setWave((v) => !v)} className={`${chip(wave)} mt-2`}>Waving: {wave ? "on" : "off"}</button>
          </div>

        </aside>
        </div>
      </div>
    </section>
  );
}