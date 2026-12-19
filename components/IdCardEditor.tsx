"use client";

import { useTemplate } from "@/lib/templateBus";
import { TemplatePanel, templatesFor, useCatalog } from "./TemplatePicker";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import * as THREE from "three";
import { ArrowLeft, ClipboardList, Copy, Download, FileSpreadsheet, ImagePlus, LayoutTemplate, Loader2, Lock, MessageCircle, RotateCcw, Save, Search, Send, Trash2, Upload, Users, ZoomIn, ZoomOut } from "lucide-react";
import { DEFAULT_LAYOUT, LAYOUT_LIMITS, STATUS_LABEL, type LogoLayout, type OrderStatus, type PublicOrder, type StoredStudent } from "@/lib/idcardTypes";
import { backgroundForUpload, createOrder, logoForUpload, photoForUpload, schoolApi } from "@/lib/idcardClient";
import * as XLSX from "xlsx"; // npm install xlsx
import JSZip from "jszip"; // npm install jszip
import { jsPDF } from "jspdf"; // npm install jspdf

type CardDetails = {
  school: string;
  place: string;
  session: string;
  name: string;
  className: string;
  father: string;
  mother: string;
  dob: string;
  mobile: string;
  address: string;
};

type CardImages = {
  photo: string | null;
  logo: string | null;
  signature: string | null;
  background?: string | null; // admin template
};

const initialDetails: CardDetails = {
  school: "YOUR SCHOOL",
  place: "CITY, STATE",
  session: "2025-26",
  name: "STUDENT NAME",
  className: "CLASS",
  father: "Father name",
  mother: "Mother name",
  dob: "DD/MM/YYYY",
  mobile: "Phone number",
  address: "Address",
};

const blankImages: CardImages = { photo: null, logo: null, signature: null };
const CARD_WIDTH = 1000;
// PVC (CR80) card, portrait: 54 x 85.6 mm. Height must keep this ratio.
const CARD_MM_WIDTH = 54;
const CARD_MM_HEIGHT = 85.6;
const CARD_HEIGHT = Math.round((CARD_WIDTH * CARD_MM_HEIGHT) / CARD_MM_WIDTH); // 1585

type SharedKey = "school" | "place" | "session";
type StudentKey = Exclude<keyof CardDetails, SharedKey>;
type Student = Record<StudentKey, string> & { id: string; photoKey: string; photo: string | null; sigKey: string; saved?: boolean };
type Shared = Record<SharedKey, string>;

const sharedKeys: SharedKey[] = ["school", "place", "session"];

// School ke form mein fields khaali shuru hoti hain (placeholder dikhta hai), taaki "Father name" jaisa text save/print na ho
const blankSchoolStudent = (): Student => ({
  id: "", name: "", className: "", father: "", mother: "", dob: "", mobile: "", address: "", photoKey: "", photo: null, sigKey: "",
});

const blankStudent = (): Student => ({
  id: "",
  name: initialDetails.name,
  className: initialDetails.className,
  father: initialDetails.father,
  mother: initialDetails.mother,
  dob: initialDetails.dob,
  mobile: initialDetails.mobile,
  address: initialDetails.address,
  photoKey: "",
  photo: null,
  sigKey: "",
});

// Excel column names (any of these headings work, case/space/symbols ignored)
const columnAliases: Record<string, string[]> = {
  name: ["name", "studentname", "studentsname", "fullname", "student"],
  className: ["class", "classsection", "std", "standard", "grade", "classname"],
  father: ["father", "fathername", "fathersname"],
  mother: ["mother", "mothername", "mothersname"],
  dob: ["dob", "dateofbirth", "birthdate", "birthday"],
  mobile: ["mobile", "mobileno", "mobilenumber", "phone", "phoneno", "contact", "contactno"],
  address: ["address", "addr"],
  photo: ["photo", "image", "photoname", "photofile", "picture", "photourl"],
  signature: ["signature", "sign", "signaturefile", "signaturename"],
  school: ["school", "schoolname"],
  place: ["place", "city", "location", "citystate"],
  session: ["session", "year", "academicyear"],
};

const normKey = (value: unknown) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

function parseRows(rows: Record<string, unknown>[]) {
  const students: Student[] = [];
  const shared: Partial<Shared> = {};
  const batch = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  rows.forEach((row, index) => {
    const values: Record<string, string> = {};
    Object.entries(row).forEach(([heading, value]) => { values[normKey(heading)] = String(value ?? "").trim(); });
    const pick = (field: string) => {
      for (const alias of columnAliases[field]) if (values[alias]) return values[alias];
      return "";
    };
    const name = pick("name");
    if (!name) return;
    sharedKeys.forEach((key) => {
      const value = pick(key);
      if (value && !shared[key]) shared[key] = value;
    });
    students.push({
      id: `${batch}-${index}`,
      name,
      className: pick("className"),
      father: pick("father"),
      mother: pick("mother"),
      dob: pick("dob"),
      mobile: pick("mobile"),
      address: pick("address"),
      photoKey: pick("photo"),
      photo: null,
      sigKey: pick("signature"),
    });
  });
  return { students, shared };
}

function resolvePhoto(student: Student, files: Record<string, string>) {
  if (student.photo) return student.photo;
  const key = student.photoKey.trim();
  if (!key) return null;
  if (/^(https?:|data:)/i.test(key)) return key;
  const lower = key.toLowerCase();
  return files[lower] ?? files[lower.replace(/\.[^.]+$/, "")] ?? null;
}

function resolveSignature(student: Student, files: Record<string, string>) {
  const key = student.sigKey.trim();
  if (!key) return null;
  if (/^(https?:|data:)/i.test(key)) return key;
  const lower = key.toLowerCase();
  return files[lower] ?? files[lower.replace(/\.[^.]+$/, "")] ?? null;
}

const TEMPLATE_KEY = "idcard-saved-template-v1";
const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const toLocalStudent = (s: StoredStudent): Student => ({
  id: s.id, name: s.name, className: s.className, father: s.father, mother: s.mother, dob: s.dob, mobile: s.mobile,
  address: s.address, photoKey: "", photo: s.photoUrl, sigKey: "", saved: true,
});
const messageOf = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);

const toDetails = (shared: Shared, student: Student): CardDetails => ({
  ...shared,
  name: student.name,
  className: student.className,
  father: student.father,
  mother: student.mother,
  dob: student.dob,
  mobile: student.mobile,
  address: student.address,
});

export function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (/^https?:/i.test(source)) image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load image."));
    image.src = source;
  });
}

