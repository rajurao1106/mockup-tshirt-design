"use client";

import { useTemplate } from "@/lib/templateBus";
import { TemplatePanel, templatesFor, useCatalog } from "./TemplatePicker";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { ArrowLeft, ChevronDown, ChevronUp, Download, FileSpreadsheet, ImageDown, LayoutGrid, ListChecks, Palette, Rotate3d, RotateCcw, Ruler, Settings2, Type as TypeIcon, Upload } from "lucide-react";
import { FONTS, FONT_BY_KEY, H, HW, TEMPLATES, applyDesign, drawLogo, fmt, renderHalf, restoreColors, snapshotColors, st } from "@/lib/lanyardDesigns";

type SceneApi = {
  redraw: () => void;
  resetView: () => void;
  shot: () => string;
  setMetal: (metal: "silver" | "gold" | "black") => void;
  setCard: (visible: boolean) => void;
  setBg: (color: string) => void;
  setSpin: (on: boolean) => void;
  setSize: (widthMm: number, lengthMm: number) => void;
};

type PanelTab = "designs" | "edit" | "size" | "colors" | "scene" | "batch";

const METALS = { silver: [0xc9ced6, 0.22], gold: [0xd9a93b, 0.24], black: [0x2b2b30, 0.35] } as const;
const BGS = ["#e9edf3", "#f5efe4", "#dfe9e2", "#cfd8ea", "#15171e"];
const FONT_LINK_ID = "lanyard-editor-fonts";
const FONT_HREF =
  "https://fonts.googleapis.com/css2?family=Montserrat:wght@800&family=Poppins:wght@700&family=Playfair+Display:wght@800&family=Oswald:wght@600&family=Bebas+Neue&family=Cinzel:wght@700&family=Roboto+Slab:wght@800&display=swap";

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ---------------- ZIP / Excel import helpers ---------------- */
type LanyardItem = {
  id: string;
  name: string;
  sub: string;
  tpl: number;
  font: string;
  colors: string[] | null;
  logo: HTMLCanvasElement | null;
  widthMm: number;
  lengthMm: number;
};

/* Lanyard size (Excel columns "Width" / "Length", in mm; cm / inch also understood) */
const DEFAULT_WIDTH_MM = 20;
const DEFAULT_LENGTH_MM = 900; // full loop length
const WIDTH_RANGE = [5, 60] as const;
const LENGTH_RANGE = [300, 1500] as const;
const clampNum = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));
function parseMm(raw: string, fallback: number) {
  const text = raw.trim().toLowerCase().replace(/,/g, ".");
  if (!text) return fallback;
  const num = Number.parseFloat(text);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  if (/(inch|inches|in|\")\s*$/.test(text)) return num * 25.4;
  if (/cm\s*$/.test(text)) return num * 10;
  if (/(^|[\d\s])m\s*$/.test(text)) return num * 1000;
  return num;
}

const normKey = (value: unknown) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const COLUMN_ALIASES: Record<string, string[]> = {
  name: ["companyname", "company", "name", "schoolname", "school", "organization", "organisation", "institute"],
  sub: ["tagline", "subtitle", "subtitleline", "sub", "slogan", "line2"],
  design: ["design", "designno", "designnumber", "template", "style"],
  logo: ["logo", "logofile", "logoname", "logoimage", "image"],
  font: ["font", "fontname"],
  width: ["width", "widthmm", "lanyardwidth", "ribbonwidth", "w"],
  length: ["length", "lengthmm", "lanyardlength", "totallength", "l"],
};

function normHex(value: string) {
  const v = value.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(v)) return `#${v.split("").map((c) => c + c).join("")}`.toLowerCase();
  if (/^[0-9a-f]{6}$/i.test(v)) return `#${v}`.toLowerCase();
  return null;
}

function findDesign(value: string) {
  const text = value.trim();
  if (!text) return 0;
  const num = Number.parseInt(text, 10);
  if (/^\d+$/.test(text) && num >= 1 && num <= TEMPLATES.length) return num - 1;
  const key = normKey(text);
  const byName = TEMPLATES.findIndex((t) => normKey(t.name) === key);
  return byName >= 0 ? byName : 0;
}

function findFont(value: string) {
  const key = normKey(value);
  if (!key) return null;
  const hit = FONTS.find((f) => normKey(f.key) === key || normKey(f.label) === key || normKey(f.label).startsWith(key));
  return hit ? hit.key : null;
}

function keyedLogo(src: HTMLCanvasElement | null, keyOut: boolean): HTMLCanvasElement | null {
  if (!src || !keyOut) return src;
  const c = document.createElement("canvas");
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext("2d")!;
  g.drawImage(src, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  const p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const m = Math.min(p[i], p[i + 1], p[i + 2]);
    if (m > 240) p[i + 3] = 0;
    else if (m > 205) p[i + 3] = Math.min(p[i + 3], Math.round(((240 - m) / 35) * 255));
  }
  g.putImageData(d, 0, 0);
  return c;
}

function dataUrlToCanvas(url: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const iw = img.naturalWidth || 256;
      const ih = img.naturalHeight || 256;
      const sc = Math.min(1, 1024 / Math.max(iw, ih));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(iw * sc));
      c.height = Math.max(1, Math.round(ih * sc));
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      resolve(c);
    };
    img.onerror = () => reject(new Error("logo image read nahi hui"));
    img.src = url;
  });
}

const mimeOf = (name: string) => {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "gif" ? "image/gif" : ext === "svg" ? "image/svg+xml" : "image/jpeg";
};
const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));
const safeName = (value: string) => value.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_").slice(0, 40) || "lanyard";

