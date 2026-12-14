"use client";

import { useTemplate } from "@/lib/templateBus";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import * as THREE from "three";
import { ArrowLeft, Download, FileSpreadsheet, ImagePlus, RotateCcw, Search, Trash2, Upload, Users, ZoomIn, ZoomOut } from "lucide-react";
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
type Student = Record<StudentKey, string> & { id: string; photoKey: string; photo: string | null; sigKey: string };
type Shared = Record<SharedKey, string>;

const sharedKeys: SharedKey[] = ["school", "place", "session"];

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

function loadImage(source: string): Promise<HTMLImageElement> {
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

function drawCard(ctx: CanvasRenderingContext2D, details: CardDetails, loadedImages: Partial<Record<keyof CardImages, HTMLImageElement>>, forPrint = false) {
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
  ctx.arc(190, 172, 90, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(190, 172, 78, 0, Math.PI * 2);
  ctx.clip();
  if (loadedImages.logo) {
    drawCover(ctx, loadedImages.logo, 112, 94, 156, 156);
  } else {
    ctx.fillStyle = "#f0eaff";
    ctx.fillRect(112, 94, 156, 156);
    ctx.fillStyle = "#7134ed";
    ctx.font = "800 42px Arial, sans-serif";
    ctx.fillText("LOGO", 190, 184);
  }
  ctx.restore();
  ctx.strokeStyle = "#7134ed";
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(190, 172, 78, 0, Math.PI * 2);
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

export default function IdCardEditor({ onBack }: { onBack: () => void }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textureRef = useRef<THREE.CanvasTexture | null>(null);
  const zoomApiRef = useRef<{ zoomIn: () => void; zoomOut: () => void; reset: () => void } | null>(null);

  const [shared, setShared] = useState<Shared>({ school: initialDetails.school, place: initialDetails.place, session: initialDetails.session });
  const [draft, setDraft] = useState<Student>(blankStudent);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [common, setCommon] = useState<{ logo: string | null; signature: string | null }>({ logo: null, signature: null });
  const [photoFiles, setPhotoFiles] = useState<Record<string, string>>({});
  const [sigFiles, setSigFiles] = useState<Record<string, string>>({});
  const [loadedImages, setLoadedImages] = useState<Partial<Record<keyof CardImages, HTMLImageElement>>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const current = students.find((student) => student.id === selectedId) ?? draft;
  const photoSrc = useMemo(() => resolvePhoto(current, photoFiles), [current, photoFiles]);
  const details = useMemo(() => toDetails(shared, current), [shared, current]);
  const [background, setBackground] = useState<string | null>(null);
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
    drawCard(context, details, loadedImages);
    if (textureRef.current) textureRef.current.needsUpdate = true;
  }, [details, images, loadedImages]);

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

  const updateDetail = (key: keyof CardDetails, value: string) => {
    if (key === "school" || key === "place" || key === "session") {
      setShared((currentShared) => ({ ...currentShared, [key]: value }));
      return;
    }
    if (selectedId) setStudents((list) => list.map((student) => (student.id === selectedId ? { ...student, [key]: value } : student)));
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
      if (key === "photo") {
        if (selectedId) setStudents((list) => list.map((student) => (student.id === selectedId ? { ...student, photo: source } : student)));
        else setDraft((currentDraft) => ({ ...currentDraft, photo: source }));
      } else {
        setCommon((currentCommon) => ({ ...currentCommon, [key]: source }));
      }
      setError("");
    } catch (reason) {
      console.error("Could not load the selected ID card image.", reason);
      setError(reason instanceof Error ? reason.message : "Could not load the selected image.");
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
        drawCard(context, toDetails(shared, student), { background: templateImage, photo, logo, signature }, true);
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

  const resetAll = () => {
    setShared({ school: initialDetails.school, place: initialDetails.place, session: initialDetails.session });
    setDraft(blankStudent());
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
    <section className="fixed inset-0 z-[60] flex flex-col bg-[#090a14] text-[#f5f4ff]" aria-label="3D ID card editor">
      <header className="flex h-[68px] shrink-0 items-center justify-between gap-2 border-b border-[#26283b] bg-[#0e101c]/95 px-3 sm:px-5">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} aria-label="Back to products" className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
            <ArrowLeft aria-hidden="true" className="size-4" />
          </button>
          <div>
            <h1 className="text-sm font-bold sm:text-base">3D ID Card Editor</h1>
            <p className="hidden text-[10px] text-[#9699af] sm:block">Excel import karein, naam par click karein, card dekhein</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label className={headerButton}>
            <FileSpreadsheet aria-hidden="true" className="size-4 text-[#c9a8ff]" />
            <span className="hidden sm:inline">Import Excel</span>
            <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(event) => void importExcel(event)} />
          </label>
          <label className={headerButton}>
            <Upload aria-hidden="true" className="size-4 text-[#c9a8ff]" />
            <span className="hidden sm:inline">Import ZIP</span>
            <input type="file" accept=".zip" className="sr-only" onChange={(event) => void importZip(event)} />
          </label>
          <button type="button" onClick={downloadTemplate} className={`${headerButton} hidden md:flex`}>
            <Download aria-hidden="true" className="size-4" />
            Template
          </button>
          <button type="button" onClick={downloadAll} disabled={busy || !students.length} className={`${headerButton} disabled:cursor-not-allowed disabled:opacity-50`}>
            <Download aria-hidden="true" className="size-4" />
            <span className="hidden sm:inline">{busy ? "PDF ban rahi hai…" : "Print PDF"}</span>
          </button>
          <button type="button" onClick={downloadCard} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#5e19ff] to-[#a51eff] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-110 sm:text-sm">
            <Download aria-hidden="true" className="size-4" />
            PNG
          </button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] md:grid-cols-[260px_minmax(0,1fr)_360px] md:grid-rows-1">
        <aside className="flex max-h-[26vh] min-h-0 flex-col border-b border-[#26283b] bg-[#10121f] md:max-h-none md:border-b-0 md:border-r">
          <div className="border-b border-[#26283b] p-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <Users aria-hidden="true" className="size-4 text-[#c9a8ff]" />
                Students ({students.length})
              </h2>
              {students.length > 0 && (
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
                {students.length ? "Koi student nahi mila." : "Upar 'Import Excel' se students ki list add karein."}
              </li>
            )}
            {filteredStudents.map((student) => (
              <li key={student.id}>
                <button type="button" onClick={() => setSelectedId(student.id)} className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${student.id === selectedId ? "border-[#8d4bff] bg-[#24263a]" : "border-transparent hover:bg-[#171927]"}`}>
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#5e19ff] to-[#a51eff] text-xs font-bold text-white">
                    {student.name.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-[#f1f0fa]">{student.name}</span>
                    <span className="block truncate text-[10px] text-[#9699af]">{student.className || "—"}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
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
              <p className="mt-1 text-[11px] text-[#9699af]">{selectedId ? `Editing: ${current.name}` : "Changes appear in the 3D preview."}</p>
            </div>
            <button type="button" title="Reset everything" onClick={resetAll} className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
              <RotateCcw aria-hidden="true" className="size-4" />
            </button>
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
                <input value={details[key]} onChange={(event) => updateDetail(key, event.target.value)} className={`${fieldClass} mt-1`} />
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
                  <input type="file" accept="image/*" className="sr-only" onChange={(event) => void chooseImage(key, event)} />
                </label>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-[#9699af]">Logo aur signature ek baar add karein, sabhi students ke cards mein lag jayenge. Photo sirf selected student ki badlegi.</p>

            <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#34364a] bg-[#171927] px-3 py-3 text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff]">
              <Upload aria-hidden="true" className="size-4 text-[#c9a8ff]" />
              Upload all student photos ({Object.keys(photoFiles).length ? "added" : "bulk"})
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(event) => void importPhotos(event)} />
            </label>
            <p className="mt-2 text-[10px] leading-relaxed text-[#9699af]">Excel ke &quot;Photo&quot; column mein photo ka file name (jaise rahul.jpg) ya image link likhein, aur saari photos yahan ek saath upload karein.</p>
          </div>

          {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-900/70 bg-emerald-950/50 p-3 text-xs text-emerald-200">{notice}</p>}
          {error && <p role="alert" className="mt-4 rounded-xl border border-red-900/70 bg-red-950/50 p-3 text-xs text-red-200">{error}</p>}
        </aside>
      </div>
    </section>
  );
}