function saveCanvas(canvas: HTMLCanvasElement, baseName: string) {
  const link = document.createElement("a");
  link.download = `${baseName.trim().replace(/\s+/g, "_") || "student"}_ID_Card.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function drawCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const imageRatio = image.width / image.height;
  const boxRatio = width / height;
  let sourceX = 0;
  let sourceY = 0;
  let sourceWidth = image.width;
  let sourceHeight = image.height;

  if (imageRatio > boxRatio) {
    sourceWidth = image.height * boxRatio;
    sourceX = (image.width - sourceWidth) / 2;
  } else {
    sourceHeight = image.width / boxRatio;
    sourceY = (image.height - sourceHeight) / 2;
  }
  ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, initialSize: number) {
  let size = initialSize;
  while (size > 18) {
    ctx.font = `600 ${size}px Arial, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

export function drawCard(ctx: CanvasRenderingContext2D, details: CardDetails, loadedImages: Partial<Record<keyof CardImages, HTMLImageElement>>, forPrint = false, layout: LogoLayout = DEFAULT_LAYOUT) {
  const { x: lx, y: ly, r: lr } = layout;
  const { school, place, session, name, className, father, mother, dob, mobile, address } = details;
  ctx.clearRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  ctx.save();
  // printed cards are cut round physically, so the print image has square corners
  roundedRect(ctx, 0, 0, CARD_WIDTH, CARD_HEIGHT, forPrint ? 0 : 70);
  ctx.clip();
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  if (loadedImages.background) {
    drawCover(ctx, loadedImages.background, 0, 0, CARD_WIDTH, CARD_HEIGHT);
  } else {
  const topWave = ctx.createLinearGradient(0, 0, 540, 340);
  topWave.addColorStop(0, "#5e19ff");
  topWave.addColorStop(1, "#a51eff");
  ctx.fillStyle = topWave;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(560, 0);
  ctx.bezierCurveTo(420, 120, 180, 90, 0, 340);
  ctx.closePath();
  ctx.fill();

  const bottomWave = ctx.createLinearGradient(460, 1585, 1000, 1185);
  bottomWave.addColorStop(0, "#a51eff");
  bottomWave.addColorStop(1, "#5e19ff");
  ctx.fillStyle = bottomWave;
  ctx.beginPath();
  ctx.moveTo(1000, 1125);
  ctx.bezierCurveTo(930, 1305, 800, 1425, 640, 1495);
  ctx.bezierCurveTo(560, 1535, 500, 1565, 440, 1585);
  ctx.lineTo(1000, 1585);
  ctx.closePath();
  ctx.fill();
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#282638";
  ctx.font = "700 32px Arial, sans-serif";
  ctx.fillText(session, 810, 82);

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.2)";
  ctx.shadowBlur = 14;
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(lx, ly, lr + 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(lx, ly, lr, 0, Math.PI * 2);
  ctx.clip();
  if (loadedImages.logo) {
    drawCover(ctx, loadedImages.logo, lx - lr, ly - lr, lr * 2, lr * 2);
  } else {
    ctx.fillStyle = "#f0eaff";
    ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
    ctx.fillStyle = "#7134ed";
    ctx.font = `800 ${Math.round(lr * 0.54)}px Arial, sans-serif`;
    ctx.fillText("LOGO", lx, ly + Math.round(lr * 0.15));
  }
  ctx.restore();
  ctx.strokeStyle = "#7134ed";
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(lx, ly, lr, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#5e19ff";
  ctx.font = `800 ${fitText(ctx, school.toUpperCase(), 900, 88)}px Arial, sans-serif`;
  ctx.fillText(school.toUpperCase(), 500, 352);
  ctx.fillStyle = "#44405a";
  ctx.font = `600 ${fitText(ctx, place.toUpperCase(), 860, 42)}px Arial, sans-serif`;
  ctx.fillText(place.toUpperCase(), 500, 414);

  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.2)";
  ctx.shadowBlur = 18;
  roundedRect(ctx, 325, 445, 350, 466, 28);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.restore();
  roundedRect(ctx, 325, 445, 350, 466, 28);
  ctx.strokeStyle = "#dedde5";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  roundedRect(ctx, 335, 455, 330, 446, 20);
  ctx.clip();
  ctx.fillStyle = "#f1f0f5";
  ctx.fillRect(335, 455, 330, 446);
  if (loadedImages.photo) {
    drawCover(ctx, loadedImages.photo, 335, 455, 330, 446);
  } else {
    ctx.fillStyle = "#c8c4d3";
    ctx.beginPath();
    ctx.arc(500, 610, 80, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(500, 860, 150, 120, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = "#4930a0";
  ctx.font = `700 ${fitText(ctx, name.toUpperCase(), 880, 64)}px Arial, sans-serif`;
  ctx.fillText(name.toUpperCase(), 500, 980);
  roundedRect(ctx, 320, 1008, 360, 66, 14);
  ctx.fillStyle = "#25213d";
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = `700 ${fitText(ctx, className.toUpperCase(), 320, 38)}px Arial, sans-serif`;
  ctx.fillText(className.toUpperCase(), 500, 1052);

  const rows = [
    ["Father Name", father],
    ["Mother Name", mother],
    ["Date of Birth", dob],
    ["Mobile No.", mobile],
    ["Address", address],
  ];
  ctx.textAlign = "left";
  ctx.font = "600 34px Arial, sans-serif";
  const labelWidth = Math.max(...rows.map(([label]) => ctx.measureText(label).width));
  const labelX = 90;
  const valueX = labelX + labelWidth + 76;
  rows.forEach(([label, value], index) => {
    const y = 1136 + index * 62;
    ctx.fillStyle = "#282638";
    ctx.font = "600 34px Arial, sans-serif";
    ctx.fillText(label, labelX, y);
    ctx.fillText("-", labelX + labelWidth + 24, y);
    ctx.font = `400 ${fitText(ctx, value, 950 - valueX, 34)}px Arial, sans-serif`;
    ctx.fillText(value, valueX, y);
  });

  if (loadedImages.signature) {
    const signature = loadedImages.signature;
    const scale = Math.min(260 / signature.width, 110 / signature.height);
    ctx.drawImage(signature, 130, 1430, signature.width * scale, signature.height * scale);
  } else {
    ctx.fillStyle = "#4930a0";
    ctx.font = "italic 600 62px cursive";
    ctx.textAlign = "left";
    ctx.fillText("Signature", 130, 1522);
  }
  roundedRect(ctx, 420, 1448, 540, 98, 49);
  const phoneGradient = ctx.createLinearGradient(420, 0, 960, 0);
  phoneGradient.addColorStop(0, "#271361");
  phoneGradient.addColorStop(1, "#7134ed");
  ctx.fillStyle = phoneGradient;
  ctx.fill();
  ctx.fillStyle = "#f0eaff";
  ctx.textAlign = "left";
  ctx.font = `700 ${fitText(ctx, mobile, 400, 48)}px Arial, sans-serif`;
  ctx.fillText(mobile, 532, 1506);

  ctx.restore();
  if (forPrint) return;
  ctx.strokeStyle = "rgba(30,20,60,.12)";
  ctx.lineWidth = 2;
  roundedRect(ctx, 1, 1, CARD_WIDTH - 2, CARD_HEIGHT - 2, 70);
  ctx.stroke();
}

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read the selected image."));
    };
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.readAsDataURL(file);
  });
}

export type SchoolMode = { token: string; initial: PublicOrder };

export default function IdCardEditor({ onBack, school }: { onBack: () => void; school?: SchoolMode }) {
  const initialOrder = school?.initial;
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textureRef = useRef<THREE.CanvasTexture | null>(null);
  const zoomApiRef = useRef<{ zoomIn: () => void; zoomOut: () => void; reset: () => void } | null>(null);

  const [shared, setShared] = useState<Shared>(initialOrder ? { school: initialOrder.common.school === initialDetails.school ? "" : initialOrder.common.school, place: initialOrder.common.place === initialDetails.place ? "" : initialOrder.common.place, session: initialOrder.common.session } : { school: initialDetails.school, place: initialDetails.place, session: initialDetails.session });
  const [draft, setDraft] = useState<Student>(school ? blankSchoolStudent : blankStudent);
  const [students, setStudents] = useState<Student[]>(() => (initialOrder ? initialOrder.students.map(toLocalStudent) : []));
  // left sidebar: Students aur Templates ek hi jagah, tab se badalte hain (school portal me sirf Students)
  const [leftTab, setLeftTab] = useState<"students" | "templates">("students");
  const catalog = useCatalog(!school);
  const templateCount = templatesFor(catalog.designs, "idcard").length;
  const showTemplates = !school && leftTab === "templates";
  const [selectedId, setSelectedId] = useState<string | null>(() => (initialOrder && initialOrder.status !== "awaiting" && initialOrder.students.length ? initialOrder.students[0].id : null));
  const [search, setSearch] = useState("");
  const [common, setCommon] = useState<{ logo: string | null; signature: string | null }>({
    logo: initialOrder ? initialOrder.common.logoUrl ?? initialOrder.template.logoUrl : null,
    signature: initialOrder ? initialOrder.common.signatureUrl ?? initialOrder.template.signatureUrl : null,
  });
  const [photoFiles, setPhotoFiles] = useState<Record<string, string>>({});
  const [sigFiles, setSigFiles] = useState<Record<string, string>>({});
  const [loadedImages, setLoadedImages] = useState<Partial<Record<keyof CardImages, HTMLImageElement>>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [layout, setLayout] = useState<LogoLayout>(initialOrder?.template.layout ?? DEFAULT_LAYOUT);
  const [status, setStatus] = useState<OrderStatus>(initialOrder?.status ?? "awaiting");
  const [saving, setSaving] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [hasSavedTemplate, setHasSavedTemplate] = useState(() => {
    try { return Boolean(localStorage.getItem(TEMPLATE_KEY)); } catch { return false; }
  });
  // Submit ke baad bhi printing shuru hone tak school edit kar sakta hai
  const locked = Boolean(school) && (status === "printing" || status === "delivered");

  const current = students.find((student) => student.id === selectedId) ?? draft;
  const photoSrc = useMemo(() => resolvePhoto(current, photoFiles), [current, photoFiles]);
  const raw = useMemo(() => toDetails(shared, current), [shared, current]);
  // school ke naye (khaali) form mein preview ke liye placeholder dikhate hain; save/print mein nahi jaate
  const details = useMemo(() => {
    if (!school || selectedId) return raw;
    const out = { ...raw };
    (["school", "place", "name", "className", "father", "mother", "dob", "mobile", "address"] as const).forEach((k) => { if (!out[k]) out[k] = initialDetails[k]; });
    return out;
  }, [raw, school, selectedId]);
  const [background, setBackground] = useState<string | null>(initialOrder?.template.backgroundUrl ?? null);
  useTemplate((file) => {
    if (!file) setBackground(null);
    else void readImage(file).then(setBackground).catch(() => setError("Template add nahi ho saka."));
  });
  const images = useMemo<CardImages>(() => ({ background, photo: photoSrc, logo: common.logo, signature: resolveSignature(current, sigFiles) ?? common.signature }), [background, photoSrc, common, current, sigFiles]);

  const filteredStudents = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return students;
    return students.filter((student) => `${student.name} ${student.className}`.toLowerCase().includes(query));
  }, [students, search]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    } catch (reason) {
      console.error("Could not initialize the ID card 3D preview.", reason);
      window.setTimeout(() => setError("3D preview is not available in this browser. You can still edit and download the card."), 0);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x111321, 1);
    stage.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111321);
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 1.1, 11.8);
    camera.lookAt(0, 1.1, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(-3, 5, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x915cff, 0.8);
    rimLight.position.set(4, 1, -3);
    scene.add(rimLight);

    const cardTexture = new THREE.CanvasTexture(canvas);
    cardTexture.colorSpace = THREE.SRGBColorSpace;
    cardTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    textureRef.current = cardTexture;
    const front = new THREE.MeshPhongMaterial({ map: cardTexture, shininess: 28 });
    const side = new THREE.MeshPhongMaterial({ color: 0xf0eff5, shininess: 70 });
    const back = new THREE.MeshPhongMaterial({ color: 0xf6f5f8, shininess: 60 });
    // rounded-corner card body (corner radius matches the 70px radius drawn on the 1000px-wide texture)
    const CARD_W = 2.15;
    const CARD_H = CARD_W * (CARD_HEIGHT / CARD_WIDTH);
    const CARD_D = 0.09;
    const corner = (70 / CARD_WIDTH) * CARD_W;
    const cardShape = new THREE.Shape();
    const hx = CARD_W / 2;
    const hy = CARD_H / 2;
    cardShape.moveTo(-hx + corner, -hy);
    cardShape.lineTo(hx - corner, -hy);
    cardShape.absarc(hx - corner, -hy + corner, corner, -Math.PI / 2, 0, false);
    cardShape.lineTo(hx, hy - corner);
    cardShape.absarc(hx - corner, hy - corner, corner, 0, Math.PI / 2, false);
    cardShape.lineTo(-hx + corner, hy);
    cardShape.absarc(-hx + corner, hy - corner, corner, Math.PI / 2, Math.PI, false);
    cardShape.lineTo(-hx, -hy + corner);
    cardShape.absarc(-hx + corner, -hy + corner, corner, Math.PI, Math.PI * 1.5, false);
    const card = new THREE.Mesh(
      new THREE.ExtrudeGeometry(cardShape, { depth: CARD_D, bevelEnabled: false, curveSegments: 24 }),
      [side, side],
    );
    card.geometry.translate(0, 0, -CARD_D / 2);
    const faceGeometry = () => {
      const g = new THREE.ShapeGeometry(cardShape, 24);
      const pos = g.attributes.position;
      const uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        uv[i * 2] = pos.getX(i) / CARD_W + 0.5;
        uv[i * 2 + 1] = pos.getY(i) / CARD_H + 0.5;
      }
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      return g;
    };
    const frontFace = new THREE.Mesh(faceGeometry(), front);
    frontFace.position.z = CARD_D / 2 + 0.0008;
    const backFace = new THREE.Mesh(faceGeometry(), back);
    backFace.rotation.y = Math.PI;
    backFace.position.z = -CARD_D / 2 - 0.0008;
    const group = new THREE.Group();
    group.add(card, frontFace, backFace);

    const strapMaterial = new THREE.MeshPhongMaterial({ color: 0x7134ed, shininess: 24 });
    // strap starts and ends inside the clasp (no loose open tube ends) and is capped with spheres
    const strapPoints = [
      new THREE.Vector3(-0.1, 1.86, 0.02),
      new THREE.Vector3(-0.42, 2.73, 0.02),
      new THREE.Vector3(-0.78, 3.78, 0.02),
      new THREE.Vector3(0, 4.63, 0.02),
      new THREE.Vector3(0.78, 3.78, 0.02),
      new THREE.Vector3(0.42, 2.73, 0.02),
      new THREE.Vector3(0.1, 1.86, 0.02),
    ];
    const strapCurve = new THREE.CatmullRomCurve3(strapPoints);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(strapCurve, 48, 0.09, 12, false), strapMaterial));
    const capGeometry = new THREE.SphereGeometry(0.09, 16, 12);
    [strapPoints[0], strapPoints[strapPoints.length - 1]].forEach((point) => {
      const cap = new THREE.Mesh(capGeometry, strapMaterial);
      cap.position.copy(point);
      group.add(cap);
    });
    const clasp = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.23, 0.1),
      new THREE.MeshPhongMaterial({ color: 0xd1d2dc, shininess: 100 }),
    );
    clasp.position.set(0, 1.82, 0.02);
    group.add(clasp);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.025, 10, 28),
      new THREE.MeshPhongMaterial({ color: 0xc6c7d1, shininess: 100 }),
    );
    ring.position.set(0, 1.65, 0.02);
    group.add(ring);
    scene.add(group);

    let dragging = false;
    let previousX = 0;
    let previousY = 0;
    let rotationX = 0;
    let rotationY = 0;
    // zoom: mouse wheel, pinch on touch screens, and the +/- buttons
    let zoom = 1;
    let zoomTarget = 1;
    const setZoom = (value: number) => { zoomTarget = THREE.MathUtils.clamp(value, 0.45, 3.2); };
    zoomApiRef.current = {
      zoomIn: () => setZoom(zoomTarget * 1.25),
      zoomOut: () => setZoom(zoomTarget / 1.25),
      reset: () => { setZoom(1); rotationX = 0; rotationY = 0; },
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom(zoomTarget * Math.exp(-event.deltaY * 0.0015));
    };
    const pointers = new Map<number, { x: number; y: number }>();
    let pinchDistance = 0;
    const distanceBetween = () => {
      const [a, b] = Array.from(pointers.values());
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const pointerDown = (event: PointerEvent) => {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) { pinchDistance = distanceBetween(); dragging = false; return; }
      dragging = true;
      previousX = event.clientX;
      previousY = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      if (pointers.has(event.pointerId)) pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) {
        const next = distanceBetween();
        if (pinchDistance > 0) setZoom(zoomTarget * (next / pinchDistance));
        pinchDistance = next;
        return;
      }
      if (!dragging) return;
      rotationY += (event.clientX - previousX) * 0.008;
      rotationX = THREE.MathUtils.clamp(rotationX + (event.clientY - previousY) * 0.008, -0.7, 0.7);
      previousX = event.clientX;
      previousY = event.clientY;
    };
    const pointerUp = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      pinchDistance = 0;
      dragging = false;
    };
    renderer.domElement.addEventListener("wheel", wheel, { passive: false });
    renderer.domElement.addEventListener("dblclick", () => zoomApiRef.current?.reset());
    renderer.domElement.addEventListener("pointerdown", pointerDown);
    renderer.domElement.addEventListener("pointermove", pointerMove);
    renderer.domElement.addEventListener("pointerup", pointerUp);
    renderer.domElement.addEventListener("pointercancel", pointerUp);

    const resizeObserver = new ResizeObserver(() => {
      const { width, height } = stage.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    });
    resizeObserver.observe(stage);
    let animationFrame = 0;
    const animate = () => {
      animationFrame = window.requestAnimationFrame(animate);
      group.rotation.x += (rotationX - group.rotation.x) * 0.12;
      group.rotation.y += (rotationY - group.rotation.y) * 0.12;
      group.rotation.z = Math.sin(performance.now() * 0.0007) * 0.025;
      zoom += (zoomTarget - zoom) * 0.16;
      camera.position.z = 11.8 / zoom;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("wheel", wheel);
      zoomApiRef.current = null;
      renderer.domElement.removeEventListener("pointerdown", pointerDown);
      renderer.domElement.removeEventListener("pointermove", pointerMove);
      renderer.domElement.removeEventListener("pointerup", pointerUp);
      renderer.domElement.removeEventListener("pointercancel", pointerUp);
      card.geometry.dispose();
      capGeometry.dispose();
      frontFace.geometry.dispose();
      backFace.geometry.dispose();
      strapMaterial.dispose();
      side.dispose();
      front.dispose();
      back.dispose();
      cardTexture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      textureRef.current = null;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) {
      setError("Could not draw the ID card preview.");
      return;
    }
    drawCard(context, details, loadedImages, false, layout);
    if (textureRef.current) textureRef.current.needsUpdate = true;
  }, [details, images, loadedImages, layout]);

  useEffect(() => {
    let active = true;
    const failed: string[] = [];
    const imageEntries = Object.entries(images) as [keyof CardImages, string | null][];
    void Promise.all(imageEntries.map(async ([key, source]) => {
      if (!source) return [key, undefined] as const;
      try {
        return [key, await loadImage(source)] as const;
      } catch {
        failed.push(key);
        return [key, undefined] as const;
      }
    })).then((entries) => {
      if (!active) return;
      setLoadedImages(Object.fromEntries(entries.filter((entry) => entry[1])));
      setError(failed.length ? `Could not load the ${failed.join(", ")} image.` : "");
    });
    return () => { active = false; };
  }, [images]);

  useEffect(() => {
    if (!school) return;
    const timer = window.setInterval(() => {
      schoolApi(school.token).load().then((d) => setStatus(d.order.status)).catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [school]);

  const updateDetail = (key: keyof CardDetails, value: string) => {
    if (key === "school" || key === "place" || key === "session") {
      setShared((currentShared) => ({ ...currentShared, [key]: value }));
      return;
    }
    if (selectedId) setStudents((list) => list.map((student) => (student.id === selectedId ? { ...student, [key]: value, saved: false } : student)));
    else setDraft((currentDraft) => ({ ...currentDraft, [key]: value }));
  };

  const chooseImage = async (key: keyof CardImages, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose a valid image file.");
      return;
    }
    try {
      const source = await readImage(file);
      if (school && key !== "photo") {
        if (key === "background") return;
        const { url } = await schoolApi(school.token).setImage(key, await logoForUpload(source));
        setCommon((currentCommon) => ({ ...currentCommon, [key]: url }));
        setNotice(key === "logo" ? "Logo save ho gaya." : "Signature save ho gaya.");
      } else if (key === "photo") {
        if (selectedId) setStudents((list) => list.map((student) => (student.id === selectedId ? { ...student, photo: source, saved: false } : student)));
        else setDraft((currentDraft) => ({ ...currentDraft, photo: source }));
      } else {
        setCommon((currentCommon) => ({ ...currentCommon, [key]: source }));
      }
      setError("");
    } catch (reason) {
      console.error("Could not load the selected ID card image.", reason);
      setError(messageOf(reason, "Could not load the selected image."));
    }
  };

  const importExcel = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false, dateNF: "dd/mm/yyyy" });
      const parsed = parseRows(rows);
      if (!parsed.students.length) {
        setNotice("");
        setError("Excel mein koi student nahi mila. Pehli row mein 'Name' column hona chahiye.");
        return;
      }
      setStudents((list) => [...list, ...parsed.students]);
      setShared((currentShared) => ({ ...currentShared, ...parsed.shared }));
      setSelectedId(parsed.students[0].id);
      setError("");
      setNotice(`${parsed.students.length} students import ho gaye.`);
    } catch (reason) {
      console.error("Could not read the Excel file.", reason);
      setNotice("");
      setError("Excel file read nahi ho payi. .xlsx, .xls ya .csv file use karein.");
    }
  };

  const importZip = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const mimeOf = (name: string) => {
        const ext = name.split(".").pop()?.toLowerCase() ?? "";
        return ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "gif" ? "image/gif" : "image/jpeg";
      };
      const entries = Object.values(zip.files).filter((entry) => !entry.dir && !/(^|\/)(__MACOSX|\.)/.test(entry.name));
      const toDataUrl = async (entry: JSZip.JSZipObject) => `data:${mimeOf(entry.name)};base64,${await entry.async("base64")}`;
      const isImage = (name: string) => /\.(png|jpe?g|webp|gif)$/i.test(name);
      const baseName = (name: string) => name.split("/").pop() ?? name;
      const folderOf = (name: string) => (name.includes("/") ? name.split("/").slice(-2, -1)[0].toLowerCase() : "");

      const sheetEntry = entries.find((entry) => /\.(xlsx|xls|csv)$/i.test(entry.name));
      if (!sheetEntry) throw new Error("ZIP ke andar Excel (.xlsx) file nahi mili.");
      const workbook = XLSX.read(await sheetEntry.async("arraybuffer"), { type: "array", cellDates: true });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]], { defval: "", raw: false, dateNF: "dd/mm/yyyy" });
      const parsed = parseRows(rows);
      if (!parsed.students.length) throw new Error("Excel mein koi student nahi mila. Pehli row mein 'Name' column hona chahiye.");

      const photos: Record<string, string> = {};
      const sigs: Record<string, string> = {};
      let logo: string | null = null;
      let commonSig: string | null = null;
      for (const entry of entries) {
        if (!isImage(entry.name)) continue;
        const name = baseName(entry.name).toLowerCase();
        const stem = name.replace(/\.[^.]+$/, "");
        const folder = folderOf(entry.name);
        const source = await toDataUrl(entry);
        if (folder.startsWith("signature")) { sigs[name] = source; sigs[stem] = source; }
        else if (folder.startsWith("photo")) { photos[name] = source; photos[stem] = source; }
        else if (stem === "logo") logo = source;
        else if (stem === "signature" || stem === "sign") commonSig = source;
        else { photos[name] = source; photos[stem] = source; }
      }
      setStudents((list) => [...list, ...parsed.students]);
      setShared((currentShared) => ({ ...currentShared, ...parsed.shared }));
      setPhotoFiles((currentFiles) => ({ ...currentFiles, ...photos }));
      setSigFiles((currentFiles) => ({ ...currentFiles, ...sigs }));
      setCommon((currentCommon) => ({ logo: logo ?? currentCommon.logo, signature: commonSig ?? currentCommon.signature }));
      setSelectedId(parsed.students[0].id);
      setError("");
      setNotice(`ZIP import ho gaya: ${parsed.students.length} students, ${Object.keys(photos).length / 2} photos${logo ? ", logo" : ""}${commonSig ? ", signature" : ""}.`);
    } catch (reason) {
      console.error("Could not read the ZIP file.", reason);
      setNotice("");
      setError(reason instanceof Error ? reason.message : "ZIP file read nahi ho payi.");
    }
  };

  const importPhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).filter((file) => file.type.startsWith("image/"));
    event.target.value = "";
    if (!files.length) return;
    try {
      const entries = await Promise.all(files.map(async (file) => [file.name.toLowerCase(), await readImage(file)] as const));
      setPhotoFiles((currentFiles) => {
        const next = { ...currentFiles };
        entries.forEach(([name, source]) => {
          next[name] = source;
          next[name.replace(/\.[^.]+$/, "")] = source;
        });
        return next;
      });
      setError("");
      setNotice(`${files.length} photos add ho gayi. Photo ka naam Excel ke 'Photo' column se match hona chahiye.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load the photos.");
    }
  };

  const downloadTemplate = () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ["Name", "Class", "Father Name", "Mother Name", "DOB", "Mobile", "Address", "Photo"],
      ["Rahul Sharma", "5-A", "Mr. Sharma", "Mrs. Sharma", "15/08/2015", "9876543210", "Raipur, Chhattisgarh", "rahul.jpg"],
    ]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Students");
    XLSX.writeFile(book, "students_template.xlsx");
  };

  const downloadCard = () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      setError("The card image is not ready to download.");
      return;
    }
    saveCanvas(canvas, current.name);
  };

  const downloadAll = async () => {
    if (!students.length) {
      setError("Pehle Excel import karein.");
      return;
    }
    setBusy(true);
    try {
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: [CARD_MM_WIDTH, CARD_MM_HEIGHT], compress: true });
      let missingPhotos = 0;
      const canvas = document.createElement("canvas");
      canvas.width = CARD_WIDTH;
      canvas.height = CARD_HEIGHT;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not create the card image.");
      const logo = common.logo ? await loadImage(common.logo) : undefined;
      const commonSignature = common.signature ? await loadImage(common.signature) : undefined;
      const templateImage = background ? await loadImage(background) : undefined;
      for (const [index, student] of students.entries()) {
        const source = resolvePhoto(student, photoFiles);
        let photo: HTMLImageElement | undefined;
        if (source) {
          try { photo = await loadImage(source); } catch { photo = undefined; }
        }
        let signature = commonSignature;
        const ownSig = resolveSignature(student, sigFiles);
        if (ownSig) {
          try { signature = await loadImage(ownSig); } catch { signature = commonSignature; }
        }
        if (!photo) missingPhotos += 1;
        drawCard(context, toDetails(shared, student), { background: templateImage, photo, logo, signature }, true, layout);
        if (index > 0) pdf.addPage([CARD_MM_WIDTH, CARD_MM_HEIGHT], "portrait");
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, CARD_MM_WIDTH, CARD_MM_HEIGHT);
        // let the screen update during large batches
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
      pdf.save("ID_Cards_Print.pdf");
      setError("");
      setNotice(`${students.length} cards ki PDF ban gayi.${missingPhotos ? ` Dhyan dein: ${missingPhotos} cards mein photo nahi hai.` : ""}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the PDF.");
    } finally {
      setBusy(false);
    }
  };

  /* ---------------- printer: template save / send ---------------- */
  const saveTemplate = async () => {
    setBusy(true);
    try {
      const data = {
        background: background ? await backgroundForUpload(background) : null,
        logo: common.logo ? await logoForUpload(common.logo) : null,
        signature: common.signature ? await logoForUpload(common.signature) : null,
        layout, shared,
      };
      localStorage.setItem(TEMPLATE_KEY, JSON.stringify(data));
      setHasSavedTemplate(true);
      setError("");
      setNotice("Template save ho gaya. Ab 'Send' dabakar school ke liye link banayein.");
    } catch (reason) {
      console.error("Could not save the template.", reason);
      setNotice("");
      setError("Template save nahi ho saka (browser storage full ho sakta hai).");
    } finally {
      setBusy(false);
    }
  };

  const loadSavedTemplate = () => {
    try {
      const data = JSON.parse(localStorage.getItem(TEMPLATE_KEY) ?? "null") as { background: string | null; logo: string | null; signature: string | null; layout: LogoLayout; shared: Shared } | null;
      if (!data) return;
      setBackground(data.background);
      setCommon({ logo: data.logo, signature: data.signature });
      setLayout(data.layout ?? DEFAULT_LAYOUT);
      setShared(data.shared ?? shared);
      setError("");
      setNotice("Saved template load ho gaya.");
    } catch {
      setError("Saved template read nahi ho paya.");
    }
  };

  const buildOrderPayload = async (label: string) => ({
    label,
    background: background ? await backgroundForUpload(background) : null,
    logo: common.logo ? await logoForUpload(common.logo) : null,
    signature: common.signature ? await logoForUpload(common.signature) : null,
    layout, shared,
  });

  /* ---------------- school: students save / submit ---------------- */
  const persistStudent = async (student: Student) => {
    const id = student.id || newId();
    const source = resolvePhoto(student, photoFiles);
    const photo = source && source.startsWith("data:") ? await photoForUpload(source) : null;
    const { student: stored } = await schoolApi(school!.token).saveStudent({
      id, name: student.name, className: student.className, father: student.father, mother: student.mother,
      dob: student.dob, mobile: student.mobile, address: student.address,
    }, photo, shared);
    return toLocalStudent(stored);
  };

  const saveCurrent = async () => {
    if (!school || locked || saving) return;
    const target = selectedId ? students.find((student) => student.id === selectedId) : draft;
    if (!target) return;
    if (!target.name.trim()) { setNotice(""); setError("Student ka naam zaroori hai."); return; }
    if (!shared.school.trim() || !shared.place.trim()) { setNotice(""); setError("Pehle School name aur City / location bharein."); return; }
    setSaving(true);
    setError("");
    try {
      const saved = await persistStudent(target);
      setStudents((list) => (selectedId ? list.map((student) => (student.id === selectedId ? saved : student)) : [...list, saved]));
      setSelectedId(saved.id); // save ke baad details dikhti rehti hain, edit karna ho to seedha badlein
      setNotice(`${saved.name} save ho gaya. Kuch badalna ho to yahin badal kar "Update student" dabayein; agla student jodne ke liye "+ New student" dabayein.`);
    } catch (reason) {
      setNotice("");
      setError(messageOf(reason, "Save nahi ho saka."));
    } finally {
      setSaving(false);
    }
  };

  const saveAll = async () => {
    if (!school || locked) return false;
    const pending = students.filter((student) => !student.saved);
    if (!pending.length) return true;
    setSaving(true);
    setError("");
    let done = 0;
    try {
      for (const student of pending) {
        const saved = await persistStudent(student);
        setStudents((list) => list.map((item) => (item.id === student.id ? saved : item)));
        done += 1;
        setNotice(`Saving… ${done}/${pending.length}`);
      }
      setNotice(`${done} students save ho gaye.`);
      return true;
    } catch (reason) {
      setNotice("");
      setError(`${done} save hue, phir ruk gaya: ${messageOf(reason, "Save nahi ho saka.")}`);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const removeCurrent = async () => {
    const target = students.find((student) => student.id === selectedId);
    if (!school || locked || !target || !window.confirm(`${target.name} ko delete karein?`)) return;
    setSaving(true);
    try {
      if (target.saved) await schoolApi(school.token).deleteStudent(target.id);
      setStudents((list) => list.filter((student) => student.id !== target.id));
      setSelectedId(null);
      setNotice("Student delete ho gaya.");
      setError("");
    } catch (reason) {
      setError(messageOf(reason, "Delete nahi ho saka."));
    } finally {
      setSaving(false);
    }
  };

  const submitAll = async () => {
    if (!school || locked || saving) return;
    if (!selectedId && draft.name.trim()) { setNotice(""); setError("Form mein ek student bhara hua hai jo save nahi hua. Pehle 'Save student' dabayein."); return; }
    if (!shared.school.trim() || !shared.place.trim()) { setNotice(""); setError("School name aur City / location bharna zaroori hai."); return; }
    if (!students.length) { setNotice(""); setError("Pehle kam se kam ek student add karein."); return; }
    if (!window.confirm(`${students.length} students ki details printer ko bhejein? Printing shuru hone ke baad changes nahi ho paayenge.`)) return;
    if (!(await saveAll())) return;
    setSaving(true);
    try {
      await schoolApi(school.token).submit();
      setStatus("submitted");
      setSelectedId((id) => id ?? students[0]?.id ?? null);
      setError("");
      setNotice("Details printer ko bhej di gayi hain. Printing shuru hone tak aap yahin se badlav kar sakte hain.");
    } catch (reason) {
      setError(messageOf(reason, "Submit nahi ho saka."));
    } finally {
      setSaving(false);
    }
  };

  const resetAll = () => {
    setShared({ school: initialDetails.school, place: initialDetails.place, session: initialDetails.session });
    setDraft(school ? blankSchoolStudent() : blankStudent());
    setStudents([]);
    setSelectedId(null);
    setSearch("");
    setCommon({ logo: null, signature: null });
    setPhotoFiles({});
    setSigFiles({});
    setError("");
    setNotice("");
  };

  const fieldClass = "w-full rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-sm text-[#f1f0fa] outline-none focus:border-[#8d4bff]";
  const headerButton = "flex cursor-pointer items-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-xs font-semibold text-[#ececf7] hover:bg-[#24263a] sm:text-sm";

  return (
    <section className="fixed inset-0 z-[60] flex flex-col bg-[#090a14] text-[#f5f4ff]" aria-label={school ? "ID card student details" : "3D ID card editor"}>
      <header className="flex h-[68px] shrink-0 items-center justify-between gap-2 border-b border-[#26283b] bg-[#0e101c]/95 px-3 sm:px-5">
        <div className="flex items-center gap-3">
          {!school && (
            <button type="button" onClick={onBack} aria-label="Back to products" className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
            <ArrowLeft aria-hidden="true" className="size-4" />
          </button>
          )}
          <div>
            <h1 className="text-sm font-bold sm:text-base">{school ? school.initial.label : "3D ID Card Editor"}</h1>
            <p className="hidden text-[10px] text-[#9699af] sm:block">{school ? STATUS_LABEL[status] : "Excel import karein, naam par click karein, card dekhein"}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!locked && (
            <label className={headerButton}>
              <FileSpreadsheet aria-hidden="true" className="size-4 text-[#c9a8ff]" />
              <span className="hidden sm:inline">Import Excel</span>
              <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(event) => void importExcel(event)} />
            </label>
          )}
          {!school && (
            <label className={headerButton}>
              <Upload aria-hidden="true" className="size-4 text-[#c9a8ff]" />
              <span className="hidden sm:inline">Import ZIP</span>
              <input type="file" accept=".zip" className="sr-only" onChange={(event) => void importZip(event)} />
            </label>
          )}
          {!locked && (
            <button type="button" onClick={downloadTemplate} className={`${headerButton} hidden md:flex`}>
              <Download aria-hidden="true" className="size-4" />
              {school ? "Sample Excel" : "Template"}
            </button>
          )}
          {!school && (
            <>
              <button type="button" onClick={downloadAll} disabled={busy || !students.length} className={`${headerButton} disabled:cursor-not-allowed disabled:opacity-50`}>
                <Download aria-hidden="true" className="size-4" />
                <span className="hidden sm:inline">{busy ? "PDF ban rahi hai…" : "Print PDF"}</span>
              </button>
              <button type="button" onClick={downloadCard} className={`${headerButton} hidden lg:flex`}>
                <Download aria-hidden="true" className="size-4" />
                PNG
              </button>
              {hasSavedTemplate && (
                <button type="button" onClick={loadSavedTemplate} className={`${headerButton} hidden xl:flex`}>
                  <RotateCcw aria-hidden="true" className="size-4" />
                  Load saved
                </button>
              )}
              <button type="button" onClick={() => void saveTemplate()} disabled={busy} className={`${headerButton} disabled:opacity-50`}>
                <Save aria-hidden="true" className="size-4 text-[#c9a8ff]" />
                <span className="hidden sm:inline">Save template</span>
              </button>
              <a href="/orders" target="_blank" rel="noopener noreferrer" className={`${headerButton} hidden lg:flex`}>
                <ClipboardList aria-hidden="true" className="size-4 text-[#c9a8ff]" />
                Orders
              </a>
              <button type="button" onClick={() => setSendOpen(true)} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#5e19ff] to-[#a51eff] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-110 sm:text-sm">
                <Send aria-hidden="true" className="size-4" />
                Send
              </button>
            </>
          )}
          {school && !locked && (
            <>
              <button type="button" onClick={() => void saveAll()} disabled={saving || !students.some((student) => !student.saved)} className={`${headerButton} disabled:cursor-not-allowed disabled:opacity-50`}>
                <Save aria-hidden="true" className="size-4 text-[#c9a8ff]" />
                <span className="hidden sm:inline">Save all ({students.filter((student) => !student.saved).length})</span>
              </button>
              {status === "awaiting" ? (
                <button type="button" onClick={() => void submitAll()} disabled={saving} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#5e19ff] to-[#a51eff] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-60 sm:text-sm">
                  <Send aria-hidden="true" className="size-4" />
                  Submit
                </button>
              ) : (
                <span className="hidden items-center gap-2 rounded-xl border border-emerald-900/70 bg-emerald-950/50 px-3 py-2 text-xs font-semibold text-emerald-200 sm:flex">
                  <Send aria-hidden="true" className="size-4" />
                  Submitted · edit allowed
                </span>
              )}
            </>
          )}
          {locked && (
            <span className="flex items-center gap-2 rounded-xl border border-emerald-900/70 bg-emerald-950/50 px-3 py-2 text-xs font-semibold text-emerald-200 sm:text-sm">
              <Lock aria-hidden="true" className="size-4" />
              {STATUS_LABEL[status]}
            </span>
          )}
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] md:grid-cols-[260px_minmax(0,1fr)_360px] md:grid-rows-1">
        <aside className={`flex min-h-0 flex-col border-b border-[#26283b] bg-[#10121f] md:max-h-none md:border-b-0 md:border-r ${showTemplates ? "max-h-[40vh]" : "max-h-[26vh]"}`}>
          {!school && (
            <div role="tablist" aria-label="Students aur Templates" className="flex shrink-0 gap-1 border-b border-[#26283b] p-2">
              {([
                { id: "students", label: `Students (${students.length})`, Icon: Users },
                { id: "templates", label: `Templates (${templateCount})`, Icon: LayoutTemplate },
              ] as const).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={leftTab === id}
                  onClick={() => setLeftTab(id)}
                  className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-semibold transition ${leftTab === id ? "bg-[#661cff] text-white" : "bg-[#171927] text-[#b8b9cc] hover:bg-[#202235]"}`}
                >
                  <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          )}
          {showTemplates ? (
            <TemplatePanel designs={catalog.designs} product="idcard" loadError={catalog.error} />
          ) : (
            <>
          <div className="border-b border-[#26283b] p-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <Users aria-hidden="true" className="size-4 text-[#c9a8ff]" />
                Students ({students.length})
              </h2>
              {!school && students.length > 0 && (
                <button type="button" title="Clear student list" onClick={() => { setStudents([]); setSelectedId(null); setNotice(""); }} className="grid size-7 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
                  <Trash2 aria-hidden="true" className="size-3.5" />
                </button>
              )}
            </div>
            <div className="relative mt-2">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#9699af]" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name / class" className={`${fieldClass} pl-8`} />
            </div>
          </div>
          <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
            {filteredStudents.length === 0 && (
              <li className="p-3 text-[11px] leading-relaxed text-[#9699af]">
                {students.length ? "Koi student nahi mila." : school ? "Right side mein student ki details bharkar 'Save student' dabayein, ya upar 'Import Excel' use karein." : "Upar 'Import Excel' se students ki list add karein."}
              </li>
            )}
            {filteredStudents.map((student) => (
              <li key={student.id}>
                <button type="button" onClick={() => setSelectedId(student.id)} className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${student.id === selectedId ? "border-[#8d4bff] bg-[#24263a]" : "border-transparent hover:bg-[#171927]"}`}>
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#5e19ff] to-[#a51eff] text-xs font-bold text-white">
                    {student.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-[#f1f0fa]">{student.name}{school && !student.saved && <span title="Not saved yet" className="ml-1.5 inline-block size-1.5 rounded-full bg-[#ff9d2e] align-middle" />}</span>
                    <span className="block truncate text-[10px] text-[#9699af]">{student.className || "—"}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
            </>
          )}
        </aside>

        <div className="relative min-h-[34vh] overflow-hidden bg-[radial-gradient(ellipse_at_50%_42%,#24253b_0%,#11131f_55%,#080912_100%)] md:min-h-0">
          <div ref={stageRef} className="absolute inset-0 touch-none [&>canvas]:block [&>canvas]:size-full [&>canvas]:cursor-grab [&>canvas]:active:cursor-grabbing" />
          <p className="pointer-events-none absolute bottom-4 left-4 text-[11px] text-[#9699af]">Drag to rotate · Scroll / pinch to zoom · Double-click to reset</p>
          <div className="absolute bottom-4 right-4 flex items-center gap-1.5">
            <button type="button" onClick={() => zoomApiRef.current?.zoomOut()} aria-label="Zoom out" className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]"><ZoomOut aria-hidden="true" className="size-4" /></button>
            <button type="button" onClick={() => zoomApiRef.current?.reset()} aria-label="Reset view" className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]"><RotateCcw aria-hidden="true" className="size-4" /></button>
            <button type="button" onClick={() => zoomApiRef.current?.zoomIn()} aria-label="Zoom in" className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]"><ZoomIn aria-hidden="true" className="size-4" /></button>
          </div>
          <canvas ref={canvasRef} width={CARD_WIDTH} height={CARD_HEIGHT} className="hidden" />
        </div>

        <aside className="max-h-[40vh] min-h-0 overflow-y-auto border-t border-[#26283b] bg-[#10121f] p-4 md:max-h-none md:border-l md:border-t-0 md:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold">Card details</h2>
              <p className="mt-1 text-[11px] text-[#9699af]">{selectedId ? `Editing: ${current.name}` : school ? "New student — fill the details and save." : "Changes appear in the 3D preview."}</p>
            </div>
            {!school && (
              <button type="button" title="Reset everything" onClick={resetAll} className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
                <RotateCcw aria-hidden="true" className="size-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {([
              ["school", "School name"],
              ["place", "City / location"],
              ["session", "Session"],
              ["name", "Student name"],
              ["className", "Class"],
              ["father", "Father name"],
              ["mother", "Mother name"],
              ["dob", "Date of birth"],
              ["mobile", "Mobile number"],
              ["address", "Address"],
            ] as const).map(([key, label]) => (
              <label key={key} className="min-w-0 text-[11px] font-medium text-[#aeb0c4]">
                {label}
                <input value={raw[key]} placeholder={school ? initialDetails[key] : undefined} disabled={locked} onChange={(event) => updateDetail(key, event.target.value)} className={`${fieldClass} mt-1 disabled:opacity-60`} />
              </label>
            ))}
          </div>

          <div className="mt-5">
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[.12em] text-[#9a9a90]">Images</h3>
            <div className="grid grid-cols-3 gap-2">
              {([
                ["photo", "Photo", Boolean(photoSrc)],
                ["logo", "Logo", Boolean(common.logo)],
                ["signature", "Signature", Boolean(common.signature)],
              ] as const).map(([key, label, added]) => (
                <label key={key} className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-[#34364a] bg-[#171927] px-2 py-3 text-center text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff]">
                  <ImagePlus aria-hidden="true" className="size-5 text-[#c9a8ff]" />
                  {added ? `${label} added` : `Add ${label.toLowerCase()}`}
                  <input type="file" accept="image/*" disabled={locked} className="sr-only" onChange={(event) => void chooseImage(key, event)} />
                </label>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-[#9699af]">Logo aur signature ek baar add karein, sabhi students ke cards mein lag jayenge. Photo sirf selected student ki badlegi.</p>

            <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#34364a] bg-[#171927] px-3 py-3 text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff]">
              <Upload aria-hidden="true" className="size-4 text-[#c9a8ff]" />
              Upload all student photos ({Object.keys(photoFiles).length ? "added" : "bulk"})
              <input type="file" accept="image/*" multiple disabled={locked} className="sr-only" onChange={(event) => void importPhotos(event)} />
            </label>
            <p className="mt-2 text-[10px] leading-relaxed text-[#9699af]">Excel ke &quot;Photo&quot; column mein photo ka file name (jaise rahul.jpg) ya image link likhein, aur saari photos yahan ek saath upload karein.</p>
          </div>

          {!school && (
            <div className="mt-5">
              <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[.12em] text-[#9a9a90]">Logo position</h3>
              {([["x", "Left ↔ Right"], ["y", "Up ↕ Down"], ["r", "Size"]] as const).map(([key, label]) => (
                <label key={key} className="mt-2 block text-[11px] font-medium text-[#aeb0c4]">
                  {label}
                  <input type="range" min={LAYOUT_LIMITS[key][0]} max={LAYOUT_LIMITS[key][1]} value={layout[key]} onChange={(event) => setLayout((l) => ({ ...l, [key]: Number(event.target.value) }))} className="mt-1 w-full accent-[#8d4bff]" />
                </label>
              ))}
              <button type="button" onClick={() => setLayout(DEFAULT_LAYOUT)} className="mt-2 text-[11px] font-semibold text-[#c9a8ff] hover:underline">Reset logo position</button>
            </div>
          )}

          {school && !locked && (
            <div className="mt-5 grid gap-2">
              <button type="button" onClick={() => void saveCurrent()} disabled={saving} className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5e19ff] to-[#a51eff] px-4 py-3 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-60">
                {saving ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Save aria-hidden="true" className="size-4" />}
                {saving ? "Saving…" : selectedId ? "Update student" : "Save student"}
              </button>
              {selectedId && (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => { setSelectedId(null); setDraft(blankSchoolStudent()); setError(""); setNotice(""); }} className={`${headerButton} justify-center`}>+ New student</button>
                  <button type="button" onClick={() => void removeCurrent()} disabled={saving} className={`${headerButton} justify-center text-red-300 disabled:opacity-60`}><Trash2 aria-hidden="true" className="size-4" /> Delete</button>
                </div>
              )}
            </div>
          )}
          {school && status === "submitted" && (
            <p className="mt-5 rounded-xl border border-emerald-900/70 bg-emerald-950/50 p-3 text-xs leading-relaxed text-emerald-200">
              <b>Submitted — printer ko mil gaya.</b> Printing shuru hone tak aap kisi bhi student ko chunkar badal sakte hain, ya naya add kar sakte hain. Badlav printer ko apne aap dikhenge.
            </p>
          )}
          {school && locked && (
            <p className="mt-5 flex items-start gap-2 rounded-xl border border-emerald-900/70 bg-emerald-950/50 p-3 text-xs leading-relaxed text-emerald-200">
              <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span><b>{STATUS_LABEL[status]}.</b> Printing shuru ho chuki hai, isliye ab badlav nahi ho sakta. Kuch badalna ho to printer se sampark karein. Status yahin apne aap update hota rahega.</span>
            </p>
          )}

          {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-900/70 bg-emerald-950/50 p-3 text-xs text-emerald-200">{notice}</p>}
          {error && <p role="alert" className="mt-4 rounded-xl border border-red-900/70 bg-red-950/50 p-3 text-xs text-red-200">{error}</p>}
        </aside>
      </div>
      {sendOpen && !school && <SendDialog defaultLabel={shared.school} build={buildOrderPayload} onClose={() => setSendOpen(false)} />}
    </section>
  );
}

/* ------------------------------------------------------------- send dialog */
function SendDialog({ defaultLabel, build, onClose }: { defaultLabel: string; build: (label: string) => Promise<Record<string, unknown>>; onClose: () => void }) {
  const [label, setLabel] = useState(defaultLabel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const { path } = await createOrder(await build(label));
      setLink(`${window.location.origin}${path}`);
    } catch (reason) {
      setError(messageOf(reason, "Link nahi ban saka."));
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { setError("Copy nahi ho saka, link ko select karke copy karein."); }
  };
  const field = "w-full rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2.5 text-sm text-[#f1f0fa] outline-none focus:border-[#8d4bff]";

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-black/70 p-4" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Send to school" className="w-full max-w-md rounded-2xl border border-[#34364a] bg-[#0e101c] p-5 text-[#f5f4ff] shadow-2xl">
        <h2 className="text-base font-bold">{link ? "Link ready" : "Send to school"}</h2>
        {!link ? (
          <>
            <p className="mt-1 text-xs leading-relaxed text-[#9699af]">Is design ka ek link banega. School wale link kholkar students ki details, logo aur signature bharenge.</p>
            <label className="mt-4 block text-[11px] font-medium text-[#aeb0c4]">School / order name
              <input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={80} className={`${field} mt-1`} />
            </label>
            {error && <p role="alert" className="mt-3 rounded-xl border border-red-900/70 bg-red-950/50 p-3 text-xs text-red-200">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-xl border border-[#34364a] px-4 py-2 text-sm">Cancel</button>
              <button type="button" onClick={() => void create()} disabled={busy} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#5e19ff] to-[#a51eff] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                {busy ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Send aria-hidden="true" className="size-4" />}
                {busy ? "Creating…" : "Create link"}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-1 text-xs text-[#9699af]">Ye link school ko bhejein. Details aane par aapko Orders mein dikhengi.</p>
            <input readOnly value={link} onFocus={(event) => event.currentTarget.select()} className={`${field} mt-4`} />
            {error && <p role="alert" className="mt-3 text-xs text-red-300">{error}</p>}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => void copy()} className="flex items-center justify-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2.5 text-sm font-semibold"><Copy aria-hidden="true" className="size-4" />{copied ? "Copied!" : "Copy link"}</button>
              <a href={`https://wa.me/?text=${encodeURIComponent(`Please fill the student details for ID cards here: ${link}`)}`} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-xl bg-[#16a34a] px-3 py-2.5 text-sm font-semibold text-white"><MessageCircle aria-hidden="true" className="size-4" />WhatsApp</a>
            </div>
            <div className="mt-4 flex items-center justify-between text-sm">
              <a href="/orders" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#c9a8ff] hover:underline">Open Orders</a>
              <button type="button" onClick={onClose} className="rounded-xl border border-[#34364a] px-4 py-2">Done</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------- printer: order -> PDF */
// Orders dashboard se: saare students ke cards ek print-ready PDF mein (54 x 85.6 mm)
export async function buildOrderPdf(order: PublicOrder): Promise<number> {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: [CARD_MM_WIDTH, CARD_MM_HEIGHT], compress: true });
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the card image.");
  const tryLoad = async (source: string | null) => {
    if (!source) return undefined;
    try { return await loadImage(source); } catch { return undefined; }
  };
  const [background, logo, signature] = await Promise.all([
    tryLoad(order.template.backgroundUrl),
    tryLoad(order.common.logoUrl ?? order.template.logoUrl),
    tryLoad(order.common.signatureUrl ?? order.template.signatureUrl),
  ]);
  let missingPhotos = 0;
  for (const [index, student] of order.students.entries()) {
    const photo = await tryLoad(student.photoUrl);
    if (!photo) missingPhotos += 1;
    const details: CardDetails = {
      school: order.common.school, place: order.common.place, session: order.common.session,
      name: student.name, className: student.className, father: student.father, mother: student.mother,
      dob: student.dob, mobile: student.mobile, address: student.address,
    };
    drawCard(context, details, { background, photo, logo, signature }, true, order.template.layout);
    if (index > 0) pdf.addPage([CARD_MM_WIDTH, CARD_MM_HEIGHT], "portrait");
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, CARD_MM_WIDTH, CARD_MM_HEIGHT);
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  }
  pdf.save(`${order.label.trim().replace(/[^\w-]+/g, "_") || "ID_Cards"}_ID_Cards.pdf`);
  return missingPhotos;
}