async function parseLanyardZip(file: File): Promise<{ items: LanyardItem[]; skipped: string[] }> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const entries = Object.values(zip.files).filter((entry) => !entry.dir && !/(^|\/)(__MACOSX|\.)/.test(entry.name));
  const sheetEntry = entries.find((entry) => /\.(xlsx|xls|csv)$/i.test(entry.name));
  if (!sheetEntry) throw new Error("ZIP ke andar Excel (.xlsx) file nahi mili.");

  const images: Record<string, JSZip.JSZipObject> = {};
  let commonLogo: JSZip.JSZipObject | null = null;
  for (const entry of entries) {
    if (!/\.(png|jpe?g|webp|gif|svg)$/i.test(entry.name)) continue;
    const base = (entry.name.split("/").pop() ?? entry.name).toLowerCase();
    images[base] = entry;
    images[base.replace(/\.[^.]+$/, "")] = entry;
    if (/^logo\.[a-z]+$/.test(base)) commonLogo = entry;
  }
  const cache = new Map<string, Promise<HTMLCanvasElement | null>>();
  const loadLogo = (entry: JSZip.JSZipObject | undefined | null) => {
    if (!entry) return Promise.resolve(null);
    if (!cache.has(entry.name)) {
      cache.set(
        entry.name,
        entry.async("base64").then((b64) => dataUrlToCanvas(`data:${mimeOf(entry.name)};base64,${b64}`)).catch(() => null),
      );
    }
    return cache.get(entry.name)!;
  };

  const workbook = XLSX.read(await sheetEntry.async("arraybuffer"), { type: "array" });
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]], { defval: "", raw: false });
  const batch = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const items: LanyardItem[] = [];
  const skipped: string[] = [];

  for (const [index, row] of rows.entries()) {
    const values: Record<string, string> = {};
    Object.entries(row).forEach(([heading, value]) => { values[normKey(heading)] = String(value ?? "").trim(); });
    const pick = (field: string) => {
      for (const alias of COLUMN_ALIASES[field]) if (values[alias]) return values[alias];
      return "";
    };
    const name = pick("name");
    if (!name) continue;
    const tpl = findDesign(pick("design"));
    const colors = TEMPLATES[tpl].colors.map((c) => c[1]);
    let customColors = false;
    for (let n = 1; n <= colors.length; n++) {
      const raw = values[`color${n}`] || values[`colour${n}`] || values[`c${n}`];
      const hex = raw ? normHex(raw) : null;
      if (hex) { colors[n - 1] = hex; customColors = true; }
    }
    const logoKey = pick("logo").toLowerCase();
    let entry = logoKey ? images[logoKey] ?? images[(logoKey.split("/").pop() ?? logoKey).replace(/\.[^.]+$/, "")] : undefined;
    if (!entry && logoKey) skipped.push(`${name}: logo "${pick("logo")}" ZIP mein nahi mila`);
    if (!entry && !logoKey) entry = commonLogo ?? undefined;
    items.push({
      id: `${batch}-${index}`,
      name,
      sub: pick("sub"),
      tpl,
      font: findFont(pick("font")) ?? "Montserrat",
      colors: customColors ? colors : null,
      logo: await loadLogo(entry),
      widthMm: Math.round(clampNum(parseMm(pick("width"), DEFAULT_WIDTH_MM), WIDTH_RANGE) * 10) / 10,
      lengthMm: Math.round(clampNum(parseMm(pick("length"), DEFAULT_LENGTH_MM), LENGTH_RANGE)),
    });
  }
  return { items, skipped };
}

function download(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function LanyardEditor({ onBack }: { onBack: () => void }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const logoPrevRef = useRef<HTMLCanvasElement>(null);
  const thumbRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const apiRef = useRef<SceneApi | null>(null);
  const logoOrigRef = useRef<HTMLCanvasElement | null>(null);

  const [tpl, setTpl] = useState(0);
  const [artOn, setArtOn] = useState(false); // admin ka uploaded template strap par laga hai
  const catalog = useCatalog();
  const [name, setName] = useState("YOUR COMPANY NAME");
  const [sub, setSub] = useState("TAGLINE OR SUB TITLE HERE");
  const [font, setFont] = useState("Montserrat");
  const [upper, setUpper] = useState(true);
  const [showSub, setShowSub] = useState(true);
  const [textScale, setTextScale] = useState(100);
  const [logoScale, setLogoScale] = useState(100);
  const [logoShape, setLogoShape] = useState<"original" | "rounded" | "circle">("original");
  const [keyWhite, setKeyWhite] = useState(false);
  const [logoVersion, setLogoVersion] = useState(0);
  const [colorTick, setColorTick] = useState(0);
  const [bg, setBg] = useState(BGS[0]);
  const [metal, setMetal] = useState<"silver" | "gold" | "black">("silver");
  const [card, setCard] = useState(false);
  const [sway, setSway] = useState(false);
  const [spin, setSpin] = useState(false);
  const [widthMm, setWidthMm] = useState(DEFAULT_WIDTH_MM);
  const [lengthMm, setLengthMm] = useState(DEFAULT_LENGTH_MM);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [items, setItems] = useState<LanyardItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // mobile: neeche ka panel tabs mein bata hua hai (desktop par saare sections ek saath dikhte hain)
  const [tab, setTab] = useState<PanelTab>("designs");
  const [panelOpen, setPanelOpen] = useState(true);

  /* ------------------------------------------------------------------ */
  /* 3D scene (built once)                                              */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    const stage = stageRef.current;
    const glCanvas = glRef.current;
    if (!stage || !glCanvas) return;

    if (!document.getElementById(FONT_LINK_ID)) {
      const link = document.createElement("link");
      link.id = FONT_LINK_ID;
      link.rel = "stylesheet";
      link.href = FONT_HREF;
      document.head.appendChild(link);
    }

    const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(st.bg);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.55;

    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 20);
    const home = { pos: new THREE.Vector3(0, -0.06, 1.38), target: new THREE.Vector3(0, -0.09, 0) };
    camera.position.copy(home.pos);
    const controls = new OrbitControls(camera, glCanvas);
    controls.target.copy(home.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.35;
    controls.maxDistance = 3;
    controls.minPolarAngle = 0;
    controls.maxPolarAngle = Math.PI;
    controls.autoRotateSpeed = 3;
    controls.update();

    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(0.18, 0.35, 1.3);
    scene.add(key);
    const backLight = new THREE.DirectionalLight(0xffffff, 1.0);
    backLight.position.set(-0.18, 0.35, -1.3);
    scene.add(backLight);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb8bcc8, 0.3));

    const rig = new THREE.Group();
    scene.add(rig);

    /* ribbon texture + material */
    const TEX_W = 4096;
    const TEX_H = Math.round((TEX_W * H) / HW);
    const stripCanvas = document.createElement("canvas");
    stripCanvas.width = TEX_W;
    stripCanvas.height = TEX_H;
    const stripTex = new THREE.CanvasTexture(stripCanvas);
    stripTex.colorSpace = THREE.SRGBColorSpace;
    stripTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const weave = document.createElement("canvas");
    weave.width = weave.height = 16;
    {
      const g = weave.getContext("2d")!;
      g.fillStyle = "#808080";
      g.fillRect(0, 0, 16, 16);
      for (let y = 0; y < 16; y += 4)
        for (let x = 0; x < 16; x += 4) {
          g.fillStyle = ((x + y) / 4) % 2 === 0 ? "#c8c8c8" : "#4a4a4a";
          g.fillRect(x, y, 4, 4);
        }
    }
    const bumpTex = new THREE.CanvasTexture(weave);
    bumpTex.wrapS = bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.anisotropy = 8;

    const ribbonMat = new THREE.MeshPhysicalMaterial({
      map: stripTex,
      roughness: 0.62,
      metalness: 0,
      side: THREE.FrontSide,
      bumpMap: bumpTex,
      bumpScale: 0.55,
      sheen: 0.15,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color(0xffffff),
    });

    /* ribbon geometry: one half is built, the other is its mirror */
    const SC = 0.72;
    const ctrl = [[-0.01, -0.3], [-0.03, -0.22], [-0.075, -0.1], [-0.105, 0.02], [-0.108, 0.12], [-0.085, 0.2], [-0.04, 0.24], [0, 0.25], [0.04, 0.24]].map(
      ([x, y]) => new THREE.Vector3(x * SC, y * SC, 0),
    );
    const curve = new THREE.CatmullRomCurve3(ctrl, false, "centripetal");
    const tEnd = 7 / 8;
    const FINE = 800;
    const M = 220;
    const fine: THREE.Vector3[] = [];
    for (let i = 0; i <= FINE; i++) fine.push(curve.getPoint((tEnd * i) / FINE));
    const cum = [0];
    for (let i = 1; i <= FINE; i++) cum.push(cum[i - 1] + fine[i].distanceTo(fine[i - 1]));
    const LEN = cum[FINE];
    const samples: THREE.Vector3[] = [];
    {
      let j = 0;
      for (let i = 0; i <= M; i++) {
        const d = (LEN * i) / M;
        while (j < FINE - 1 && cum[j + 1] < d) j++;
        const f = (d - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
        samples.push(fine[j].clone().lerp(fine[j + 1], f));
      }
    }
    let RIB_W = (LEN * H) / HW;
    const RIB_W0 = RIB_W;
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const buildStrand = (side: -1 | 1, flipV = false) => {
      const pos: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= M; i++) {
        const p = samples[i];
        const a = samples[Math.max(0, i - 1)];
        const b = samples[Math.min(M, i + 1)];
        const tx = b.x - a.x;
        const ty = b.y - a.y;
        const tl = Math.hypot(tx, ty) || 1;
        const wx = -ty / tl;
        const wy = tx / tl;
        const s = i / M;
        const z = (side < 0 ? 1 : -1) * 0.0013 * (1 - smooth(0.45, 1, s)) + Math.sin(s * 9) * 0.0025 * smooth(0, 0.25, s) * (side < 0 ? 1 : 0.8);
        for (const e of [1, -1]) {
          const x = p.x + (wx * e * RIB_W) / 2;
          const y = p.y + (wy * e * RIB_W) / 2;
          pos.push(side < 0 ? x : -x, y, z);
          const v = side < 0 ? (e > 0 ? 1 : 0) : e > 0 ? 0 : 1;
          uv.push(s, flipV ? 1 - v : v);
        }
      }
      for (let i = 0; i < M; i++) {
        const a = i * 2;
        if (side < 0) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    bumpTex.repeat.set(LEN / 0.0007, RIB_W / 0.0007);
    const leftStrand = new THREE.Mesh(buildStrand(-1), ribbonMat);
    const rightStrand = new THREE.Mesh(buildStrand(1), ribbonMat);
    // back face: same print, un-mirrored so the text reads correctly from behind
    const ribbonBackMat = ribbonMat.clone();
    ribbonBackMat.side = THREE.BackSide;
    const leftBack = new THREE.Mesh(buildStrand(-1, true), ribbonBackMat);
    const rightBack = new THREE.Mesh(buildStrand(1, true), ribbonBackMat);
    [leftStrand, rightStrand, leftBack, rightBack].forEach((m) => {
      rig.add(m);
    });

    /* size from Excel / inputs: ribbon width relative to one strand's length (= half the loop) */
    const strandParts: [THREE.Mesh, -1 | 1, boolean][] = [
      [leftStrand, -1, false], [rightStrand, 1, false], [leftBack, -1, true], [rightBack, 1, true],
    ];
    let crimpRef: THREE.Mesh | null = null;
    const applySize = (widthMm: number, lengthMm: number) => {
      const w = clampNum(widthMm, WIDTH_RANGE);
      const l = clampNum(lengthMm, LENGTH_RANGE);
      RIB_W = (LEN * w) / (l / 2);
      bumpTex.repeat.set(LEN / 0.0007, RIB_W / 0.0007);
      strandParts.forEach(([mesh, side, flip]) => {
        mesh.geometry.dispose();
        mesh.geometry = buildStrand(side, flip);
      });
      crimpRef?.scale.set(Math.max(0.6, RIB_W / RIB_W0), 1, 1);
    };

    /* metal hardware */
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0.95, roughness: 0.22, envMapIntensity: 1.6 });
    const by = samples[0].y;
    const crimp = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.03, 0.0085, 4, 0.004), metalMat);
    crimp.position.set(0, by - 0.009, 0);
    crimpRef = crimp;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0068, 0.0016, 14, 40), metalMat);
    ring.position.set(0, by - 0.0305, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.014, 20), metalMat);
    barrel.position.set(0, by - 0.0465, 0);
    const ovalPts: THREE.Vector3[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      ovalPts.push(new THREE.Vector3(Math.cos(a) * 0.0088, Math.sin(a) * 0.0235, 0));
    }
    const oval = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ovalPts, true), 90, 0.0019, 10, true), metalMat);
    oval.position.set(0, by - 0.0745, 0);
    [crimp, ring, barrel, oval].forEach((m) => rig.add(m));

    /* ID card */
    const cardCanvas = document.createElement("canvas");
    cardCanvas.width = 540;
    cardCanvas.height = 860;
    const cardTex = new THREE.CanvasTexture(cardCanvas);
    cardTex.colorSpace = THREE.SRGBColorSpace;
    cardTex.anisotropy = 8;
    const cardMesh = new THREE.Mesh(
      new RoundedBoxGeometry(0.054, 0.086, 0.0018, 3, 0.003),
      new THREE.MeshStandardMaterial({ map: cardTex, roughness: 0.4, metalness: 0 }),
    );
    cardMesh.position.set(0, by - 0.0745 - 0.0235 - 0.0285, -0.0035);
    cardMesh.visible = false;
    rig.add(cardMesh);

    const drawCardTex = () => {
      const g = cardCanvas.getContext("2d")!;
      const W = cardCanvas.width;
      const Hh = cardCanvas.height;
      const t = TEMPLATES[st.tpl];
      g.clearRect(0, 0, W, Hh);
      g.fillStyle = "#fff";
      g.fillRect(0, 0, W, Hh);
      const grd = g.createLinearGradient(0, 0, W, 0);
      grd.addColorStop(0, t.cur[0]);
      grd.addColorStop(1, t.cur[Math.min(1, t.cur.length - 1)]);
      g.fillStyle = grd;
      g.fillRect(0, 0, W, 300);
      g.fillStyle = "#d7d9e0";
      rrect(g, W / 2 - 50, 22, 100, 18, 9);
      g.fill();
      g.save();
      g.translate(W / 2, 150);
      g.scale(3.1, 3.1);
      drawLogo(g, 0, 0, 38, t.cur[0]);
      g.restore();
      const f = FONT_BY_KEY[st.font];
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.textBaseline = "middle";
      let fs = 36;
      g.font = `${f.weight} ${fs}px ${f.stack}`;
      const nm = fmt(st.name.trim() || " ");
      const mw = g.measureText(nm).width;
      if (mw > 460) fs *= 460 / mw;
      g.font = `${f.weight} ${fs}px ${f.stack}`;
      g.fillText(nm, W / 2, 262);
      g.fillStyle = "#e8eaf1";
      g.beginPath();
      g.arc(W / 2, 470, 120, 0, 7);
      g.fill();
      g.fillStyle = "#b9bdcc";
      g.beginPath();
      g.arc(W / 2, 440, 42, 0, 7);
      g.fill();
      g.beginPath();
      g.ellipse(W / 2, 545, 76, 52, 0, Math.PI, 0);
      g.fill();
      g.fillStyle = "#1b1d27";
      g.font = "800 40px Arial";
      g.fillText("FULL NAME", W / 2, 650);
      g.fillStyle = "#6b6f80";
      g.font = "600 26px Arial";
      g.fillText("Designation / Class", W / 2, 698);
      g.fillText("ID No: 000000", W / 2, 738);
      g.fillStyle = grd;
      g.fillRect(0, Hh - 40, W, 40);
      cardTex.needsUpdate = true;
    };

    const resize = () => {
      const w = stage.clientWidth || 1;
      const h = stage.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const need = st.card ? 0.62 : 0.5;
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const dH = need / (2 * Math.tan(vFov / 2));
      const dW = 0.34 / (2 * Math.tan(vFov / 2) * camera.aspect);
      const d = Math.max(dH, dW, 1.0) * 1.12;
      home.pos.set(0, home.target.y + 0.03, d);
      camera.updateProjectionMatrix();
    };
    const resetView = () => {
      camera.position.copy(home.pos);
      controls.target.copy(home.target);
      controls.update();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(stage);

    const redraw = () => {
      renderHalf(stripCanvas, TEMPLATES[st.tpl]);
      stripTex.needsUpdate = true;
      if (st.card) drawCardTex();
      thumbRefs.current.forEach((cv, i) => {
        if (!cv) return;
        const g = cv.getContext("2d")!;
        const S = cv.width / 640;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, cv.width, cv.height);
        g.scale(S, S);
        g.save();
        g.beginPath();
        g.rect(0, 0, 640, H);
        g.clip();
        TEMPLATES[i].draw(g, TEMPLATES[i].cur);
        g.restore();
      });
      const lp = logoPrevRef.current;
      if (lp) {
        const g = lp.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, lp.width, lp.height);
        g.scale(2, 2);
        drawLogo(g, 26, 26, 44);
      }
    };

    apiRef.current = {
      redraw,
      resetView,
      shot: () => {
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL("image/png");
      },
      setMetal: (m) => {
        const [c, r] = METALS[m];
        metalMat.color.setHex(c);
        metalMat.roughness = r;
      },
      setCard: (v) => {
        cardMesh.visible = v;
        if (v) drawCardTex();
        resize();
        resetView();
      },
      setBg: (c) => {
        (scene.background as THREE.Color).set(c);
      },
      setSpin: (on) => {
        controls.autoRotate = on;
      },
      setSize: applySize,
    };

    resize();
    resetView();
    redraw();

    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      const t = clock.getElapsedTime();
      if (st.sway) {
        rig.rotation.y = Math.sin(t * 0.6) * 0.16;
        rig.rotation.z = Math.sin(t * 0.9) * 0.018;
      } else {
        rig.rotation.set(0, 0, 0);
      }
      controls.update();
      renderer.render(scene, camera);
    });

    const onFonts = () => redraw();
    document.fonts?.ready.then(onFonts).catch(() => undefined);

    return () => {
      apiRef.current = null;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      controls.dispose();
      [leftStrand, rightStrand, leftBack, rightBack, crimp, ring, barrel, oval, cardMesh].forEach((m) => {
        m.geometry.dispose();
      });
      [ribbonMat, ribbonBackMat, metalMat, cardMesh.material as THREE.Material].forEach((m) => m.dispose());
      [stripTex, bumpTex, cardTex, envTex].forEach((t) => t.dispose());
      pmrem.dispose();
      renderer.dispose();
    };
  }, []);

  /* ------------------------------------------------------------------ */
  /* React state -> engine state -> redraw                              */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    let cancelled = false;
    Object.assign(st, {
      tpl, name, sub, font, upper, showSub, logoShape, keyWhite,
      textScale: textScale / 100,
      logoScale: logoScale / 100,
    });
    const f = FONT_BY_KEY[font];
    const apply = () => { if (!cancelled) apiRef.current?.redraw(); };
    apply();
    document.fonts?.load(`${f.weight} 40px "${f.key}"`).then(apply).catch(() => undefined);
    return () => { cancelled = true; };
  }, [tpl, name, sub, font, upper, showSub, textScale, logoScale, logoShape, keyWhite, logoVersion, colorTick]);

  useEffect(() => {
    st.bg = bg;
    apiRef.current?.setBg(bg);
  }, [bg]);
  useEffect(() => {
    st.metal = metal;
    apiRef.current?.setMetal(metal);
  }, [metal]);
  useEffect(() => {
    st.card = card;
    apiRef.current?.setCard(card);
  }, [card]);
  useEffect(() => {
    st.sway = sway;
  }, [sway]);
  useEffect(() => {
    apiRef.current?.setSpin(spin);
  }, [spin]);
  useEffect(() => {
    if (Number.isFinite(widthMm) && Number.isFinite(lengthMm)) apiRef.current?.setSize(widthMm, lengthMm);
  }, [widthMm, lengthMm]);

  /* ------------------------------------------------------------------ */
  /* logo handling                                                      */
  /* ------------------------------------------------------------------ */
  useTemplate((file) => {
    if (!file) { st.art = null; setArtOn(false); apiRef.current?.redraw(); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { st.art = img; setArtOn(true); URL.revokeObjectURL(url); apiRef.current?.redraw(); };
    img.src = url;
  });
  // built-in design chunne par admin ka uploaded template hat jata hai
  const pickBuiltIn = (index: number) => {
    st.art = null;
    setArtOn(false);
    setTpl(index);
    apiRef.current?.redraw();
  };
  const applyLogo = (keyOut: boolean) => {
    st.logoImg = keyedLogo(logoOrigRef.current, keyOut);
  };

  const onLogo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const iw = img.naturalWidth || 256;
      const ih = img.naturalHeight || 256;
      const sc = Math.min(1, 1024 / Math.max(iw, ih));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(iw * sc));
      c.height = Math.max(1, Math.round(ih * sc));
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      logoOrigRef.current = c;
      applyLogo(st.keyWhite);
      URL.revokeObjectURL(url);
      setError("");
      setLogoVersion((v) => v + 1);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError("Ye file image ki tarah nahi khul payi. PNG, JPG ya SVG use karein.");
    };
    img.src = url;
  };

  const clearLogo = () => {
    logoOrigRef.current = null;
    st.logoImg = null;
    setLogoVersion((v) => v + 1);
  };

  const toggleKey = (value: boolean) => {
    st.keyWhite = value;
    applyLogo(value);
    setKeyWhite(value);
    setLogoVersion((v) => v + 1);
  };

  /* ------------------------------------------------------------------ */
  /* ZIP / Excel import + batch                                         */
  /* ------------------------------------------------------------------ */
  const selectItem = (item: LanyardItem) => {
    setSelectedId(item.id);
    setName(item.name);
    setSub(item.sub);
    setTpl(item.tpl);
    setFont(item.font);
    setWidthMm(item.widthMm);
    setLengthMm(item.lengthMm);
    TEMPLATES[item.tpl].cur = item.colors ? item.colors.slice() : TEMPLATES[item.tpl].colors.map((c) => c[1]);
    logoOrigRef.current = item.logo;
    applyLogo(st.keyWhite);
    setColorTick((n) => n + 1);
    setLogoVersion((v) => v + 1);
  };

  // keep the selected imported lanyard in sync with manual edits
  useEffect(() => {
    if (!selectedId) return;
    setItems((list) => list.map((it) => (it.id === selectedId
      ? { ...it, name, sub, tpl, font, widthMm, lengthMm, colors: TEMPLATES[tpl].cur.slice(), logo: logoOrigRef.current }
      : it)));
  }, [selectedId, name, sub, tpl, font, widthMm, lengthMm, colorTick, logoVersion]);

  const importZip = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const { items: parsed, skipped } = await parseLanyardZip(file);
      if (!parsed.length) throw new Error("Excel mein koi row nahi mili. Pehli row mein 'Company Name' column hona chahiye.");
      setItems(parsed);
      selectItem(parsed[0]);
      setError(skipped.length ? skipped.slice(0, 4).join(" · ") : "");
      setNotice(`${parsed.length} lanyards import ho gaye.`);
      setTab("batch");
      setPanelOpen(true);
    } catch (reason) {
      console.error("Could not read the lanyard ZIP.", reason);
      setNotice("");
      setError(reason instanceof Error ? reason.message : "ZIP file read nahi ho payi.");
      setTab("edit");
      setPanelOpen(true);
    } finally {
      setBusy(false);
    }
  };

  const downloadTemplate = () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["Company Name", "Tagline", "Design", "Logo", "Font", "Width (mm)", "Length (mm)", "Color 1", "Color 2", "Color 3"],
      ["ABC School", "Excellence in Education", 3, "abc_school.png", "Montserrat", 20, 900, "", "", ""],
      ["XYZ Company", "Quality You Can Trust", 1, "xyz_company.png", "Poppins", 15, 850, "#0a0d2c", "#2a3fa6", "#00a651"],
    ]);
    const guide = XLSX.utils.aoa_to_sheet([
      ["Design no.", "Design name"],
      ...TEMPLATES.map((t, i) => [i + 1, t.name]),
      [],
      ["Notes"],
      ["Logo column mein file ka naam likhein (ZIP ke andar logos/ folder mein rakhein)."],
      ["Color 1, Color 2... optional hain, hex code likhein jaise #16286f. Khali chhodne par design ke default colors lagenge."],
      ["Width (mm) aur Length (mm) optional hain. Width 5-60 mm, Length (poora loop) 300-1500 mm. \"2 cm\" ya \"30 in\" bhi likh sakte hain. Khali = 20 x 900 mm."],
      ["Font optional hai: " + FONTS.map((f) => f.key).join(", ")],
    ]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Lanyards");
    XLSX.utils.book_append_sheet(book, guide, "Guide");
    XLSX.writeFile(book, "lanyards_template.xlsx");
  };

  const runBatch = async (kind: "3d" | "strip") => {
    if (!items.length) { setError("Pehle ZIP import karein."); return; }
    setBusy(true);
    const savedCur = snapshotColors();
    try {
      for (const [index, item] of items.entries()) {
        applyDesign({ ...item, logo: keyedLogo(item.logo, st.keyWhite) });
        apiRef.current?.setSize(item.widthMm, item.lengthMm);
        const f = FONT_BY_KEY[item.font];
        try { await document.fonts?.load(`${f.weight} 40px "${f.key}"`); } catch { /* ignore */ }
        const base = `${index + 1}_${safeName(item.name)}_${item.widthMm}x${item.lengthMm}mm`;
        if (kind === "3d") {
          apiRef.current?.redraw();
          const url = apiRef.current?.shot();
          if (url) download(url, `${base}_lanyard_3d.png`);
        } else {
          download(buildStripUrl(item.tpl), `${base}_lanyard_print_strip.png`);
        }
        await sleep(350);
      }
      setError("");
      setNotice(`${items.length} lanyards download ho gaye.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Batch download fail ho gaya.");
    } finally {
      restoreColors(savedCur);
      apiRef.current?.setSize(widthMm, lengthMm);
      applyLogo(st.keyWhite);
      setLogoVersion((v) => v + 1);
      setColorTick((n) => n + 1);
      setBusy(false);
    }
  };

  /* ------------------------------------------------------------------ */
  /* exports                                                            */
  /* ------------------------------------------------------------------ */
  const fileBase = () => (name.trim() || "lanyard").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_").slice(0, 40) || "lanyard";
  const downloadShot = () => {
    const url = apiRef.current?.shot();
    if (url) download(url, `${fileBase()}_lanyard_3d.png`);
  };
  const buildStripUrl = (templateIndex: number) => {
    const S = 4;
    const w = HW * S;
    const h = H * S;
    const half = document.createElement("canvas");
    half.width = w;
    half.height = h;
    renderHalf(half, TEMPLATES[templateIndex]);
    const out = document.createElement("canvas");
    out.width = w * 2;
    out.height = h;
    const g = out.getContext("2d")!;
    g.drawImage(half, 0, 0);
    g.save();
    g.translate(w * 2, h);
    g.rotate(Math.PI);
    g.drawImage(half, 0, 0);
    g.restore();
    return out.toDataURL("image/png");
  };
  const downloadStrip = () => download(buildStripUrl(tpl), `${fileBase()}_lanyard_print_strip.png`);

  const current = TEMPLATES[tpl];
  const activeTab: PanelTab = tab === "batch" && items.length === 0 ? "edit" : tab;
  // mobile par sirf active tab ka section dikhe, desktop (md+) par sab
  const show = (t: PanelTab) => (activeTab === t ? "block" : "hidden md:block");
  const tabs: { id: PanelTab; label: string; Icon: typeof LayoutGrid }[] = [
    { id: "designs", label: "Designs", Icon: LayoutGrid },
    { id: "edit", label: "Edit", Icon: TypeIcon },
    { id: "size", label: "Size", Icon: Ruler },
    { id: "colors", label: "Colors", Icon: Palette },
    { id: "scene", label: "Scene", Icon: Settings2 },
    ...(items.length > 0 ? [{ id: "batch" as const, label: `Imported (${items.length})`, Icon: ListChecks }] : []),
  ];
  const pickTab = (id: PanelTab) => { setTab(id); setPanelOpen(true); };
  // keyboard khulne par focused field dikhta rahe
  const keepFocusVisible = (e: React.FocusEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || (el as HTMLInputElement).type === "range") return;
    if (window.matchMedia("(min-width: 768px)").matches) return;
    window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 300);
  };
  const fieldClass = "w-full rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2.5 text-base text-[#f1f0fa] outline-none focus:border-[#8d4bff] md:py-2 md:text-sm";
  const headerButton = "flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-xs font-semibold text-[#ececf7] hover:bg-[#24263a] sm:text-sm";
  const labelClass = "mb-1 block text-xs font-medium text-[#9699af]";
  const rangeClass = "h-8 w-full accent-[#8d4bff] md:h-auto";
  const checkboxClass = "size-5 accent-[#8d4bff] md:size-4";
  const sectionTitle = "mb-3 text-[11px] font-bold uppercase tracking-[0.09em] text-[#9699af]";
  const checkClass = "flex min-h-10 cursor-pointer items-center gap-3 py-1 text-sm text-[#e6e6f3] md:min-h-0 md:gap-2";

  return (
    <section className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[#090a14] text-[#f5f4ff]" aria-label="3D lanyard editor">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[#26283b] bg-[#0e101c]/95 px-2.5 sm:px-5 md:h-[68px]">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button type="button" onClick={onBack} aria-label="Back to products" className="grid size-10 shrink-0 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
            <ArrowLeft aria-hidden="true" className="size-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold sm:text-base">3D Lanyard Editor</h1>
            <p className="hidden text-[10px] text-[#9699af] sm:block">Design chunein, company name &amp; logo daalein, 3D mein dekhein</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <label className={`${headerButton} max-sm:px-2.5`} aria-label="Import ZIP">
            <FileSpreadsheet aria-hidden="true" className="size-4 text-[#c9a8ff]" />
            <span className="hidden sm:inline">{busy ? "Please wait…" : "Import ZIP"}</span>
            <input type="file" accept=".zip" className="sr-only" disabled={busy} onChange={(event) => void importZip(event)} />
          </label>
          <button type="button" onClick={downloadTemplate} aria-label="Download Excel template" className={`${headerButton} max-sm:px-2.5`}>
            <FileSpreadsheet aria-hidden="true" className="size-4 text-[#c9a8ff]" />
            <span className="hidden md:inline">Template</span>
          </button>
          <button type="button" onClick={() => apiRef.current?.resetView()} className={`${headerButton} hidden md:flex`}>
            <RotateCcw aria-hidden="true" className="size-4 text-[#c9a8ff]" />
            <span className="hidden sm:inline">Reset view</span>
          </button>
          <button type="button" onClick={downloadStrip} aria-label="Download print strip" className={`${headerButton} max-sm:px-2.5`}>
            <Download aria-hidden="true" className="size-4 text-[#c9a8ff]" />
            <span className="hidden sm:inline">Print strip</span>
          </button>
          <button type="button" onClick={downloadShot} aria-label="Download 3D PNG" className="flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-[#5e19ff] to-[#a51eff] px-3 py-2 text-xs font-semibold text-white hover:brightness-110 sm:text-sm">
            <ImageDown aria-hidden="true" className="size-4" />
            <span className="max-[380px]:hidden">PNG</span>
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[300px_minmax(0,1fr)_372px]">
        <div ref={stageRef} className="relative min-h-[28dvh] flex-1 md:col-start-2 md:row-start-1 md:min-h-0" style={{ background: bg }}>
          <canvas ref={glRef} className="absolute inset-0 block size-full touch-none" />
          <div className="absolute right-2.5 top-2.5 flex gap-2 md:hidden">
            <button type="button" onClick={() => apiRef.current?.resetView()} aria-label="Reset view" className="grid size-10 place-items-center rounded-full bg-white/80 text-[#2b2f40] shadow backdrop-blur active:scale-95">
              <RotateCcw aria-hidden="true" className="size-4" />
            </button>
            <button type="button" onClick={() => setSpin((v) => !v)} aria-label="360 degree auto-rotate" aria-pressed={spin} className={`grid size-10 place-items-center rounded-full shadow backdrop-blur active:scale-95 ${spin ? "bg-[#661cff] text-white" : "bg-white/80 text-[#2b2f40]"}`}>
              <Rotate3d aria-hidden="true" className="size-4" />
            </button>
          </div>
          <p className="pointer-events-none absolute bottom-2.5 left-2.5 max-w-[calc(100%-1.25rem)] rounded-full bg-white/75 px-3 py-1.5 text-[11px] text-[#4a4f60] backdrop-blur md:bottom-3 md:left-3">
            <span className="md:hidden">Drag = rotate · Pinch = zoom · 2 fingers = move</span>
            <span className="hidden md:inline">Drag = 360° rotate · Scroll = zoom · Right-drag = move</span>
          </p>
        </div>

        {/* mobile: tab bar + bottom panel. md+: panel "contents" ban jata hai aur 3 columns wahi purane rehte hain */}
        <div className="flex shrink-0 flex-col border-t border-[#26283b] bg-[#0e101c] pb-[env(safe-area-inset-bottom)] md:contents">
          <div className="flex shrink-0 items-center md:hidden">
            <nav aria-label="Editor sections" role="tablist" className="flex min-w-0 flex-1 gap-1 overflow-x-auto px-2 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {tabs.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === id}
                  onClick={() => pickTab(id)}
                  className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition ${activeTab === id && panelOpen ? "bg-[#661cff] text-white" : "bg-[#171927] text-[#b8b9cc]"}`}
                >
                  <Icon aria-hidden="true" className="size-4" />
                  {label}
                </button>
              ))}
            </nav>
            <button type="button" onClick={() => setPanelOpen((v) => !v)} aria-label={panelOpen ? "Panel chhupao, 3D bada dekho" : "Panel kholo"} aria-expanded={panelOpen} className="mr-2 grid size-10 shrink-0 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7]">
              {panelOpen ? <ChevronDown aria-hidden="true" className="size-5" /> : <ChevronUp aria-hidden="true" className="size-5" />}
            </button>
          </div>


        <aside aria-label="Lanyard templates" className={`${panelOpen && activeTab === "designs" ? "block" : "hidden"} h-[42dvh] min-h-0 overflow-y-auto overscroll-contain border-t border-[#26283b] bg-[#0e101c] md:col-start-1 md:row-start-1 md:block md:h-auto md:border-r md:border-t-0`}>
          <div className="p-3">
            <h2 className="text-sm font-bold">Templates</h2>
            <p className="mt-0.5 text-[10px] text-[#9699af]">Design chunein, 3D me turant dikhega</p>
            <h3 className={`${sectionTitle} mt-4`}>Built-in designs ({TEMPLATES.length})</h3>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-1">
              {TEMPLATES.map((t, i) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => pickBuiltIn(i)}
                  aria-pressed={!artOn && i === tpl}
                  className={`rounded-xl border-2 p-1.5 text-left transition ${!artOn && i === tpl ? "border-[#8d4bff] bg-[#1d1f33] shadow-[0_0_16px_#702aff33]" : "border-transparent bg-[#171927] hover:border-[#34364a]"}`}
                >
                  <canvas
                    ref={(el) => { thumbRefs.current[i] = el; }}
                    width={600}
                    height={Math.round((H * 600) / 640)}
                    className="block h-auto w-full rounded"
                  />
                  <span className="mt-1.5 block px-0.5 text-xs font-semibold text-[#ececf7]">
                    <i className="mr-1 font-medium not-italic text-[#9699af]">{i + 1}</i>
                    {t.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="border-t border-[#26283b] pt-3">
            <h3 className="px-3 text-[11px] font-bold uppercase tracking-[0.09em] text-[#9699af]">Uploaded designs ({templatesFor(catalog.designs, "lanyard").length})</h3>
            <TemplatePanel flow hideClear designs={catalog.designs} product="lanyard" loadError={catalog.error} />
          </div>
        </aside>

        <aside onFocus={keepFocusVisible} className={`${panelOpen && activeTab !== "designs" ? "block" : "hidden"} h-[42dvh] overflow-y-auto overscroll-contain border-t border-[#26283b] bg-[#0e101c] md:col-start-3 md:row-start-1 md:block md:h-auto md:border-l md:border-t-0`}>
          {error && <p className="m-4 rounded-xl border border-[#7a2a3a] bg-[#2a1219] p-3 text-xs text-[#ffb4c0]" role="alert">{error}</p>}

          {notice && <p className="m-4 rounded-xl border border-[#2a6a4a] bg-[#10231a] p-3 text-xs text-[#a9f0c8]" role="status">{notice}</p>}

          {items.length > 0 && (
            <div className={`${show("batch")} border-b border-[#26283b] p-4`}>
              <h2 className={sectionTitle}>Imported lanyards ({items.length})</h2>
              <div className="grid max-h-60 gap-1.5 overflow-y-auto pr-1">
                {items.map((item, i) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectItem(item)}
                    className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition ${item.id === selectedId ? "border-[#8d4bff] bg-[#1d1f33]" : "border-[#292c40] bg-[#171927] hover:bg-[#1d2033]"}`}
                  >
                    <span className="w-5 shrink-0 text-xs text-[#9699af]">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-[#ececf7]">{item.name}</span>
                    <span className="shrink-0 text-[11px] text-[#9699af]">D{item.tpl + 1} · {item.widthMm}×{item.lengthMm}mm</span>
                  </button>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button type="button" disabled={busy} onClick={() => void runBatch("3d")} className={`${headerButton} justify-center disabled:opacity-50`}>All 3D PNGs</button>
                <button type="button" disabled={busy} onClick={() => void runBatch("strip")} className={`${headerButton} justify-center disabled:opacity-50`}>All print strips</button>
              </div>
              <button type="button" onClick={() => { setItems([]); setSelectedId(null); setNotice(""); }} className="mt-2 w-full text-center text-xs text-[#9699af] hover:text-white">Clear list</button>
            </div>
          )}

          <div className={`${show("edit")} border-b border-[#26283b] p-4`}>
            <h2 className={sectionTitle}>1 · Company details</h2>
            <label className="mb-3 block">
              <span className={labelClass}>Company / school name</span>
              <input className={fieldClass} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="mb-3 block">
              <span className={labelClass}>Tagline / sub-title (optional)</span>
              <input className={fieldClass} maxLength={60} value={sub} onChange={(e) => setSub(e.target.value)} />
            </label>
            <span className={labelClass}>Logo (PNG / JPG / SVG)</span>
            <div className="mb-2 flex items-center gap-3">
              <canvas ref={logoPrevRef} width={104} height={104} className="size-[52px] shrink-0 rounded-lg border border-dashed border-[#44475e] bg-[#171927]" />
              <label className={`${headerButton} flex-1 justify-center`}>
                <Upload aria-hidden="true" className="size-4 text-[#c9a8ff]" />
                Upload logo
                <input type="file" accept="image/*" className="sr-only" onChange={onLogo} />
              </label>
              <button type="button" onClick={clearLogo} className={headerButton}>Remove</button>
            </div>
            <label className={checkClass}><input type="checkbox" className={checkboxClass} checked={keyWhite} onChange={(e) => toggleKey(e.target.checked)} /> Logo ka white background hatao</label>
            <label className="mt-2 block">
              <span className={labelClass}>Logo shape</span>
              <select className={fieldClass} value={logoShape} onChange={(e) => setLogoShape(e.target.value as typeof logoShape)}>
                <option value="original">Original</option>
                <option value="rounded">Rounded corners</option>
                <option value="circle">Circle</option>
              </select>
            </label>
            <label className="mt-3 block">
              <span className={labelClass}>Logo size · {logoScale}%</span>
              <input type="range" min={50} max={140} value={logoScale} onChange={(e) => setLogoScale(Number(e.target.value))} className={rangeClass} />
            </label>
            <label className="mt-2 block">
              <span className={labelClass}>Text size · {textScale}%</span>
              <input type="range" min={50} max={130} value={textScale} onChange={(e) => setTextScale(Number(e.target.value))} className={rangeClass} />
            </label>
            <label className="mt-2 block">
              <span className={labelClass}>Font</span>
              <select className={fieldClass} value={font} onChange={(e) => setFont(e.target.value)}>
                {FONTS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </select>
            </label>
            <label className={`${checkClass} mt-2`}><input type="checkbox" className={checkboxClass} checked={upper} onChange={(e) => setUpper(e.target.checked)} /> CAPITAL letters</label>
            <label className={checkClass}><input type="checkbox" className={checkboxClass} checked={showSub} onChange={(e) => setShowSub(e.target.checked)} /> Tagline dikhao</label>
          </div>

          <div className={`${show("size")} border-b border-[#26283b] p-4`}>
            <h2 className={sectionTitle}>2 · Lanyard size</h2>
            <label className="block">
              <span className={labelClass}>Width · {widthMm} mm</span>
              <input type="range" min={WIDTH_RANGE[0]} max={WIDTH_RANGE[1]} step={1} value={clampNum(widthMm, WIDTH_RANGE)} onChange={(e) => setWidthMm(Number(e.target.value))} className={rangeClass} />
            </label>
            <label className="mt-2 block">
              <span className={labelClass}>Length · {lengthMm} mm</span>
              <input type="range" min={LENGTH_RANGE[0]} max={LENGTH_RANGE[1]} step={10} value={clampNum(lengthMm, LENGTH_RANGE)} onChange={(e) => setLengthMm(Number(e.target.value))} className={rangeClass} />
            </label>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label className="block">
                <span className={labelClass}>Width (mm)</span>
                <input type="number" inputMode="numeric" className={fieldClass} value={Number.isFinite(widthMm) ? widthMm : ""}
                  onChange={(e) => setWidthMm(e.target.value === "" ? NaN : Number(e.target.value))}
                  onBlur={() => setWidthMm((v) => clampNum(Number.isFinite(v) ? v : DEFAULT_WIDTH_MM, WIDTH_RANGE))} />
              </label>
              <label className="block">
                <span className={labelClass}>Length (mm)</span>
                <input type="number" inputMode="numeric" className={fieldClass} value={Number.isFinite(lengthMm) ? lengthMm : ""}
                  onChange={(e) => setLengthMm(e.target.value === "" ? NaN : Number(e.target.value))}
                  onBlur={() => setLengthMm((v) => clampNum(Number.isFinite(v) ? v : DEFAULT_LENGTH_MM, LENGTH_RANGE))} />
              </label>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[[10, 900], [15, 900], [20, 900], [25, 900]].map(([w, l]) => (
                <button key={w} type="button" onClick={() => { setWidthMm(w); setLengthMm(l); }} className="min-h-9 rounded-lg border border-[#34364a] bg-[#171927] px-3 py-1 text-xs text-[#ececf7] hover:bg-[#24263a] md:min-h-0 md:px-2 md:text-[11px]">{w}×{l}</button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-[#9699af]">Excel mein \"Width (mm)\" aur \"Length (mm)\" columns se bhi aata hai. Length = poora loop.</p>
          </div>

          <div className={`${show("colors")} border-b border-[#26283b] p-4`}>
            <h2 className={sectionTitle}>3 · Colors</h2>
            <div className="grid grid-cols-2 gap-2" key={`${tpl}-${colorTick > -1 ? "c" : ""}`}>
              {current.colors.map(([label], i) => (
                <label key={`${tpl}-${label}-${i}`} className="flex min-h-11 items-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-2 py-1.5 text-xs text-[#ececf7] md:min-h-0">
                  <input
                    type="color"
                    value={current.cur[i]}
                    onChange={(e) => { current.cur[i] = e.target.value; setColorTick((n) => n + 1); }}
                    className="size-9 shrink-0 cursor-pointer border-0 bg-transparent p-0 md:size-7"
                  />
                  {label}
                </label>
              ))}
            </div>
            <button
              type="button"
              onClick={() => { current.cur = current.colors.map((c) => c[1]); setColorTick((n) => n + 1); }}
              className={`${headerButton} mt-3 w-full justify-center`}
            >
              Reset colors of this design
            </button>
          </div>

          <div className={`${show("scene")} border-b border-[#26283b] p-4`}>
            <h2 className={sectionTitle}>4 · Scene</h2>
            <span className={labelClass}>Background</span>
            <div className="mb-3 flex flex-wrap items-center gap-2.5">
              {BGS.map((c) => (
                <button key={c} type="button" aria-label={`Background ${c}`} onClick={() => setBg(c)} style={{ background: c }} className={`size-9 rounded-full border-2 md:size-7 ${bg === c ? "border-[#8d4bff]" : "border-[#44475e]"}`} />
              ))}
              <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} aria-label="Custom background" className="size-9 cursor-pointer md:size-7 rounded-full border-0 bg-transparent p-0" />
            </div>
            <label className="block">
              <span className={labelClass}>Metal finish (clip)</span>
              <select className={fieldClass} value={metal} onChange={(e) => setMetal(e.target.value as typeof metal)}>
                <option value="silver">Silver</option>
                <option value="gold">Gold</option>
                <option value="black">Black</option>
              </select>
            </label>
            <label className={`${checkClass} mt-2`}><input type="checkbox" className={checkboxClass} checked={card} onChange={(e) => setCard(e.target.checked)} /> ID card dikhao</label>
            <label className={`${checkClass} mt-2`}><input type="checkbox" className={checkboxClass} checked={spin} onChange={(e) => setSpin(e.target.checked)} /> 360° auto-rotate</label>
            <label className={checkClass}><input type="checkbox" className={checkboxClass} checked={sway} onChange={(e) => setSway(e.target.checked)} /> Halka sa hilne ka animation</label>
          </div>

          <p className="hidden p-4 text-xs leading-relaxed text-[#9699af] md:block">
            &quot;Print strip&quot; poori lanyard ek flat strip ki tarah download karta hai (left half seedha, right half 180° ghooma hua), jo printer ko bheja ja sakta hai.
          </p>
        </aside>
        </div>
      </div>
    </section>
  );
}