"use client";

import { useTemplate } from "@/lib/templateBus";
import type { Template } from "@/lib/orgStore";
import { FONT as EXTRA_FONT, PHOTO_PLACEHOLDER, bakeBackground, drawExtras, drawFields, fixedOf, inputsOf, textHeight, type Extra, type InputSpec } from "@/lib/orgRender";
import { TemplatePanel, templatesFor, useCatalog } from "./TemplatePicker";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode, createContext, useContext } from "react";
import * as THREE from "three";
import { MousePointer2, Redo2, Ruler, Undo2, Unlock, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bold, Box, ChevronDown, Eye, EyeOff, Layers, Paintbrush, Type as TypeIcon, ClipboardList, Copy, Download, FileSpreadsheet, ImagePlus, Italic, LayoutTemplate, Link2, Loader2, Lock, MessageCircle, Palette, Printer, RectangleVertical, RefreshCw, RotateCcw, Save, Search, Send, Trash2, Upload, Users, ZoomIn, ZoomOut } from "lucide-react";
import { BG_KINDS, BG_LABEL, DEFAULT_LAYOUT, DEFAULT_LAYOUT_H, PART_KEYS as ALL_PARTS, sizeOf, DEFAULT_STYLE, FONT_LABEL, FONT_STACKS, LAYOUT_LIMITS, PART_KEYS, PART_LABEL, PART_SCALE, STATUSES, STATUS_LABEL, type CardStyle, type FontKey, type LogoLayout, type PartAdj, type PartBounds, type PartKey, type OrderStatus, type OrderSummary, type OrderWithStudents, type PublicOrder, type StoredStudent } from "@/lib/idcardTypes";
import QRCode from "qrcode";
import { FIELD_KEYS, SECTORS, isSector, sectorOf, type FieldKey } from "@/lib/sectorFields";
import { cleanSignature } from "@/lib/signature";
import { backgroundForUpload, createOrder, fetchOrder, fetchOrders, logoForUpload, photoForUpload, schoolApi, updateStatus } from "@/lib/idcardClient";
import * as XLSX from "xlsx"; // npm install xlsx
import JSZip from "jszip";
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
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
// PVC (CR80) card, portrait: 54 x 85.6 mm. Height must keep this ratio.
const CARD_MM_WIDTH = 54;
const CARD_MM_HEIGHT = 85.6;
const CARD_HEIGHT = Math.round((CARD_WIDTH * CARD_MM_HEIGHT) / CARD_MM_WIDTH); // 1585

type SharedKey = "school" | "place" | "session";
type StudentKey = Exclude<keyof CardDetails, SharedKey>;
type Student = Record<StudentKey, string> & { id: string; photoKey: string; photo: string | null; sigKey: string; saved?: boolean; custom: Record<string, string> }; // custom: template ke input fields { fieldId: value }
type Shared = Record<SharedKey, string>;

const sharedKeys: SharedKey[] = ["school", "place", "session"];

// School ke form mein fields khaali shuru hoti hain (placeholder dikhta hai), taaki "Father name" jaisa text save/print na ho
const blankSchoolStudent = (): Student => ({
  id: "", name: "", className: "", father: "", mother: "", dob: "", mobile: "", address: "", photoKey: "", photo: null, sigKey: "", custom: {},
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
  custom: {},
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

// dusre sectors ke Excel headings (Employee ID, Department...) bhi padhe jayein
Object.values(SECTORS).forEach(({ labels }) => FIELD_KEYS.forEach((k) => {
  const alias = labels[k].toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!columnAliases[k]?.includes(alias)) columnAliases[k]?.push(alias);
}));

const normKey = (value: unknown) => String(value ?? "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

// User ke input field ka naam built-in column jaisa ho (Class, Father Name...) to wahi field uski jagah leti hai:
// built-in part card, form aur Excel teeno se hat jata hai
const BUILT_IN_PARTS: Record<string, string[]> = { className: ["class"], father: ["father"], mother: ["mother"], dob: ["dob"], mobile: ["mobile", "phone"], address: ["address"], photo: ["photo"] };
function hideReplacedParts(layout: LogoLayout, fields: Extra[]): LogoLayout {
  const own = new Set(fields.map((f) => normKey(f.input?.label)));
  const keys = Object.entries(BUILT_IN_PARTS).filter(([key]) => columnAliases[key].some((alias) => own.has(alias))).flatMap(([, parts]) => parts as PartKey[]);
  if (!keys.length) return layout;
  const parts = { ...layout.parts };
  keys.forEach((k) => { parts[k] = { ...parts[k], hidden: true } as PartAdj; });
  return { ...layout, parts };
}

// manual design (custom input fields) mein built-in field tabhi chahiye jab woh card par dikh raha ho
function builtInShown(key: string, layout: LogoLayout, manual: boolean) {
  if (key === "school" && layout.fixedSchool) return false; // admin ne school name fix kar diya, form mein nahi poochhte
  if (!manual) return true;
  if (key === "school" || key === "place" || key === "name") return false; // manual design mein ye teen kabhi nahi
  const parts = (key === "className" ? ["class"] : key === "mobile" ? ["mobile", "phone"] : [key]) as PartKey[];
  return parts.some((p) => !layout.parts?.[p]?.hidden);
}

// name field form mein na ho to student ka naam custom fields se lete hain (list aur server ko naam chahiye)
function nameFromFields(custom: Record<string, string> | undefined, fields: Extra[]) {
  const texts = fields.filter((f) => f.input?.kind !== "photo" && f.input?.scope !== "school");
  const named = texts.find((f) => /name|naam/i.test(f.input?.label ?? "") && !/father|mother|pita|mata|school/i.test(f.input?.label ?? ""));
  const field = named && custom?.[named.id]?.trim() ? named : texts.find((f) => custom?.[f.id]?.trim());
  return field ? custom?.[field.id]?.trim() ?? "" : "";
}

function parseRows(rows: Record<string, unknown>[], fields: Extra[] = []) {
  const own = new Set(fields.map((f) => normKey(f.input?.label))); // custom columns built-in fields mein nahi ghusne chahiye
  const students: Student[] = [];
  const shared: Partial<Shared> = {};
  const batch = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  rows.forEach((row, index) => {
    const values: Record<string, string> = {};
    Object.entries(row).forEach(([heading, value]) => { values[normKey(heading)] = String(value ?? "").trim(); });
    const pick = (field: string) => {
      for (const alias of columnAliases[field]) if (!own.has(alias) && values[alias]) return values[alias];
      return "";
    };
    sharedKeys.forEach((key) => {
      const value = pick(key);
      if (value && !shared[key]) shared[key] = value;
    });
    const custom: Record<string, string> = {};
    fields.forEach((f) => { const v = values[normKey(f.input?.label)]; if (v) custom[f.id] = v; });
    const name = pick("name") || nameFromFields(custom, fields);
    if (!name) return;
    students.push({
      custom,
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
  if (/^(https?:|data:|\/)/i.test(key)) return key;
  const lower = key.toLowerCase();
  return files[lower] ?? files[lower.replace(/\.[^.]+$/, "")] ?? null;
}

// Custom photo field ki value: data URL / link / server URL, ya Excel mein likha photo ka file name
function resolveCustomPhoto(value: string | undefined, files: Record<string, string>) {
  const key = (value ?? "").trim();
  if (!key) return null;
  if (/^(https?:|data:|\/)/i.test(key)) return key;
  const lower = key.toLowerCase();
  return files[lower] ?? files[lower.replace(/\.[^.]+$/, "")] ?? null;
}

// Naya input field jodte waqt label template mein unique rakhta hai ("Blood Group" -> "Blood Group 2")
function uniqueLabel(list: Extra[], label: string) {
  const taken = new Set(list.filter((e) => e.input).map((e) => (e.input as InputSpec).label.trim().toLowerCase()));
  if (!taken.has(label.trim().toLowerCase())) return label;
  let n = 2;
  while (taken.has(`${label} ${n}`.toLowerCase())) n += 1;
  return `${label} ${n}`;
}

const TEMPLATE_KEY = "idcard-saved-template-v1";
const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
const toLocalStudent = (s: StoredStudent): Student => ({
  id: s.id, name: s.name, className: s.className, father: s.father, mother: s.mother, dob: s.dob, mobile: s.mobile,
  address: s.address, photoKey: "", photo: s.photoUrl, sigKey: s.signatureUrl ?? "", saved: true, custom: { ...s.custom },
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

// drawCard har baar yahan font family / italic set karta hai (drawing synchronous hai)
let FF: string = FONT_STACKS.arial;
let IT = "";

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, initialSize: number) {
  let size = initialSize;
  while (size > 18) {
    ctx.font = `${IT}600 ${size}px ${FF}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

// horizontal card: har part ko portrait wali jagah se itna khiskate hain
const H_OFFSET: Record<PartKey, [number, number]> = {
  session: [630, 208], school: [360, -227], place: [360, -224], photo: [-235, -168], name: [-235, -165], class: [-235, -167],
  father: [450, -746], mother: [450, -728], dob: [450, -710], mobile: [450, -692], address: [450, -674], signature: [880, -602], phone: [-212, -600],
};

function drawHorizontalBg(ctx: CanvasRenderingContext2D, kind: string, fill: CanvasGradient) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  if (kind === "wave") {
    ctx.moveTo(0, 0); ctx.lineTo(430, 0); ctx.bezierCurveTo(320, 100, 150, 70, 0, 250); ctx.closePath();
    ctx.moveTo(1585, 640); ctx.bezierCurveTo(1500, 850, 1300, 920, 1100, 1000); ctx.lineTo(1585, 1000); ctx.closePath();
  } else if (kind === "band") {
    ctx.rect(0, 0, 1585, 235); ctx.rect(0, 975, 1585, 25);
  } else if (kind === "corners") {
    ctx.moveTo(0, 0); ctx.lineTo(260, 0); ctx.lineTo(0, 260); ctx.closePath();
    ctx.moveTo(1585, 1000); ctx.lineTo(1325, 1000); ctx.lineTo(1585, 740); ctx.closePath();
  } else if (kind === "diagonal") {
    ctx.rect(0, 0, 1585, 24);
    ctx.moveTo(600, 1000); ctx.lineTo(1585, 790); ctx.lineTo(1585, 1000); ctx.closePath();
  } else {
    ctx.rect(0, 0, 1585, 22); ctx.rect(0, 978, 1585, 22);
  }
  ctx.fill();
}

export function drawCard(ctx: CanvasRenderingContext2D, details: CardDetails, loadedImages: Partial<Record<keyof CardImages, HTMLImageElement>>, forPrint = false, layout: LogoLayout = DEFAULT_LAYOUT, style: CardStyle = DEFAULT_STYLE, bounds?: PartBounds) {
  FF = FONT_STACKS[style.font] ?? FONT_STACKS.arial;
  IT = style.italic ? "italic " : "";
  const cs = (value: string) => (style.uppercase ? value.toUpperCase() : value);
  const { x: lx, y: ly, r: lr } = layout;
  const { labels } = sectorOf(layout.sector);
  const { school, place, session, name, className, father, mother, dob, mobile, address } = details;
  const { W: CARD_WIDTH, H: CARD_HEIGHT } = sizeOf(layout.o);
  const horizontal = layout.o === "h";
  ctx.clearRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  ctx.save();
  // printed cards are cut round physically, so the print image has square corners
  roundedRect(ctx, 0, 0, CARD_WIDTH, CARD_HEIGHT, forPrint || layout.square ? 0 : 70);
  ctx.clip();
  ctx.fillStyle = style.cardBg ?? "#fff";
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

  const grad = (x0: number, y0: number, x1: number, y1: number, from: string, to: string) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    return g;
  };
  const bgKind = style.bg ?? "wave";
  if (loadedImages.background) {
    drawCover(ctx, loadedImages.background, 0, 0, CARD_WIDTH, CARD_HEIGHT);
  } else if (bgKind === "blank") {
    // khali card: sirf base rang
  } else if (horizontal) {
    drawHorizontalBg(ctx, bgKind, grad(0, 0, 1585, 1000, style.primary, style.secondary));
  } else if (bgKind === "wave") {
    ctx.fillStyle = grad(0, 0, 540, 340, style.primary, style.secondary);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(560, 0);
    ctx.bezierCurveTo(420, 120, 180, 90, 0, 340);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = grad(460, 1585, 1000, 1185, style.secondary, style.primary);
    ctx.beginPath();
    ctx.moveTo(1000, 1125);
    ctx.bezierCurveTo(930, 1305, 800, 1425, 640, 1495);
    ctx.bezierCurveTo(560, 1535, 500, 1565, 440, 1585);
    ctx.lineTo(1000, 1585);
    ctx.closePath();
    ctx.fill();
  } else if (bgKind === "band") {
    ctx.fillStyle = grad(0, 0, 1000, 240, style.primary, style.secondary);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(1000, 0);
    ctx.lineTo(1000, 190);
    ctx.bezierCurveTo(700, 240, 300, 150, 0, 210);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = grad(0, 0, 1000, 0, style.secondary, style.primary);
    ctx.fillRect(0, 1555, CARD_WIDTH, 30);
  } else if (bgKind === "corners") {
    ctx.fillStyle = grad(0, 0, 300, 300, style.primary, style.secondary);
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(300, 0); ctx.lineTo(0, 300);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = style.secondary;
    ctx.beginPath();
    ctx.moveTo(330, 0); ctx.lineTo(364, 0); ctx.lineTo(0, 364); ctx.lineTo(0, 330);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = grad(1000, 1585, 720, 1305, style.primary, style.secondary);
    ctx.beginPath();
    ctx.moveTo(1000, 1585); ctx.lineTo(720, 1585); ctx.lineTo(1000, 1305);
    ctx.closePath();
    ctx.fill();
  } else if (bgKind === "diagonal") {
    ctx.fillStyle = grad(0, 0, 1000, 0, style.primary, style.secondary);
    ctx.fillRect(0, 0, CARD_WIDTH, 26);
    ctx.fillStyle = style.secondary;
    ctx.beginPath();
    ctx.moveTo(300, 1563); ctx.lineTo(1000, 1337); ctx.lineTo(1000, 1359); ctx.lineTo(300, 1585);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = grad(380, 1585, 1000, 1385, style.primary, style.secondary);
    ctx.beginPath();
    ctx.moveTo(380, 1585); ctx.lineTo(1000, 1385); ctx.lineTo(1000, 1585);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = grad(0, 0, 1000, 0, style.primary, style.secondary);
    ctx.fillRect(0, 0, CARD_WIDTH, 22);
    ctx.fillRect(0, 1563, CARD_WIDTH, 22);
  }

  // har element ek "part" hai: design mode mein drag / resize / hide / color ho sakta hai
  type Box = { x: number; y: number; w: number; h: number };
  const parts = layout.parts ?? {};
  const part = (key: PartKey, box: Box, draw: () => void) => {
    const a: Partial<PartAdj> = parts[key] ?? {};
    const [bx, by] = horizontal ? H_OFFSET[key] : [0, 0]; // horizontal card mein default jagah
    const sc = a.s ?? 1, dx = (a.dx ?? 0) + bx, dy = (a.dy ?? 0) + by;
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    if (bounds) bounds[key] = { x: cx + dx - (box.w * sc) / 2, y: cy + dy - (box.h * sc) / 2, w: box.w * sc, h: box.h * sc };
    if (a.hidden) return;
    ctx.save();
    ctx.translate(cx + dx, cy + dy);
    if (a.rot) ctx.rotate((a.rot * Math.PI) / 180);
    ctx.scale(sc, sc);
    ctx.translate(-cx, -cy);
    draw();
    ctx.restore();
  };
  const pc = (key: PartKey, fallback: string) => parts[key]?.color ?? fallback;
  // text ka box (ctx.font pehle se set hona chahiye)
  const tbox = (value: string, size: number, x: number, y: number, align: "center" | "left"): Box => {
    const w = ctx.measureText(value).width;
    return { x: (align === "center" ? x - w / 2 : x) - 8, y: y - size * 0.92, w: w + 16, h: size * 1.2 };
  };

  const sessionFont = `${IT}700 32px ${FF}`;
  ctx.font = sessionFont;
  part("session", tbox(session, 32, 810, 82, "center"), () => {
    ctx.textAlign = "center"; ctx.fillStyle = pc("session", style.text); ctx.font = sessionFont;
    ctx.fillText(session, 810, 82);
  });

  ctx.textAlign = "center";
  if (!layout.noLogo) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    ctx.clip();
    if (loadedImages.logo) {
      drawCover(ctx, loadedImages.logo, lx - lr, ly - lr, lr * 2, lr * 2);
    } else {
      ctx.fillStyle = "#f0eaff";
      ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
      ctx.fillStyle = style.primary;
      ctx.font = `${IT}800 ${Math.round(lr * 0.54)}px ${FF}`;
      ctx.fillText("LOGO", lx, ly + Math.round(lr * 0.15));
    }
    ctx.restore();
  }

  const schoolFont = `${IT}${style.bold ? 800 : 500} ${fitText(ctx, cs(school), 900, Math.round(88 * style.headingScale))}px ${FF}`;
  ctx.font = schoolFont;
  part("school", tbox(cs(school), 88 * style.headingScale, 500, 352, "center"), () => {
    ctx.textAlign = "center"; ctx.fillStyle = pc("school", style.heading); ctx.font = schoolFont;
    ctx.fillText(cs(school), 500, 352);
  });
  const placeFont = `${IT}600 ${fitText(ctx, cs(place), 860, 42)}px ${FF}`;
  ctx.font = placeFont;
  part("place", tbox(cs(place), 42, 500, 414, "center"), () => {
    ctx.textAlign = "center"; ctx.fillStyle = pc("place", style.text); ctx.font = placeFont;
    ctx.fillText(cs(place), 500, 414);
  });

  const photoRadius = parts.photo?.radius;
  const outerR = photoRadius === undefined ? 28 : Math.round((175 * photoRadius) / 100);
  const innerR = Math.max(0, outerR - 10);
  part("photo", { x: 315, y: 435, w: 370, h: 486 }, () => {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.2)";
    ctx.shadowBlur = 18;
    roundedRect(ctx, 325, 445, 350, 466, outerR);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.restore();
    roundedRect(ctx, 325, 445, 350, 466, outerR);
    ctx.strokeStyle = "#dedde5";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.save();
    roundedRect(ctx, 335, 455, 330, 446, innerR);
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
  });

  const nameFont = `${IT}${style.bold ? 700 : 500} ${fitText(ctx, cs(name), horizontal ? 400 : 880, 64)}px ${FF}`;
  ctx.font = nameFont;
  part("name", tbox(cs(name), 64, 500, 980, "center"), () => {
    ctx.textAlign = "center"; ctx.fillStyle = pc("name", style.nameColor); ctx.font = nameFont;
    ctx.fillText(cs(name), 500, 980);
  });
  const classFont = `${IT}700 ${fitText(ctx, cs(className), 320, 38)}px ${FF}`;
  part("class", { x: 316, y: 1004, w: 368, h: 74 }, () => {
    roundedRect(ctx, 320, 1008, 360, 66, 14);
    ctx.fillStyle = pc("class", style.text);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.font = classFont;
    ctx.fillText(cs(className), 500, 1052);
  });

  const rows: [PartKey, string, string][] = [
    ["father", labels.father, father],
    ["mother", labels.mother, mother],
    ["dob", labels.dob, dob],
    ["mobile", labels.mobile, mobile],
    ["address", labels.address, address],
  ];
  ctx.font = `${IT}600 34px ${FF}`;
  const labelWidth = Math.max(...rows.map(([, label]) => ctx.measureText(label).width));
  const labelX = 90;
  const valueX = labelX + labelWidth + 76;
  rows.forEach(([key, label, value], index) => {
    const y = 1136 + index * 62;
    const valueFont = `${IT}400 ${fitText(ctx, value, 950 - valueX, 34)}px ${FF}`;
    ctx.font = valueFont;
    const valueW = ctx.measureText(value).width;
    part(key, { x: labelX - 8, y: y - 34, w: valueX - labelX + valueW + 16, h: 46 }, () => {
      ctx.textAlign = "left";
      ctx.fillStyle = pc(key, style.text);
      ctx.font = `${IT}600 34px ${FF}`;
      ctx.fillText(label, labelX, y);
      ctx.fillText("-", labelX + labelWidth + 24, y);
      ctx.font = valueFont;
      ctx.fillText(value, valueX, y);
    });
  });

  if (loadedImages.signature) {
    const signature = loadedImages.signature;
    const scale = Math.min(260 / signature.width, 110 / signature.height);
    const sw = signature.width * scale, sh = signature.height * scale;
    part("signature", { x: 126, y: 1426, w: sw + 8, h: sh + 8 }, () => ctx.drawImage(signature, 130, 1430, sw, sh));
  } else {
    ctx.font = "italic 600 62px cursive";
    part("signature", tbox("Signature", 62, 130, 1522, "left"), () => {
      ctx.fillStyle = pc("signature", style.nameColor);
      ctx.font = "italic 600 62px cursive";
      ctx.textAlign = "left";
      ctx.fillText("Signature", 130, 1522);
    });
  }
  const phoneFont = `${IT}700 ${fitText(ctx, mobile, 320, 48)}px ${FF}`;
  ctx.font = phoneFont;
  part("phone", tbox(mobile, 48, 822, 1520, "center"), () => {
    ctx.fillStyle = pc("phone", "#000000");
    ctx.textAlign = "center";
    ctx.font = phoneFont;
    ctx.fillText(mobile, 822, 1520);
  });

  ctx.restore();
  if (forPrint) return;
  ctx.strokeStyle = "rgba(30,20,60,.12)";
  ctx.lineWidth = 2;
  roundedRect(ctx, 1, 1, CARD_WIDTH - 2, CARD_HEIGHT - 2, layout.square ? 0 : 70);
  ctx.stroke();
}

const SAFE_MARGIN = 56; // ~3 mm: PVC card mein kinare se itna andar text rakhna chahiye
const DRAFT_KEY = "idcard-designer-draft-v1";
// undo / redo / autosave ke liye design ka poora snapshot
type Snap = { layout: LogoLayout; style: CardStyle; extras: Extra[]; shared: Shared; background: string | null; common: { logo: string | null; signature: string | null } };
const sameSnap = (a: Snap, b: Snap) => a.layout === b.layout && a.style === b.style && a.extras === b.extras && a.shared === b.shared && a.background === b.background && a.common === b.common;

// ---- Create Template: taiyar designs aur color themes ----
type Starter = { id: string; name: string; noLogo?: boolean; style: Partial<CardStyle>; parts?: Partial<Record<PartKey, PartAdj>> };
const white = { dx: 0, dy: 0, s: 1, color: "#ffffff" };
const STARTERS: Starter[] = [
  { id: "violet", name: "Violet Wave", style: {} },
  { id: "ocean", name: "Ocean Band", style: { bg: "band", primary: "#0a63e0", secondary: "#22b8f0", heading: "#0a4aa6", nameColor: "#0a4aa6", text: "#1a2540" }, parts: { session: white } },
  { id: "emerald", name: "Emerald Corners", style: { bg: "corners", primary: "#0b8f5a", secondary: "#36c98a", heading: "#0b6b45", nameColor: "#0b6b45", text: "#1d2b25" }, parts: { phone: { dx: -190, dy: 0, s: 1, color: "#1d2b25" } } },
  { id: "royal", name: "Royal Diagonal", style: { bg: "diagonal", primary: "#7a1230", secondary: "#d6a334", heading: "#7a1230", nameColor: "#7a1230", text: "#2b1d20", font: "georgia" }, parts: { phone: { dx: 0, dy: 24, s: 1, color: "#ffffff" } } },
  { id: "clean", name: "Clean Plain", style: { bg: "plain", primary: "#111827", secondary: "#6b7280", heading: "#111827", nameColor: "#111827", text: "#1f2937", font: "trebuchet" } },
  { id: "sunrise", name: "Sunrise Wave", style: { primary: "#ff7a00", secondary: "#ffb020", heading: "#d85a00", nameColor: "#b34700", text: "#2b2118" } },
  { id: "midnight", name: "Midnight Band", style: { bg: "band", primary: "#0f172a", secondary: "#475569", heading: "#0f172a", nameColor: "#1e293b", text: "#1e293b", font: "verdana" }, parts: { session: white } },
  { id: "rose", name: "Rose Corners", style: { bg: "corners", primary: "#be185d", secondary: "#f472b6", heading: "#9d174d", nameColor: "#9d174d", text: "#2a1520" }, parts: { phone: { dx: -190, dy: 0, s: 1, color: "#2a1520" } } },
];
const BLANK: Starter = { id: "blank", name: "Blank card", noLogo: true, style: { bg: "blank" }, parts: Object.fromEntries(ALL_PARTS.map((k) => [k, { dx: 0, dy: 0, s: 1, hidden: true }])) };
const startersFor = (o?: "h"): Starter[] => [BLANK, ...STARTERS.map((d) => (o !== "h" ? d : {
  ...d, parts: d.style.bg === "band" ? { school: white, place: white } : undefined,
}))];
const THEMES: { name: string; primary: string; secondary: string; heading: string; nameColor: string }[] = [
  { name: "Violet", primary: "#5e19ff", secondary: "#a51eff", heading: "#5e19ff", nameColor: "#4930a0" },
  { name: "Blue", primary: "#0a63e0", secondary: "#22b8f0", heading: "#0a4aa6", nameColor: "#0a4aa6" },
  { name: "Green", primary: "#0b8f5a", secondary: "#36c98a", heading: "#0b6b45", nameColor: "#0b6b45" },
  { name: "Maroon", primary: "#7a1230", secondary: "#d6a334", heading: "#7a1230", nameColor: "#7a1230" },
  { name: "Orange", primary: "#ff7a00", secondary: "#ffb020", heading: "#d85a00", nameColor: "#b34700" },
  { name: "Teal", primary: "#0f766e", secondary: "#2dd4bf", heading: "#0f5f59", nameColor: "#0f5f59" },
  { name: "Pink", primary: "#be185d", secondary: "#f472b6", heading: "#9d174d", nameColor: "#9d174d" },
  { name: "Slate", primary: "#0f172a", secondary: "#475569", heading: "#0f172a", nameColor: "#1e293b" },
];
const LONG_SAMPLE: Partial<Record<keyof CardDetails, string>> = { name: "Abhishek Kumar Sharma Singh", father: "Ramesh Chandra Kumar Sharma", mother: "Sunita Devi Kumari Sharma", address: "Ward No. 12, Near Old Bus Stand, Raipur, Chhattisgarh" };

function StarterThumb({ o, sector, d, active, onPick }: { o?: "h"; sector?: string; d: Starter; active: boolean; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { W: CARD_WIDTH, H: CARD_HEIGHT } = sizeOf(o);
  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.save();
    context.scale(canvas.width / CARD_WIDTH, canvas.height / CARD_HEIGHT);
    drawCard(context, { ...initialDetails, ...sectorOf(sector).sample }, {}, false, { ...(o === "h" ? DEFAULT_LAYOUT_H : DEFAULT_LAYOUT), sector, parts: d.parts, noLogo: d.noLogo }, { ...DEFAULT_STYLE, ...d.style });
    context.restore();
  }, [d, sector, o, CARD_WIDTH, CARD_HEIGHT]);
  return (
    <button type="button" onClick={onPick} aria-pressed={active} aria-label={`Use ${d.name} design`} className={`rounded-xl border p-1.5 text-center transition ${active ? "border-[#8d4bff] bg-[#1d1840]" : "border-[#26283b] hover:border-[#44466a]"}`}>
      <canvas ref={ref} width={o === "h" ? 190 : 120} height={o === "h" ? 120 : 190} className="mx-auto block h-auto w-full max-w-[110px]" />
      <span className="mt-1.5 block truncate text-[11px] font-semibold text-[#e4e3f3]">{d.name}</span>
    </button>
  );
}

// card ke part -> kis detail field se judta hai (text edit ke liye)
const PART_FIELD: Partial<Record<PartKey, keyof CardDetails>> = { session: "session", school: "school", place: "place", name: "name", class: "className", father: "father", mother: "mother", dob: "dob", mobile: "mobile", address: "address", phone: "mobile" };
const partDefaultColor = (key: PartKey, st: CardStyle) => (key === "school" ? st.heading : key === "name" || key === "signature" ? st.nameColor : key === "phone" ? "#000000" : st.text);

let measureCanvas: HTMLCanvasElement | null = null;
// har element ka box (drag overlay ke liye) - alag chhote canvas par draw karke nikalte hain
function computeBounds(details: CardDetails, loaded: Partial<Record<keyof CardImages, HTMLImageElement>>, layout: LogoLayout, st: CardStyle): PartBounds {
  const { W: CARD_WIDTH, H: CARD_HEIGHT } = sizeOf(layout.o);
  if (!measureCanvas) { measureCanvas = document.createElement("canvas"); measureCanvas.width = CARD_WIDTH; measureCanvas.height = CARD_HEIGHT; }
  if (measureCanvas.width !== CARD_WIDTH) { measureCanvas.width = CARD_WIDTH; measureCanvas.height = CARD_HEIGHT; }
  const context = measureCanvas.getContext("2d");
  const out: PartBounds = {};
  if (context) drawCard(context, details, loaded, false, layout, st, out);
  return out;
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

// ZIP (Excel + photos) kholta hai; photo ka naam extension ke saath aur bina, dono tarah se match hota hai
async function readImportZip(file: File) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const entries = Object.values(zip.files)
    .map((entry) => ({ entry, name: entry.name.split("/").pop() ?? "" }))
    .filter(({ entry, name }) => !entry.dir && !entry.name.startsWith("__MACOSX") && !name.startsWith(".") && !name.startsWith("~$"));
  const sheet = entries.find(({ name }) => /\.(xlsx|xls|csv)$/i.test(name));
  if (!sheet) throw new Error("No Excel file in the ZIP.");
  const photos: Record<string, string> = {};
  for (const { entry, name } of entries) {
    const ext = /\.(jpe?g|png|webp|gif)$/i.exec(name)?.[1].toLowerCase();
    if (!ext) continue;
    const source = `data:image/${ext === "jpg" ? "jpeg" : ext};base64,${await entry.async("base64")}`;
    const lower = name.toLowerCase();
    photos[lower] = source;
    photos[lower.replace(/\.[^.]+$/, "")] = source;
  }
  return { data: await sheet.entry.async("arraybuffer"), photos };
}

export type SchoolMode = { token: string; initial: PublicOrder };

export default function IdCardEditor({ onBack, school, schoolName, embedded, templates, onSaveTemplate, onDeleteTemplate, sector: sectorProp }: { onDeleteTemplate?: (id: string) => void; sector?: string; onBack: () => void; school?: SchoolMode; schoolName?: string; embedded?: boolean; templates?: Template[]; onSaveTemplate?: (t: Omit<Template, "type">) => boolean }) {
  const initialOrder = school?.initial;
  // sendMode: organization ke andar templates chunkar customer ko Send; onSaveTemplate: Create Template (original designer)
  const sendMode = Boolean(embedded && templates && !onSaveTemplate);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textureRef = useRef<THREE.CanvasTexture | null>(null);
  const zoomApiRef = useRef<{ zoomIn: () => void; zoomOut: () => void; reset: () => void } | null>(null);
  // preview mode: default "Static" (flat card, no WebGL render), button se "3D" par switch
  const [view3d, setView3d] = useState(false);
  const [staticZoom, setStaticZoom] = useState(1);
  const [tool, setTool] = useState<ToolKey>("templates");
  const view3dRef = useRef(false);
  useEffect(() => {
    view3dRef.current = view3d;
    if (view3d && textureRef.current) textureRef.current.needsUpdate = true;
  }, [view3d]);
  const zoomInView = () => (view3d ? zoomApiRef.current?.zoomIn() : setStaticZoom((z) => Math.min(3, z * 1.25)));
  const zoomOutView = () => (view3d ? zoomApiRef.current?.zoomOut() : setStaticZoom((z) => Math.max(0.5, z / 1.25)));
  const resetPreview = () => (view3d ? zoomApiRef.current?.reset() : setStaticZoom(1));

  const [shared, setShared] = useState<Shared>(initialOrder ? { school: initialOrder.common.school === initialDetails.school ? "" : initialOrder.common.school, place: initialOrder.common.place === initialDetails.place ? "" : initialOrder.common.place, session: initialOrder.common.session } : { school: schoolName ?? initialDetails.school, place: sendMode ? "" : initialDetails.place, session: initialDetails.session });
  const [draft, setDraft] = useState<Student>(school ? blankSchoolStudent : blankStudent);
  const [students, setStudents] = useState<Student[]>(() => (initialOrder ? initialOrder.students.map(toLocalStudent) : []));
  // left sidebar: Students and templates ek hi jagah, tab se badalte hain (school portal me sirf Students)
  const [leftTab, setLeftTab] = useState<"students" | "templates">(school || sendMode ? "students" : "templates");
  const catalog = useCatalog(!school && !sendMode);
  const templateCount = templatesFor(catalog.designs, "idcard").length;
  const showTemplates = !school && !sendMode && leftTab === "templates";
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
  // sector: organization type se, warna saved template / order se
  const sector = sectorProp ?? (isSector(layout.sector) ? layout.sector : undefined);
  const { labels } = sectorOf(sector);
  const sample = useMemo(() => ({ ...initialDetails, ...sectorOf(sector).sample }), [sector]);
  const labelOf = (key: PartKey) => {
    const field = (key === "class" ? "className" : key) as FieldKey;
    return FIELD_KEYS.includes(field) ? labels[field] : PART_LABEL[key];
  };
  const [status, setStatus] = useState<OrderStatus>(initialOrder?.status ?? "awaiting");
  const [saving, setSaving] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [hasSavedTemplate, setHasSavedTemplate] = useState(() => {
    try { return Boolean(localStorage.getItem(TEMPLATE_KEY)); } catch { return false; }
  });
  const [style, setStyle] = useState<CardStyle>(initialOrder?.template.style ?? DEFAULT_STYLE);
  // businessman: customer orders (Students tab) - order chunne par uska data aur status yahin dikhta hai
  const [orderList, setOrderList] = useState<OrderSummary[]>([]);
  const [activeOrder, setActiveOrder] = useState<OrderWithStudents | null>(null);
  const activeIdRef = useRef("");
  const [ordersTick, setOrdersTick] = useState(0);
  const [ordersError, setOrdersError] = useState("");
  const [orderBusy, setOrderBusy] = useState("");
  // Submit ke baad bhi printing shuru hone tak school edit kar sakta hai
  const locked = Boolean(school) && (status === "printing" || status === "delivered");

  const current = students.find((student) => student.id === selectedId) ?? draft;
  const photoSrc = useMemo(() => resolvePhoto(current, photoFiles), [current, photoFiles]);
  const orderView = !school && activeOrder && selectedId ? activeOrder : null; // businessman customer ka card dekh raha hai
  const { W: CARD_WIDTH, H: CARD_HEIGHT } = sizeOf((orderView ? orderView.template.layout : layout).o);
  const horizontal = CARD_WIDTH > CARD_HEIGHT;
  const squareCorners = Boolean((orderView ? orderView.template.layout : layout).square);
  const raw = useMemo(() => toDetails(orderView ? orderView.common : shared, current), [orderView, shared, current]);
  // school ke naye (khaali) form mein preview ke liye placeholder dikhate hain; save/print mein nahi jaate
  const details = useMemo(() => {
    if (!school || selectedId) return raw;
    const out = { ...raw };
    (["school", "place", "name", "className", "father", "mother", "dob", "mobile", "address"] as const).forEach((k) => { if (!out[k]) out[k] = sample[k]; });
    return out;
  }, [raw, school, selectedId, sample]);
  const [background, setBackground] = useState<string | null>(initialOrder?.template.backgroundUrl ?? null);
  const [activeTplId, setActiveTplId] = useState<string | null>(null);
  const [editTpl, setEditTpl] = useState<{ id: string; name: string } | null>(null); // designer: jo saved template khula hai
  // Create Template se bana design ID card ke background ki tarah lagta hai
  const applyOrgTemplate = (t: Template) => {
    setBackground(t.background); setCommon({ logo: t.logo, signature: t.signature }); setLayout(t.layout); setStyle(t.style);
    setExtras(t.fields ?? []); setCommonCustom({});
    setActiveTplId(t.id); setSelectedId(null); setError("");
  };
  useTemplate((file) => {
    if (!school) setSelectedId(null); // template lagate hi design par wapas
    if (!file) setBackground(null);
    else void readImage(file).then(setBackground).catch(() => setError("Couldn't add the template."));
  });
  /* ---- Create Template: logo / image / text ko card par drag karke jagah set karna ---- */
  const designMode = Boolean(onSaveTemplate);
  const previewRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ left: 0, top: 0, s: 0 }); // card canvas ka screen par position aur scale
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  const [extras, setExtras] = useState<Extra[]>(initialOrder?.template.fields ?? []); // designer: fixed + input elements; school / send mode: sirf template ke input fields
  const [commonCustom, setCommonCustom] = useState<Record<string, string>>(initialOrder?.common.custom ?? {}); // "School (once)" fields ki values
  const [selEl, setSelEl] = useState<string | null>(null); // "logo" ya extra ki id
  const dragRef = useRef<{ id: string; mode: "move" | "resize" | "rotate"; sx: number; sy: number; x: number; y: number; w: number; h: number; r: number; bx?: number; by?: number; bw?: number; bh?: number; ccx?: number; ccy?: number; d0?: number; a0?: number; rot0?: number } | null>(null);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({}); // snap guide lines (card px)
  const [showGuides, setShowGuides] = useState(true); // safe margin dikhayein
  const [nameDialog, setNameDialog] = useState(false);
  const [bgWarn, setBgWarn] = useState(""); // background image ki quality warning
  const [tplName, setTplName] = useState("");
  const [editKey, setEditKey] = useState<PartKey | null>(null); // card par double-click se text edit
  const extraImgInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!designMode) return;
    const measure = () => {
      const c = canvasRef.current, p = previewRef.current;
      if (!c || !p) return;
      const r = c.getBoundingClientRect(), pr = p.getBoundingClientRect();
      const s = Math.min(r.width / CARD_WIDTH, r.height / CARD_HEIGHT); // canvas object-contain hai
      setView({ left: r.left - pr.left + (r.width - CARD_WIDTH * s) / 2, top: r.top - pr.top + (r.height - CARD_HEIGHT * s) / 2, s });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (previewRef.current) ro.observe(previewRef.current);
    const t = window.setTimeout(measure, 220); // zoom animation ke baad
    window.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.clearTimeout(t); window.removeEventListener("resize", measure); };
  }, [designMode, view3d, staticZoom, horizontal, CARD_WIDTH, CARD_HEIGHT]);

  useEffect(() => {
    if (!designMode) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const s = viewRef.current.s || 1;
      const dx = (e.clientX - d.sx) / s, dy = (e.clientY - d.sy) / s;
      if (d.id.startsWith("p:")) {
        const key = d.id.slice(2) as PartKey;
        let ndx = d.x + dx, ndy = d.y + dy;
        if (d.mode === "move") {
          // center aur safe margin par snap (Alt dabakar rakhne se snap band)
          const g: { x?: number; y?: number } = {};
          if (!e.altKey && d.bw !== undefined) {
            const T = 10, w = d.bw, h = d.bh ?? 0;
            const left = (d.bx ?? 0) + (ndx - d.x), top = (d.by ?? 0) + (ndy - d.y);
            for (const [a, b] of [[left + w / 2, CARD_WIDTH / 2], [left, SAFE_MARGIN], [left + w, CARD_WIDTH - SAFE_MARGIN]] as const) if (Math.abs(a - b) < T) { ndx += b - a; g.x = b; break; }
            for (const [a, b] of [[top + h / 2, CARD_HEIGHT / 2], [top, SAFE_MARGIN], [top + h, CARD_HEIGHT - SAFE_MARGIN]] as const) if (Math.abs(a - b) < T) { ndy += b - a; g.y = b; break; }
          }
          setGuides(g);
        }
        // corner handle: center se doori ke anupaat mein size; upar ka handle: angle (15 degree par snap, Alt = free)
        const ang = Math.atan2(e.clientY - (d.ccy ?? 0), e.clientX - (d.ccx ?? 0));
        let rot = ((((d.rot0 ?? 0) + ((ang - (d.a0 ?? 0)) * 180) / Math.PI + 540) % 360) + 360) % 360 - 180;
        if (!e.altKey) { const sn = Math.round(rot / 15) * 15; if (Math.abs(rot - sn) < 4) rot = sn; }
        rot = Math.round(rot);
        const ns = Math.round(clamp((d.r * Math.hypot(e.clientX - (d.ccx ?? 0), e.clientY - (d.ccy ?? 0))) / (d.d0 ?? 1), PART_SCALE[0], PART_SCALE[1]) * 100) / 100;
        setLayout((l) => {
          const cur: PartAdj = { dx: 0, dy: 0, s: 1, ...l.parts?.[key] };
          const next: PartAdj = d.mode === "move"
            ? { ...cur, dx: Math.round(clamp(ndx, -1000, 1000)), dy: Math.round(clamp(ndy, -1600, 1600)) }
            : d.mode === "rotate" ? { ...cur, rot } : { ...cur, s: ns };
          return { ...l, parts: { ...l.parts, [key]: next } };
        });
        return;
      }
      if (d.id === "logo") {
        setLayout((l) => d.mode === "move"
          ? { ...l, x: Math.round(clamp(d.x + dx, LAYOUT_LIMITS.x[0], (horizontal ? 1505 : LAYOUT_LIMITS.x[1]))), y: Math.round(clamp(d.y + dy, LAYOUT_LIMITS.y[0], LAYOUT_LIMITS.y[1])) }
          : { ...l, r: Math.round(clamp(d.r + (dx + dy) / 4, LAYOUT_LIMITS.r[0], LAYOUT_LIMITS.r[1])) });
        return;
      }
      setExtras((list) => list.map((it) => {
        if (it.id !== d.id) return it;
        if (d.mode === "move") return { ...it, x: Math.round(clamp(d.x + dx, -it.w + 40, CARD_WIDTH - 40)), y: Math.round(clamp(d.y + dy, -20, CARD_HEIGHT - 40)) };
        return it.type === "text" ? { ...it, w: Math.round(Math.max(80, d.w + dx)) } : { ...it, w: Math.round(Math.max(60, d.w + dx)), h: Math.round(Math.max(it.kind === "shape" ? 6 : 60, it.kind === "qr" ? d.w + dx : d.h + dy)) };
      }));
    };
    const up = () => { dragRef.current = null; setGuides({}); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [designMode]);

  const startDrag = (e: React.PointerEvent, id: string, mode: "move" | "resize" | "rotate") => {
    e.stopPropagation();
    e.preventDefault();
    setSelEl(id);
    if (id.startsWith("p:")) {
      const key = id.slice(2) as PartKey;
      const cur = layout.parts?.[key];
      if (cur?.locked) return; // lock hai: sirf select hoga
      const box = (e.currentTarget as HTMLElement).closest("[data-part]")?.getBoundingClientRect();
      const ccx = box ? box.left + box.width / 2 : e.clientX, ccy = box ? box.top + box.height / 2 : e.clientY;
      dragRef.current = { id, mode, ccx, ccy, d0: Math.max(1, Math.hypot(e.clientX - ccx, e.clientY - ccy)), a0: Math.atan2(e.clientY - ccy, e.clientX - ccx), rot0: cur?.rot ?? 0, sx: e.clientX, sy: e.clientY, x: cur?.dx ?? 0, y: cur?.dy ?? 0, w: Math.max(1, partBounds[key]?.w ?? 1), h: 0, r: cur?.s ?? 1, bx: partBounds[key]?.x, by: partBounds[key]?.y, bw: partBounds[key]?.w, bh: partBounds[key]?.h };
      return;
    }
    const ex = extras.find((x) => x.id === id);
    dragRef.current = { id, mode, sx: e.clientX, sy: e.clientY, x: id === "logo" ? layout.x : ex?.x ?? 0, y: id === "logo" ? layout.y : ex?.y ?? 0, w: ex?.w ?? 0, h: ex?.h ?? 0, r: layout.r };
  };
  const addExtra = (el: Omit<Extra, "id">) => {
    const id = Math.random().toString(36).slice(2, 9);
    setExtras((l) => [...l, { ...el, id, ...(el.input ? { input: { ...el.input, label: uniqueLabel(l, el.input.label) } } : {}) }]);
    setSelEl(id);
  };
  // "Add input field": card par "New field : ______" aata hai; label, type, kaun bharega, required right panel se set hota hai
  // Logo / signature card par laana aur chunna (blank card mein ye hidden hote hain). Upload customer ke form mein bhi milta hai.
  const addLogoElement = () => { setLayout((l) => ({ ...l, noLogo: false })); setSelEl("logo"); setNotice("Logo added. Drag to move, use the handle to resize."); };
  const addSignatureElement = () => { patchPart("signature", { hidden: false }); setSelEl("p:signature"); setNotice("Signature added. Drag to move."); };
  const addInputField = (kind: "text" | "photo") => (kind === "photo"
    ? addExtra({ type: "image", kind: "photo", x: 325, y: 445, w: 350, h: 430, radius: 0, src: PHOTO_PLACEHOLDER, input: { label: "New photo", kind: "photo", scope: "student" } })
    : addExtra({ type: "text", x: 90, y: 1100, w: 820, h: 0, text: "New field : ", size: 44, color: "#1b1d2e", bold: true, align: "left", input: { label: "New field", kind: "text", scope: "student" } }));
  const addExtraText = () => addExtra({ type: "text", x: 150, y: 700, w: 700, h: 0, text: "Your text", size: 70, color: "#1b1d2e", bold: true, align: "center" });
  const addExtraImage = async (file?: File) => {
    if (!file) return;
    try {
      const src = await readImage(file);
      const img = await loadImage(src);
      addExtra({ type: "image", x: 300, y: 600, w: 400, h: Math.round((400 * img.height) / img.width), src, radius: 0 });
      setError("");
    } catch { setError("Couldn't add the image."); }
  };
  // solid rang ki 1 image = shape; save/print mein image ki tarah hi chalta hai
  const solid = (color: string) => {
    const c = document.createElement("canvas");
    c.width = c.height = 8;
    const x = c.getContext("2d")!;
    x.fillStyle = color;
    x.fillRect(0, 0, 8, 8);
    return c.toDataURL("image/png");
  };
  const addShape = (x: number, y: number, w: number, h: number, radius = 0) => addExtra({ type: "image", kind: "shape", x, y, w, h, radius, color: "#5e19ff", src: solid("#5e19ff") });
  const qrImage = (text: string) => QRCode.toDataURL(text || " ", { margin: 1, width: 500 });
  const addQr = async () => {
    const text = [shared.school, "ID Card"].filter(Boolean).join(" - ");
    addExtra({ type: "image", kind: "qr", x: 390, y: 700, w: 220, h: 220, radius: 0, text, src: await qrImage(text) });
  };
  const changeQr = (id: string, text: string) => {
    patchExtra(id, { text });
    qrImage(text).then((src) => setExtras((l) => l.map((e) => (e.id === id && e.text === text ? { ...e, src } : e)))).catch(() => setError("Text is too long for a QR code."));
  };
  const duplicateExtra = (el: Extra) => addExtra({ ...el, x: el.x + 30, y: el.y + 30 });
  const patchExtra = (id: string, p: Partial<Extra>) => setExtras((l) => l.map((e) => (e.id === id ? { ...e, ...p } : e)));
  const removeExtra = (id: string) => { setExtras((l) => l.filter((e) => e.id !== id)); setSelEl(null); };
  const extraFront = (id: string) => setExtras((l) => { const it = l.find((e) => e.id === id); return it ? [...l.filter((e) => e.id !== id), it] : l; });
  const selExtra = extras.find((e) => e.id === selEl) ?? null;
  const selPartKey = selEl?.startsWith("p:") ? (selEl.slice(2) as PartKey) : null;
  const patchPart = (key: PartKey, p: Partial<PartAdj>) => setLayout((l) => ({ ...l, parts: { ...l.parts, [key]: { dx: 0, dy: 0, s: 1, ...l.parts?.[key], ...p } } }));
  const nudgePart = (key: PartKey, ax: number, ay: number) => setLayout((l) => {
    const cur: PartAdj = { dx: 0, dy: 0, s: 1, ...l.parts?.[key] };
    return { ...l, parts: { ...l.parts, [key]: { ...cur, dx: cur.dx + ax, dy: cur.dy + ay } } };
  });
  /* ---- undo / redo, autosave draft, keyboard shortcuts ---- */
  const histRef = useRef<{ stack: Snap[]; idx: number; saved: number; latest?: Snap }>({ stack: [], idx: -1, saved: 0 });
  const [hist, setHist] = useState({ undo: false, redo: false });
  // har organization type ka apna draft
  const draftKey = `${DRAFT_KEY}:${sectorProp ?? ""}`;
  const [savedDraft, setSavedDraft] = useState<Snap | null>(() => {
    if (!onSaveTemplate) return null;
    try {
      // purana (common) draft ho to use is type ke naam par le aate hain
      const old = localStorage.getItem(DRAFT_KEY);
      if (old && !localStorage.getItem(draftKey)) { localStorage.removeItem(DRAFT_KEY); localStorage.setItem(draftKey, old); }
      const d = JSON.parse(localStorage.getItem(draftKey) ?? "null") as Snap | null;
      return d && typeof d.layout?.x === "number" && Array.isArray(d.extras) && d.style && d.shared ? d : null;
    } catch { return null; }
  });
  const applySnap = (sn: Snap) => { setLayout(sn.layout); setStyle(sn.style); setExtras(sn.extras); setShared(sn.shared); setBackground(sn.background); setCommon(sn.common); setSelEl(null); };
  const editSavedTemplate = (t: Template) => {
    if (isDirty() && !window.confirm("Discard unsaved changes and open this template?")) return;
    applySnap({
      layout: t.layout,
      style: t.style,
      extras: t.draft?.extras ?? t.fields ?? [],
      shared: t.draft?.shared ?? shared,
      background: t.draft?.background !== undefined ? t.draft.background : t.background,
      common: { logo: t.logo, signature: t.signature },
    });
    setEditTpl({ id: t.id, name: t.name });
    setTplName(t.name);
    setError("");
    setNotice(`"${t.name}" opened. Saving with the same name updates it.`);
  };
  const undo = () => {
    const h = histRef.current;
    if (h.idx < 0) return;
    const top = h.stack[h.idx];
    if (h.latest && !sameSnap(top, h.latest)) { applySnap(top); return; } // abhi ke un-committed badlav wapas
    if (h.idx > 0) { h.idx -= 1; applySnap(h.stack[h.idx]); setHist({ undo: h.idx > 0, redo: true }); }
  };
  const redo = () => {
    const h = histRef.current;
    if (h.idx < h.stack.length - 1) { h.idx += 1; applySnap(h.stack[h.idx]); setHist({ undo: true, redo: h.idx < h.stack.length - 1 }); }
  };
  const isDirty = () => { const h = histRef.current; return h.idx >= 0 && (h.idx !== h.saved || Boolean(h.latest && !sameSnap(h.stack[h.idx], h.latest))); };

  useEffect(() => {
    if (!designMode) return;
    const h = histRef.current;
    const cur: Snap = { layout, style, extras, shared, background, common };
    h.latest = cur;
    if (h.idx < 0) { h.stack = [cur]; h.idx = 0; return; }
    if (sameSnap(h.stack[h.idx], cur)) return;
    const t = window.setTimeout(() => {
      if (sameSnap(h.stack[h.idx], cur)) return;
      const next = [...h.stack.slice(0, h.idx + 1), cur];
      const cut = Math.max(0, next.length - 80);
      h.stack = next.slice(cut); h.saved -= cut; h.idx = h.stack.length - 1;
      setHist({ undo: h.idx > 0, redo: false });
    }, 350);
    return () => window.clearTimeout(t);
  }, [designMode, layout, style, extras, shared, background, common]);

  // refresh ke baad pichhla design apne aap wapas
  useEffect(() => {
    if (!savedDraft) return;
    const t = window.setTimeout(() => { applySnap(savedDraft); setSavedDraft(null); }, 0);
    return () => window.clearTimeout(t);
  });

  // autosave ke turant baad refresh ho jaye to aakhri badlav bhi save ho
  useEffect(() => {
    if (!designMode || savedDraft) return;
    const flush = () => {
      const h = histRef.current;
      if (!h.latest || sameSnap(h.stack[0], h.latest)) return;
      try { localStorage.setItem(draftKey, JSON.stringify(h.latest)); } catch { /* storage full */ }
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [designMode, savedDraft, draftKey]);

  // autosave draft (sirf jab badlav ho aur restore ka sawal pending na ho)
  useEffect(() => {
    if (!designMode || savedDraft) return;
    const h = histRef.current;
    if (h.idx < 0 || sameSnap(h.stack[0], { layout, style, extras, shared, background, common })) return;
    const t = window.setTimeout(() => {
      try { localStorage.setItem(draftKey, JSON.stringify({ layout, style, extras, shared, background, common })); } catch { setError("Design too large to auto-save. Use Save template."); }
    }, 900);
    return () => window.clearTimeout(t);
  }, [designMode, savedDraft, draftKey, layout, style, extras, shared, background, common]);

  const isDirtyRef = useRef(isDirty);
  useEffect(() => { isDirtyRef.current = isDirty; });

  useEffect(() => {
    if (!designMode) return;
    const warn = (e: BeforeUnloadEvent) => { if (isDirtyRef.current()) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [designMode]);

  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keyRef.current = (e) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
      if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && k === "y") { e.preventDefault(); redo(); return; }
      if (e.key === "Escape") { setSelEl(null); return; }
      if (!selEl) return;
      const step = e.shiftKey ? 10 : 1;
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const mv = arrows[e.key];
      if (mv) {
        e.preventDefault();
        if (selPartKey) { if (!layout.parts?.[selPartKey]?.locked) nudgePart(selPartKey, mv[0], mv[1]); }
        else if (selEl === "logo") setLayout((l) => ({ ...l, x: Math.round(clamp(l.x + mv[0], LAYOUT_LIMITS.x[0], (horizontal ? 1505 : LAYOUT_LIMITS.x[1]))), y: Math.round(clamp(l.y + mv[1], LAYOUT_LIMITS.y[0], LAYOUT_LIMITS.y[1])) }));
        else if (selExtra) patchExtra(selExtra.id, { x: selExtra.x + mv[0], y: selExtra.y + mv[1] });
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        if (selPartKey) { if (!layout.parts?.[selPartKey]?.locked) patchPart(selPartKey, { hidden: true }); }
        else if (selExtra) removeExtra(selExtra.id);
        return;
      }
      if (mod && k === "d" && selExtra) {
        e.preventDefault();
        const copy: Partial<Extra> = { ...selExtra };
        delete copy.id;
        addExtra({ ...(copy as Omit<Extra, "id">), x: selExtra.x + 30, y: selExtra.y + 30 });
      }
    };
  });
  useEffect(() => {
    if (!designMode) return;
    const fn = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [designMode]);

  const resetPart = (key: PartKey) => setLayout((l) => { const rest = { ...l.parts }; delete rest[key]; return { ...l, parts: rest }; });

  const images = useMemo<CardImages>(() => (orderView
    ? { background: orderView.template.backgroundUrl, photo: photoSrc, logo: orderView.common.logoUrl ?? orderView.template.logoUrl, signature: resolveSignature(current, sigFiles) ?? orderView.common.signatureUrl ?? orderView.template.signatureUrl }
    : { background, photo: photoSrc, logo: common.logo, signature: resolveSignature(current, sigFiles) ?? common.signature }),
  [orderView, background, photoSrc, common, current, sigFiles]);
  const viewStyle = orderView ? orderView.template.style ?? DEFAULT_STYLE : style;

  /* ---- customer input fields: template ki list se form aur card dono bante hain (designer mein overlay alag dikhta hai) ---- */
  const viewFields = useMemo(() => (designMode ? [] : orderView ? orderView.template.fields ?? [] : inputsOf(extras)), [designMode, orderView, extras]);
  const viewLayout = useMemo(() => (orderView ? orderView.template.layout : hideReplacedParts({ ...layout, sector }, viewFields)), [orderView, layout, sector, viewFields]);
  const studentFields = useMemo(() => viewFields.filter((f) => f.input?.scope !== "school"), [viewFields]);
  const schoolFields = useMemo(() => viewFields.filter((f) => f.input?.scope === "school"), [viewFields]);
  const fieldValues = useMemo(() => ({ ...(orderView ? orderView.common.custom : commonCustom), ...current.custom }), [orderView, commonCustom, current]);
  const [fieldImages, setFieldImages] = useState<Record<string, HTMLImageElement>>({});
  useEffect(() => {
    let off = false;
    const photoFields = viewFields.filter((f) => f.input?.kind === "photo");
    void Promise.all(photoFields.map(async (f) => {
      const source = f.input?.scope === "school" ? fieldValues[f.id] : resolveCustomPhoto(fieldValues[f.id], photoFiles);
      if (!source) return null;
      try { return [f.id, await loadImage(source)] as const; } catch { return null; }
    })).then((list) => { if (!off) setFieldImages(Object.fromEntries(list.filter((x): x is readonly [string, HTMLImageElement] => Boolean(x)))); });
    return () => { off = true; };
  }, [viewFields, fieldValues, photoFiles]);
  const partBounds: PartBounds = designMode ? computeBounds(details, loadedImages, viewLayout, viewStyle) : {};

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
    const CARD_W = horizontal ? 2.15 * (1585 / 1000) : 2.15;
    const CARD_H = CARD_W * (CARD_HEIGHT / CARD_WIDTH);
    const CARD_D = 0.09;
    const corner = squareCorners ? 0 : (70 / CARD_WIDTH) * CARD_W;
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
      if (!view3dRef.current) return; // static mode: 3D render nahi (GPU bachta hai)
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
  }, [horizontal, squareCorners, CARD_WIDTH, CARD_HEIGHT]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) {
      setError("Could not draw the ID card preview.");
      return;
    }
    drawCard(context, details, loadedImages, false, viewLayout, viewStyle);
    if (viewFields.length) drawFields(context, viewFields, fieldValues, fieldImages, { placeholder: Boolean(school) && !selectedId });
    if (textureRef.current) textureRef.current.needsUpdate = true;
  }, [details, images, loadedImages, viewLayout, viewStyle, viewFields, fieldValues, fieldImages, school, selectedId]);

  // businessman: orders ki list (aur khula hua order) har 30 second mein refresh hoti hai
  useEffect(() => {
    if (school) return;
    let cancelled = false;
    const run = () => {
      fetchOrders()
        .then((d) => { if (!cancelled) { setOrderList(d.orders); setOrdersError(""); } })
        .catch((reason: unknown) => { if (!cancelled) setOrdersError(messageOf(reason, "Couldn't load orders.")); });
      const openId = activeIdRef.current;
      if (openId) {
        fetchOrder(openId)
          .then((d) => { if (!cancelled && activeIdRef.current === openId) { setActiveOrder(d.order); setStudents(d.order.students.map(toLocalStudent)); } })
          .catch(() => undefined);
      }
    };
    run();
    const timer = window.setInterval(run, 30_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [school, ordersTick]);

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
      // signature ki photo se kagaz ka background hata dete hain
      const source = key === "signature" ? await cleanSignature(await readImage(file)) : await readImage(file);
      if (school && key !== "photo") {
        if (key === "background") return;
        const { url } = await schoolApi(school.token).setImage(key, await logoForUpload(source));
        setCommon((currentCommon) => ({ ...currentCommon, [key]: url }));
        setNotice(key === "logo" ? "Logo saved." : "Signature saved.");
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
      const zipped = /\.zip$/i.test(file.name) ? await readImportZip(file) : null;
      const workbook = XLSX.read(zipped ? zipped.data : await file.arrayBuffer(), { type: "array", cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false, dateNF: "dd/mm/yyyy" });
      const parsed = parseRows(rows, studentFields);
      if (!parsed.students.length) {
        setNotice("");
        setError("No students found. The first row needs a 'Name' column.");
        return;
      }
      const files = { ...photoFiles, ...zipped?.photos };
      if (zipped) setPhotoFiles(files);
      const missing = zipped
        ? parsed.students.filter((s) =>
            (s.photoKey && !resolvePhoto(s, files)) ||
            studentFields.some((f) => f.input?.kind === "photo" && s.custom[f.id] && !resolveCustomPhoto(s.custom[f.id], files)))
        : [];
      setStudents((list) => [...list, ...parsed.students]);
      setShared((currentShared) => ({ ...currentShared, ...parsed.shared }));
      setSelectedId(parsed.students[0].id);
      setError("");
      setNotice(`${parsed.students.length} students imported.${missing.length ? ` Missing photos: ${missing.map((s) => s.name).join(", ")}` : ""}`);
    } catch (reason) {
      console.error("Could not read the Excel file.", reason);
      setNotice("");
      setError("Couldn't read the file. Use .zip, .xlsx, .xls or .csv.");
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
      setNotice(`${files.length} photos added.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load the photos.");
    }
  };

  const downloadTemplate = () => {
    const manual = viewFields.length > 0;
    const withName = builtInShown("name", viewLayout, manual);
    const keys = (["className", "father", "mother", "dob", "mobile", "address"] as const).filter((k) => builtInShown(k, viewLayout, manual));
    const withPhoto = !manual || !viewLayout.parts?.photo?.hidden;
    const headings = [...(withName ? ["Name"] : []), ...keys.map((k) => labels[k]), ...(withPhoto ? ["Photo"] : []), ...studentFields.map((f) => f.input?.label ?? "")];
    const example = [...(withName ? ["Rahul Sharma"] : []), ...keys.map((k) => sample[k]), ...(withPhoto ? ["rahul.jpg"] : []), ...studentFields.map((f) => (f.input?.kind === "photo" ? "photo2.jpg" : f.input?.sample || (manual ? "Sample" : "")))];
    const book = XLSX.utils.book_new();
    // pehli sheet hi import hoti hai, isliye example doosri sheet mein hai
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headings]), "Students");
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headings, example]), "Example");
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

  /* ---------------- printer: customer orders (Students tab) ---------------- */
  const openOrder = async (id: string) => {
    activeIdRef.current = id;
    setSelectedId(null);
    setNotice("");
    if (!id) { setActiveOrder(null); setStudents([]); return; }
    setOrderBusy("open");
    try {
      const { order } = await fetchOrder(id);
      setActiveOrder(order);
      setStudents(order.students.map(toLocalStudent));
      setOrdersError("");
    } catch (reason) {
      setOrdersError(messageOf(reason, "Couldn't open the order."));
    } finally {
      setOrderBusy("");
    }
  };

  const setOrderStatus = async (next: OrderStatus) => {
    if (!activeOrder) return;
    setOrderBusy("status");
    try {
      await updateStatus(activeOrder.id, next);
      setActiveOrder({ ...activeOrder, status: next });
      setOrderList((list) => list.map((o) => (o.id === activeOrder.id ? { ...o, status: next } : o)));
      setError("");
      setNotice(`Status updated: ${STATUS_LABEL[next]}.`);
    } catch (reason) {
      setNotice("");
      setError(messageOf(reason, "Couldn't update the status."));
    } finally {
      setOrderBusy("");
    }
  };

  const printOrder = async (only?: string[]) => {
    if (!activeOrder) return;
    setOrderBusy("pdf");
    setNotice("");
    try {
      const missing = await buildOrderPdf(activeOrder, only);
      setError("");
      setNotice(`PDF ready (${only?.length ?? activeOrder.students.length} cards).${missing ? ` ${missing} cards have no photo.` : ""}`);
    } catch (reason) {
      setError(messageOf(reason, "Couldn't create the PDF."));
    } finally {
      setOrderBusy("");
    }
  };

  const setOrientation = (o?: "h") => {
    if (o === layout.o) return;
    setLayout((l) => ({ ...(o === "h" ? DEFAULT_LAYOUT_H : DEFAULT_LAYOUT), sector: l.sector, square: l.square, noLogo: l.noLogo, fixedSchool: l.fixedSchool, parts: l.noLogo ? BLANK.parts : undefined }));
    const size = sizeOf(o);
    setExtras((list) => list.map((e) => ({ ...e, w: Math.min(e.w, size.W), x: Math.min(e.x, size.W - 40), y: Math.min(e.y, size.H - 40) })));
  };
  const applyStarter = (d: Starter) => {
    setStyle({ ...DEFAULT_STYLE, ...d.style });
    setLayout((l) => ({ ...l, parts: d.parts, noLogo: d.noLogo }));
    if (d.id === "blank") { setBackground(null); setExtras([]); setEditTpl(null); setTplName(""); }
    setSelEl(null);
    setNotice(`${d.name} design applied.`);
  };
  const updateStyle = <K extends keyof CardStyle>(key: K, value: CardStyle[K]) => setStyle((current) => ({ ...current, [key]: value }));

  /* ---------------- printer: template save / send ---------------- */
  // Create Template: design organization type ke templates me save hota hai (name + chhota preview ke saath)
  const saveOrgTemplate = async (name: string) => {
    setBusy(true);
    try {
      const fixed = fixedOf(extras);
      // input fields ke labels Excel columns bante hain: khali ya repeat label ko rokne ke bajaye apne aap number de dete hain
      const taken = new Set<string>();
      const fields = inputsOf(extras).map((f) => {
        const base = f.input!.label.trim() || "Field";
        let label = base;
        for (let n = 2; !normKey(label) || taken.has(normKey(label)); n += 1) label = `${base} ${n}`;
        taken.add(normKey(label));
        return { ...f, input: { ...f.input!, label } };
      });
      let thumb = "";
      const src = canvasRef.current;
      const tc = document.createElement("canvas");
      tc.width = Math.min(640, CARD_WIDTH); tc.height = Math.round((tc.width * CARD_HEIGHT) / CARD_WIDTH);
      const tx = tc.getContext("2d");
      if (src && tx) {
        tx.drawImage(src, 0, 0, tc.width, tc.height);
        if (extras.length) { tx.save(); tx.scale(tc.width / CARD_WIDTH, tc.width / CARD_WIDTH); await drawExtras(tx, fixed); drawFields(tx, fields, {}, {}, { placeholder: true }); tx.restore(); }
        thumb = tc.toDataURL("image/jpeg", 0.85);
      }
      // extras (image/text) background me bake hote hain; student ka data editor baad me upar draw karta hai
      let base = background;
      if (fixed.length && !base) {
        const plain = document.createElement("canvas");
        plain.width = CARD_WIDTH; plain.height = CARD_HEIGHT;
        const px = plain.getContext("2d");
        if (px) { drawCard(px, details, {}, true, { ...layout, noLogo: true, parts: BLANK.parts }, style); base = plain.toDataURL("image/jpeg", 0.92); }
      }
      const finalBackground = fixed.length ? await bakeBackground({ base, extras: fixed, style, width: CARD_WIDTH, height: CARD_HEIGHT }) : background;
      const id = editTpl && editTpl.name === name ? editTpl.id : Math.random().toString(36).slice(2, 10);
      const draft = {
        extras: extras.map((e) => fields.find((f) => f.id === e.id) ?? e),
        shared,
        // fixed elements na hon to background upar wala hi hai, dobara store nahi karte
        background: fixed.length ? (background ? await backgroundForUpload(background, horizontal) : null) : undefined,
      };
      const ok = onSaveTemplate?.({
        id, draft, name, thumb, createdAt: Date.now(), layout: { ...layout, sector }, style, fields,
        background: finalBackground ? await backgroundForUpload(finalBackground, horizontal) : null,
        logo: common.logo ? await logoForUpload(common.logo) : null,
        signature: common.signature ? await logoForUpload(common.signature) : null,
      });
      if (ok) setEditTpl({ id, name });
      if (ok) { histRef.current.saved = histRef.current.idx; try { localStorage.removeItem(draftKey); } catch { /* ignore */ } setError(""); setNotice(`"${name}" template saved.`); }
      else { setNotice(""); setError("Couldn't save the template. Browser storage may be full."); }
    } catch (reason) {
      console.error("Could not save the template.", reason);
      setNotice(""); setError("Couldn't save the template.");
    } finally {
      setBusy(false);
    }
  };

  const saveTemplate = async () => {
    if (onSaveTemplate) { setTplName((n) => n || `Template ${new Date().toLocaleDateString()}`); setNameDialog(true); return; }
    setBusy(true);
    try {
      const data = {
        background: background ? await backgroundForUpload(background, horizontal) : null,
        logo: common.logo ? await logoForUpload(common.logo) : null,
        signature: common.signature ? await logoForUpload(common.signature) : null,
        layout, shared, style,
      };
      localStorage.setItem(TEMPLATE_KEY, JSON.stringify(data));
      setHasSavedTemplate(true);
      setError("");
      setNotice("Template saved.");
    } catch (reason) {
      console.error("Could not save the template.", reason);
      setNotice("");
      setError("Couldn't save the template. Browser storage may be full.");
    } finally {
      setBusy(false);
    }
  };

  const loadSavedTemplate = () => {
    try {
      const data = JSON.parse(localStorage.getItem(TEMPLATE_KEY) ?? "null") as { background: string | null; logo: string | null; signature: string | null; layout: LogoLayout; shared: Shared; style?: CardStyle } | null;
      if (!data) return;
      setBackground(data.background);
      setCommon({ logo: data.logo, signature: data.signature });
      setLayout(data.layout ?? DEFAULT_LAYOUT);
      setShared(data.shared ?? shared);
      setStyle(data.style ?? DEFAULT_STYLE);
      setError("");
      setNotice("Template loaded.");
    } catch {
      setError("Couldn't read the saved template.");
    }
  };

  const buildOrderPayload = async (label: string) => ({
    label,
    background: background ? await backgroundForUpload(background, horizontal) : null,
    logo: common.logo ? await logoForUpload(common.logo) : null,
    signature: common.signature ? await logoForUpload(common.signature) : null,
    layout: hideReplacedParts({ ...layout, sector }, inputsOf(extras)), shared, style,
    fields: inputsOf(extras), // input fields background mein nahi judte, alag list mein order ke saath jaate hain
  });

  /* ---------------- customer input fields: form ke handlers ---------------- */
  const setCustomValue = (f: Extra, value: string) => {
    if (f.input?.scope === "school") { setCommonCustom((c) => ({ ...c, [f.id]: value })); return; }
    if (selectedId) setStudents((list) => list.map((s) => (s.id === selectedId ? { ...s, custom: { ...s.custom, [f.id]: value }, saved: false } : s)));
    else setDraft((d) => ({ ...d, custom: { ...d.custom, [f.id]: value } }));
  };
  const chooseCustomPhoto = async (f: Extra, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const source = await readImage(file);
      if (f.input?.scope === "school" && school) {
        // school ki ek-baar wali photo turant server par jaati hai
        const { value } = await schoolApi(school.token).setCustom(f.id, await photoForUpload(source));
        setCommonCustom((c) => ({ ...c, [f.id]: value }));
        setNotice(`${f.input.label} saved.`);
      } else setCustomValue(f, source);
      setError("");
    } catch (reason) {
      setError(messageOf(reason, "Couldn't add the image."));
    }
  };
  const missingField = (student: Student) => studentFields.find((f) => f.input?.required && !(f.input.kind === "photo" ? resolveCustomPhoto(student.custom[f.id], photoFiles) : (student.custom[f.id] ?? "").trim()));
  const customInput = (f: Extra) => {
    const spec = f.input;
    if (!spec) return null;
    const value = spec.scope === "school" ? commonCustom[f.id] ?? "" : current.custom[f.id] ?? "";
    const title = <>{spec.label}{spec.required && <span className="text-red-400"> *</span>}</>;
    if (spec.kind === "photo") {
      const has = Boolean(spec.scope === "school" ? value : resolveCustomPhoto(value, photoFiles));
      return (
        <label key={f.id} className="flex min-w-0 cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2.5 text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff]">
          <span className="min-w-0 truncate">{title}</span>
          <span className="flex shrink-0 items-center gap-1 text-[#c9a8ff]"><ImagePlus aria-hidden="true" className="size-4" />{has ? "Added" : "Add"}</span>
          <input type="file" accept="image/*" disabled={locked} className="sr-only" onChange={(event) => void chooseCustomPhoto(f, event)} />
        </label>
      );
    }
    return (
      <label key={f.id} className="min-w-0 text-[11px] font-medium text-[#aeb0c4]">
        {title}
        <input value={value} placeholder={spec.sample} disabled={locked} onChange={(event) => setCustomValue(f, event.target.value)} className={`${fieldClass} mt-1 disabled:opacity-60`} />
      </label>
    );
  };

  /* ---------------- school: students save / submit ---------------- */
  const persistStudent = async (student: Student) => {
    const id = student.id || newId();
    const source = resolvePhoto(student, photoFiles);
    const photo = source && source.startsWith("data:") ? await photoForUpload(source) : null;
    // input fields: text seedha jaata hai, photo compress hokar alag; "School (once)" text fields shared ke saath
    const custom: Record<string, string> = {};
    const customPhotos: Record<string, string> = {};
    for (const f of studentFields) {
      const value = student.custom[f.id];
      if (f.input?.kind === "photo") {
        const src = resolveCustomPhoto(value, photoFiles);
        if (src && src.startsWith("data:")) customPhotos[f.id] = await photoForUpload(src);
      } else if (value) custom[f.id] = value;
    }
    const commonText = Object.fromEntries(schoolFields.filter((f) => f.input?.kind === "text").map((f) => [f.id, commonCustom[f.id] ?? ""]));
    const { student: stored } = await schoolApi(school!.token).saveStudent({
      id, name: student.name, className: student.className, father: student.father, mother: student.mother,
      dob: student.dob, mobile: student.mobile, address: student.address, custom,
    }, photo, shared, customPhotos, commonText);
    return toLocalStudent(stored);
  };

  const saveCurrent = async () => {
    if (!school || locked || saving) return;
    const found = selectedId ? students.find((student) => student.id === selectedId) : draft;
    if (!found) return;
    const manual = viewFields.length > 0;
    const target = builtInShown("name", viewLayout, manual) ? found : { ...found, name: nameFromFields(found.custom, studentFields) || found.name || `Student ${students.length + 1}` };
    if (!target.name.trim()) { setNotice(""); setError("Student name is required."); return; }
    if ((builtInShown("school", viewLayout, manual) && !shared.school.trim()) || (builtInShown("place", viewLayout, manual) && !shared.place.trim())) { setNotice(""); setError("Enter the school name and city first."); return; }
    const lacking = missingField(target) ?? schoolFields.find((f) => f.input?.required && !commonCustom[f.id]);
    if (lacking) { setNotice(""); setError(`${lacking.input?.label} is required.`); return; }
    setSaving(true);
    setError("");
    try {
      const saved = await persistStudent(target);
      setStudents((list) => (selectedId ? list.map((student) => (student.id === selectedId ? saved : student)) : [...list, saved]));
      setSelectedId(saved.id); // save ke baad details dikhti rehti hain, edit karna ho to seedha badlein
      setNotice(`${saved.name} saved.`);
    } catch (reason) {
      setNotice("");
      setError(messageOf(reason, "Couldn't save."));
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
      setNotice(`${done} students saved.`);
      return true;
    } catch (reason) {
      setNotice("");
      setError(`${done} saved, then stopped: ${messageOf(reason, "Couldn't save.")}`);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const removeCurrent = async () => {
    const target = students.find((student) => student.id === selectedId);
    if (!school || locked || !target || !window.confirm(`${target.name} — delete this student?`)) return;
    setSaving(true);
    try {
      if (target.saved) await schoolApi(school.token).deleteStudent(target.id);
      setStudents((list) => list.filter((student) => student.id !== target.id));
      setSelectedId(null);
      setNotice("Student deleted.");
      setError("");
    } catch (reason) {
      setError(messageOf(reason, "Couldn't delete."));
    } finally {
      setSaving(false);
    }
  };

  // Customer (school) ek common link banata hai jo sabhi students ko bhejta hai (/j/<token>)
  const shareStudentLink = async () => {
    if (!school) return;
    try {
      const { path } = await schoolApi(school.token).studentLink();
      const full = `${window.location.origin}${path}`;
      try { await navigator.clipboard.writeText(full); } catch { window.prompt("Copy this link:", full); }
      setError("");
      setNotice(`Student link copied: ${full}`);
    } catch (reason) {
      setError(messageOf(reason, "Couldn't create the link."));
    }
  };

  const submitAll = async () => {
    if (!school || locked || saving) return;
    if (!selectedId && (draft.name.trim() || nameFromFields(draft.custom, studentFields))) { setNotice(""); setError("The student in the form isn't saved. Click 'Save student' first."); return; }
    if ((builtInShown("school", viewLayout, viewFields.length > 0) && !shared.school.trim()) || (builtInShown("place", viewLayout, viewFields.length > 0) && !shared.place.trim())) { setNotice(""); setError("School name and city are required."); return; }
    const lackingSchool = schoolFields.find((f) => f.input?.required && !commonCustom[f.id]);
    if (lackingSchool) { setNotice(""); setError(`${lackingSchool.input?.label} is required.`); return; }
    const lackingStudent = students.map((s) => ({ s, f: missingField(s) })).find((x) => x.f);
    if (lackingStudent) { setNotice(""); setSelectedId(lackingStudent.s.id); setError(`${lackingStudent.s.name}: ${lackingStudent.f?.input?.label} is required.`); return; }
    if (!students.length) { setNotice(""); setError("Add at least one student."); return; }
    if (!window.confirm(`${students.length} students will be sent to the printer. No changes once printing starts. Continue?`)) return;
    if (!(await saveAll())) return;
    setSaving(true);
    try {
      await schoolApi(school.token).submit();
      setStatus("submitted");
      setSelectedId((id) => id ?? students[0]?.id ?? null);
      setError("");
      setNotice("Sent to the printer.");
    } catch (reason) {
      setError(messageOf(reason, "Couldn't submit."));
    } finally {
      setSaving(false);
    }
  };

  const resetAll = () => {
    setEditTpl(null);
    setTplName("");
    setShared({ school: initialDetails.school, place: initialDetails.place, session: initialDetails.session });
    setDraft(school ? blankSchoolStudent() : blankStudent());
    setStudents([]);
    setSelectedId(null);
    setSearch("");
    setCommon({ logo: null, signature: null });
    setStyle(DEFAULT_STYLE);
    setLayout((l) => ({ ...(horizontal ? DEFAULT_LAYOUT_H : DEFAULT_LAYOUT), square: l.square }));
    setBackground(null);
    setPhotoFiles({});
    setSigFiles({});
    setError("");
    setNotice("");
  };

  const fieldClass = "w-full rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-sm text-[#f1f0fa] outline-none focus:border-[#8d4bff]";
  const sectionTitle = "mb-2 mt-5 text-[11px] font-semibold uppercase tracking-[.12em] text-[#9a9a90]";
  const headerButton = "flex cursor-pointer items-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-xs font-semibold text-[#ececf7] hover:bg-[#24263a] sm:text-sm";

  const studio = Boolean(onSaveTemplate);
  const partProps = <>
{selPartKey && (() => {
                        const key = selPartKey;
                        const adj = layout.parts?.[key];
                        const field = PART_FIELD[key];
                        const hidden = Boolean(adj?.hidden);
                        const isText = key !== "photo";
                        return (
                          <div className="mb-3 space-y-2.5 rounded-xl border border-[#34364a] bg-[#171927] p-3">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[11px] font-bold text-[#f1f0fa]">{labelOf(key)}</p>
                              <div className="flex gap-1.5">
                                <button type="button" onClick={() => patchPart(key, { locked: !adj?.locked })} className="flex items-center gap-1 rounded-lg border border-[#34364a] bg-[#10121f] px-2 py-1 text-[11px] font-semibold text-[#d8d9eb] hover:bg-[#24263a]">{adj?.locked ? <Lock aria-hidden="true" className="size-3.5" /> : <Unlock aria-hidden="true" className="size-3.5" />}{adj?.locked ? "Unlock" : "Lock"}</button>
                                <button type="button" onClick={() => patchPart(key, { hidden: !hidden })} className="flex items-center gap-1 rounded-lg border border-[#34364a] bg-[#10121f] px-2 py-1 text-[11px] font-semibold text-[#d8d9eb] hover:bg-[#24263a]">{hidden ? <Eye aria-hidden="true" className="size-3.5" /> : <EyeOff aria-hidden="true" className="size-3.5" />}{hidden ? "Show" : "Hide"}</button>
                                <button type="button" onClick={() => resetPart(key)} className="flex items-center gap-1 rounded-lg border border-[#34364a] bg-[#10121f] px-2 py-1 text-[11px] font-semibold text-[#d8d9eb] hover:bg-[#24263a]"><RotateCcw aria-hidden="true" className="size-3.5" /> Reset</button>
                              </div>
                            </div>
                            {field && (
                              <label className="block text-[11px] font-medium text-[#aeb0c4]">Text
                                <input value={raw[field]} placeholder={sample[field]} onChange={(event) => updateDetail(field, event.target.value)} className={`${fieldClass} mt-1`} />
                                {field !== "school" && field !== "place" && field !== "session" && <span className="mt-1 block text-[10px] font-normal text-[#9699af]">Sample text.</span>}
                              </label>
                            )}
                            <label className="block text-[11px] font-medium text-[#aeb0c4]">Size ({Math.round((adj?.s ?? 1) * 100)}%)
                              <input type="range" min={Math.round(PART_SCALE[0] * 100)} max={Math.round(PART_SCALE[1] * 100)} value={Math.round((adj?.s ?? 1) * 100)} onChange={(event) => patchPart(key, { s: Number(event.target.value) / 100 })} className="mt-1 w-full accent-[#8d4bff]" />
                            </label>
                            <label className="block text-[11px] font-medium text-[#aeb0c4]">Rotate ({adj?.rot ?? 0}°)
                              <input type="range" min={-180} max={180} step={1} value={adj?.rot ?? 0} onChange={(event) => patchPart(key, { rot: Number(event.target.value) })} className="mt-1 w-full accent-[#8d4bff]" />
                            </label>
                            {key === "photo" && (
                              <div>
                                <p className="mb-1 text-[11px] font-medium text-[#aeb0c4]">Photo shape</p>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {([["Square", 0], ["Rounded", undefined], ["Round", 100]] as const).map(([label, value]) => (
                                    <ToggleButton key={label} active={adj?.radius === value} onClick={() => patchPart(key, { radius: value })}>{label}</ToggleButton>
                                  ))}
                                </div>
                              </div>
                            )}
                            {(() => { const b = partBounds[key]; const moved = Boolean(adj && (adj.dx || adj.dy || adj.s !== 1)); return b && moved && (b.x < SAFE_MARGIN || b.y < SAFE_MARGIN || b.x + b.w > CARD_WIDTH - SAFE_MARGIN || b.y + b.h > CARD_HEIGHT - SAFE_MARGIN) ? <p className="rounded-lg border border-amber-900/70 bg-amber-950/50 p-2 text-[10px] leading-relaxed text-amber-200">Too close to the edge. It may get cut in print.</p> : null; })()}
                            {isText && <ColorField label={key === "class" ? "Badge color" : "Color"} value={adj?.color ?? partDefaultColor(key, style)} onChange={(v) => patchPart(key, { color: v })} />}
                            <div>
                              <p className="mb-1 text-[11px] font-medium text-[#aeb0c4]">Move (fine tune)</p>
                              <div className="grid w-[132px] grid-cols-3 gap-1">
                                <span />
                                <button type="button" aria-label="Up" onClick={() => nudgePart(key, 0, -4)} className="grid h-8 place-items-center rounded-lg border border-[#34364a] bg-[#10121f] hover:bg-[#24263a]"><ArrowUp aria-hidden="true" className="size-4" /></button>
                                <span />
                                <button type="button" aria-label="Left" onClick={() => nudgePart(key, -4, 0)} className="grid h-8 place-items-center rounded-lg border border-[#34364a] bg-[#10121f] hover:bg-[#24263a]"><ArrowLeft aria-hidden="true" className="size-4" /></button>
                                <button type="button" aria-label="Down" onClick={() => nudgePart(key, 0, 4)} className="grid h-8 place-items-center rounded-lg border border-[#34364a] bg-[#10121f] hover:bg-[#24263a]"><ArrowDown aria-hidden="true" className="size-4" /></button>
                                <button type="button" aria-label="Right" onClick={() => nudgePart(key, 4, 0)} className="grid h-8 place-items-center rounded-lg border border-[#34364a] bg-[#10121f] hover:bg-[#24263a]"><ArrowRight aria-hidden="true" className="size-4" /></button>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
  </>;
  const extraProps = <>
{selExtra && (
                        <div className="mt-3 space-y-2.5 rounded-xl border border-[#34364a] bg-[#171927] p-3">
                          <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[#c9a8ff]">Selected {selExtra.input ? "input field" : selExtra.type === "text" ? "text" : "image"}</p>
                          {selExtra.input && (() => {
                            const spec = selExtra.input;
                            const setSpec = (p: Partial<InputSpec>) => patchExtra(selExtra.id, { input: { ...spec, ...p } });
                            // label badalne par prefix ("Blood Group : ") bhi saath badalta hai, agar designer ne use alag se na badla ho
                            const setLabel = (label: string) => patchExtra(selExtra.id, { input: { ...spec, label }, ...(spec.kind === "text" && selExtra.text === `${spec.label} : ` ? { text: `${label} : ` } : {}) });
                            const setKind = (kind: "text" | "photo") => {
                              if (kind === spec.kind) return;
                              if (spec.fixed) { setLayout((l) => ({ ...l, fixedSchool: false })); patchPart("school", { hidden: false }); }
                              patchExtra(selExtra.id, kind === "photo"
                                ? { type: "image", kind: "photo", src: PHOTO_PLACEHOLDER, text: undefined, w: 350, h: 430, radius: 0, input: { ...spec, kind, sample: undefined, fixed: undefined } }
                                : { type: "text", kind: undefined, src: undefined, text: `${spec.label} : `, w: 820, h: 0, size: 44, color: "#1b1d2e", bold: true, align: "left", input: { ...spec, kind } });
                            };
                            return (
                              <div className="space-y-2.5 rounded-xl border border-[#22c55e]/40 bg-[#10121f] p-2.5">
                                <label className="block text-[11px] font-medium text-[#aeb0c4]">Label (form and Excel column)
                                  <input value={spec.label} maxLength={40} onChange={(event) => setLabel(event.target.value)} className={`${fieldClass} mt-1`} />
                                </label>
                                {spec.kind === "text" && (
                                  <label className="block text-[11px] font-medium text-[#aeb0c4]">Text before the value
                                    <input value={selExtra.text ?? ""} maxLength={60} onChange={(event) => patchExtra(selExtra.id, { text: event.target.value })} className={`${fieldClass} mt-1`} />
                                  </label>
                                )}
                                {spec.kind === "text" && (
                                  <label className="flex items-start gap-2 text-[11px] font-medium text-[#d8d9eb]">
                                    <input type="checkbox" className="mt-0.5 accent-[#8d4bff]" checked={Boolean(spec.fixed)}
                                      onChange={(event) => {
                                        const on = event.target.checked;
                                        setSpec({ fixed: on });
                                        if (on && spec.sample?.trim()) updateDetail("school", spec.sample);
                                        setLayout((l) => ({ ...l, fixedSchool: on }));
                                        patchPart("school", { hidden: on }); // card par school name do baar na chhape
                                      }} />
                                    Fixed school name
                                  </label>
                                )}
                                <div>
                                  <p className="mb-1 text-[11px] font-medium text-[#aeb0c4]">Type</p>
                                  <div className="grid grid-cols-2 gap-1.5">{(["text", "photo"] as const).map((k) => <ToggleButton key={k} active={spec.kind === k} onClick={() => setKind(k)}><span className="text-[11px] font-semibold">{k === "text" ? "Text" : "Photo"}</span></ToggleButton>)}</div>
                                </div>
                                {!spec.fixed && (<>
                                <div>
                                  <p className="mb-1 text-[11px] font-medium text-[#aeb0c4]">Kaun bharega</p>
                                  <div className="grid grid-cols-2 gap-1.5">{([["student", "Each student"], ["school", "Once per school"]] as const).map(([k, l]) => <ToggleButton key={k} active={spec.scope === k} onClick={() => setSpec({ scope: k })}><span className="text-[11px] font-semibold">{l}</span></ToggleButton>)}</div>
                                </div>
                                <label className="flex items-center gap-2 text-[11px] font-medium text-[#d8d9eb]"><input type="checkbox" checked={Boolean(spec.required)} onChange={(event) => setSpec({ required: event.target.checked })} className="accent-[#8d4bff]" /> Required</label>
                                </>)}
                                {spec.kind === "text" && (
                                  <label className="block text-[11px] font-medium text-[#aeb0c4]">{spec.fixed ? "School name (printed on card)" : "Sample value"}
                                    <input value={spec.sample ?? ""} maxLength={60} onChange={(event) => { setSpec({ sample: event.target.value }); if (spec.fixed) updateDetail("school", event.target.value); }} className={`${fieldClass} mt-1`} />
                                  </label>
                                )}
                              </div>
                            );
                          })()}
                          {selExtra.type === "text" ? (
                            <>
                              {!selExtra.input && <textarea value={selExtra.text ?? ""} onChange={(event) => { if (layout.fixedSchool && shared.school === selExtra.text) updateDetail("school", event.target.value); patchExtra(selExtra.id, { text: event.target.value }); }} rows={2} aria-label="Text" className={fieldClass} />}
                              <label className="block text-[11px] font-medium text-[#aeb0c4]">Size ({selExtra.size ?? 40})<input type="range" min={20} max={200} value={selExtra.size ?? 40} onChange={(event) => patchExtra(selExtra.id, { size: Number(event.target.value) })} className="mt-1 w-full accent-[#8d4bff]" /></label>
                              <ColorField label="Color" value={selExtra.color ?? "#1b1d2e"} onChange={(v) => patchExtra(selExtra.id, { color: v })} />
                              <div className="grid grid-cols-4 gap-1.5">
                                <ToggleButton active={!!selExtra.bold} onClick={() => patchExtra(selExtra.id, { bold: !selExtra.bold })}><Bold aria-hidden="true" className="size-4" /></ToggleButton>
                                {(["left", "center", "right"] as const).map((a) => <ToggleButton key={a} active={selExtra.align === a} onClick={() => patchExtra(selExtra.id, { align: a })}><span className="text-[10px] font-bold">{a[0].toUpperCase()}</span></ToggleButton>)}
                              </div>
                            </>
                          ) : (
                            <label className="block text-[11px] font-medium text-[#aeb0c4]">Round corners ({selExtra.radius ?? 0}%)<input type="range" min={0} max={50} value={selExtra.radius ?? 0} onChange={(event) => patchExtra(selExtra.id, { radius: Number(event.target.value) })} className="mt-1 w-full accent-[#8d4bff]" /></label>
                          )}
                          {selExtra.kind === "shape" && <ColorField label="Shape color" value={selExtra.color ?? "#5e19ff"} onChange={(v) => patchExtra(selExtra.id, { color: v, src: solid(v) })} />}
                          {selExtra.kind === "qr" && <label className="block text-[11px] font-medium text-[#aeb0c4]">QR text / link<input value={selExtra.text ?? ""} onChange={(event) => changeQr(selExtra.id, event.target.value)} className={`${fieldClass} mt-1`} /></label>}
                          {selExtra.type === "image" && (["w", "h"] as const).map((side) => (
                            <label key={side} className="block text-[11px] font-medium text-[#aeb0c4]">{side === "w" ? "Width" : "Height"} ({selExtra[side]})
                              <input type="range" min={6} max={side === "w" ? CARD_WIDTH : CARD_HEIGHT} value={selExtra[side]} onChange={(event) => { const n = Number(event.target.value); patchExtra(selExtra.id, selExtra.kind === "qr" ? { w: Math.min(n, CARD_WIDTH), h: Math.min(n, CARD_WIDTH) } : { [side]: n }); }} className="mt-1 w-full accent-[#8d4bff]" />
                            </label>
                          ))}
                          <div className="grid grid-cols-3 gap-1.5">
                            {([["Left", { x: SAFE_MARGIN }], ["Center", { x: Math.round((CARD_WIDTH - selExtra.w) / 2) }], ["Right", { x: CARD_WIDTH - SAFE_MARGIN - selExtra.w }]] as const).map(([label, pos]) => (
                              <button key={label} type="button" onClick={() => patchExtra(selExtra.id, pos)} className="rounded-xl border border-[#34364a] px-2 py-1.5 text-[11px] text-[#d8d9eb] hover:bg-[#24263a]">{label}</button>
                            ))}
                          </div>
                          <button type="button" onClick={() => duplicateExtra(selExtra)} className="w-full rounded-xl border border-[#34364a] px-3 py-2 text-[11px] font-semibold text-[#d8d9eb] hover:bg-[#24263a]">Duplicate</button>
                          <div className="grid grid-cols-2 gap-2">
                            <button type="button" onClick={() => extraFront(selExtra.id)} className="rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-[11px] font-semibold text-[#d8d9eb] hover:bg-[#24263a]">Bring to front</button>
                            <button type="button" onClick={() => removeExtra(selExtra.id)} className="flex items-center justify-center gap-1.5 rounded-xl border border-red-900/70 bg-red-950/40 px-3 py-2 text-[11px] font-semibold text-red-300 hover:bg-red-950/70"><Trash2 aria-hidden="true" className="size-3.5" /> Delete</button>
                          </div>
                        </div>
                      )}
  </>;

  return (
    <section className={embedded ? "relative flex h-full flex-col overflow-hidden rounded-3xl border border-[#26283b] bg-[#090a14] text-[#f5f4ff]" : "fixed inset-0 z-[60] flex flex-col bg-[#090a14] text-[#f5f4ff]"} aria-label={school ? "ID card student details" : "ID card designer"}>
      <header className="flex h-[68px] shrink-0 items-center justify-between gap-2 border-b border-[#26283b] bg-[#0e101c]/95 px-3 sm:px-5">
        <div className="flex items-center gap-3">
          {!school && (
            <button type="button" onClick={() => { if (designMode && isDirty() && !window.confirm("Leave without saving your changes?")) return; onBack(); }} aria-label="Back to products" className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
            <ArrowLeft aria-hidden="true" className="size-4" />
          </button>
          )}
          <div>
            <h1 className="text-sm font-bold sm:text-base">{school ? school.initial.label : "ID Card Designer"}</h1>
            <p className={`hidden text-[10px] text-[#9699af] ${studio ? "" : "sm:block"}`}>{school ? STATUS_LABEL[status] : "Design, save and send"}</p>
          </div>
        </div>
        {studio && (
          <div className="hidden gap-1 rounded-xl border border-[#34364a] bg-[#171927] p-1 md:flex" role="group" aria-label="Card orientation">
            {([["Vertical", undefined], ["Horizontal", "h"]] as const).map(([label, o]) => (
              <button key={label} type="button" aria-pressed={layout.o === o} onClick={() => setOrientation(o)} className={`rounded-lg px-4 py-1.5 text-xs font-semibold ${layout.o === o ? "bg-[#661cff] text-white" : "text-[#c9cade]"}`}>{label}</button>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          {school && !locked && (
            <button type="button" onClick={() => void shareStudentLink()} className={headerButton} title="Link for students">
              <Link2 aria-hidden="true" className="size-4 text-[#c9a8ff]" />
              <span className="hidden sm:inline">Student link</span>
            </button>
          )}
          {school && !locked && (
            <label className={headerButton}>
              <FileSpreadsheet aria-hidden="true" className="size-4 text-[#c9a8ff]" />
              <span className="hidden sm:inline">Import Excel / ZIP</span>
              <input type="file" accept=".zip,.xlsx,.xls,.csv" className="sr-only" onChange={(event) => void importExcel(event)} />
            </label>
          )}
          {school && !locked && (
            <button type="button" onClick={downloadTemplate} className={headerButton}>
              <Download aria-hidden="true" className="size-4" />
              <span className="hidden sm:inline">{school ? "Sample Excel" : "Template"}</span>
            </button>
          )}
          {!school && (
            <>
              {designMode && (
                <div className="mr-1 flex items-center gap-1" role="group" aria-label="Edit tools">
                  <button type="button" onClick={undo} disabled={!hist.undo} title="Undo (Ctrl+Z)" aria-label="Undo" className="grid size-9 place-items-center rounded-xl border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a] disabled:cursor-not-allowed disabled:opacity-40"><Undo2 aria-hidden="true" className="size-4" /></button>
                  <button type="button" onClick={redo} disabled={!hist.redo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo" className="grid size-9 place-items-center rounded-xl border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a] disabled:cursor-not-allowed disabled:opacity-40"><Redo2 aria-hidden="true" className="size-4" /></button>
                  <button type="button" onClick={() => setShowGuides((v) => !v)} aria-pressed={showGuides} title="Safe margin guide" aria-label="Safe margin guide" className={`grid size-9 place-items-center rounded-xl border transition ${showGuides ? "border-[#8d4bff] bg-[#661cff] text-white" : "border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]"}`}><Ruler aria-hidden="true" className="size-4" /></button>
                </div>
              )}
              <button type="button" onClick={downloadCard} className={`${headerButton} hidden lg:flex`}>
                <Download aria-hidden="true" className="size-4" />
                PNG
              </button>
              {hasSavedTemplate && !onSaveTemplate && (
                <button type="button" onClick={loadSavedTemplate} className={`${headerButton} hidden xl:flex`}>
                  <RotateCcw aria-hidden="true" className="size-4" />
                  Load saved
                </button>
              )}
              <button type="button" onClick={() => void saveTemplate()} disabled={busy} className={`${headerButton} disabled:opacity-50`}>
                <Save aria-hidden="true" className="size-4 text-[#c9a8ff]" />
                <span className="hidden sm:inline">Save template</span>
              </button>
              {!onSaveTemplate && <a href="/orders" target="_blank" rel="noopener noreferrer" className={`${headerButton} hidden lg:flex`}>
                <ClipboardList aria-hidden="true" className="size-4 text-[#c9a8ff]" />
                Orders
              </a>}
              {!onSaveTemplate && <button type="button" onClick={() => setSendOpen(true)} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#5e19ff] to-[#a51eff] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-110 sm:text-sm">
                <Send aria-hidden="true" className="size-4" />
                Send
              </button>}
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

      <div className={studio ? "flex min-h-0 flex-1 flex-col overflow-y-auto lg:grid lg:grid-cols-[76px_260px_minmax(0,1fr)_260px] lg:grid-rows-1 lg:overflow-hidden" : `grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] md:grid-rows-1 ${onSaveTemplate || sendMode ? "md:grid-cols-[minmax(0,1fr)_360px]" : "md:grid-cols-[260px_minmax(0,1fr)_360px]"}`}>
        {studio && (
          <nav aria-label="Editor tools" className="flex shrink-0 gap-1 overflow-x-auto border-b border-[#26283b] bg-[#10121f] p-1.5 lg:order-1 lg:min-h-0 lg:flex-col lg:overflow-y-auto lg:border-b-0 lg:border-r">
            {TOOLS.map(([key, label, Icon]) => (
              <button key={key} type="button" aria-pressed={tool === key} onClick={() => setTool(key)} className={`flex min-w-16 shrink-0 flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-[10px] font-semibold ${tool === key ? "bg-[#661cff] text-white" : "text-[#c9cade] hover:bg-[#1d1f30]"}`}>
                <Icon aria-hidden="true" className="size-5" />{label}
              </button>
            ))}
          </nav>
        )}
        {!onSaveTemplate && !sendMode && (
        <aside className={`flex min-h-0 flex-col border-b border-[#26283b] bg-[#10121f] md:max-h-none md:border-b-0 md:border-r ${showTemplates ? "max-h-[40vh]" : "max-h-[26vh]"}`}>
          {!school && !sendMode && (
            <div role="tablist" aria-label="Students and templates" className="flex shrink-0 gap-1 border-b border-[#26283b] p-2">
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
          {!school && (
            <div className="space-y-2 border-b border-[#26283b] p-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold">Customer orders ({orderList.length})</h2>
                <button type="button" title="Refresh orders" onClick={() => setOrdersTick((t) => t + 1)} className="grid size-7 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]">
                  <RefreshCw aria-hidden="true" className="size-3.5" />
                </button>
              </div>
              <select value={activeOrder?.id ?? ""} onChange={(event) => void openOrder(event.target.value)} aria-label="Select order" className={fieldClass}>
                <option value="">— Select order —</option>
                {orderList.map((o) => <option key={o.id} value={o.id}>{o.label} · {o.studentCount} students · {STATUS_LABEL[o.status]}</option>)}
              </select>
              {orderBusy === "open" && <p className="text-[11px] text-[#9699af]">Loading…</p>}
              {ordersError && <p role="alert" className="text-[11px] text-red-300">{ordersError} {/log in/i.test(ordersError) && <a href="/admin" className="font-semibold underline">Admin login</a>}</p>}
              {!orderList.length && !ordersError && <p className="text-[11px] leading-relaxed text-[#9699af]">No orders yet.</p>}
            </div>
          )}
          <div className="border-b border-[#26283b] p-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold">
                <Users aria-hidden="true" className="size-4 text-[#c9a8ff]" />
                Students ({students.length})
              </h2>
            </div>
            <div className="relative mt-2">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-[#9699af]" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name / class" className={`${fieldClass} pl-8`} />
            </div>
          </div>
          <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
            {filteredStudents.length === 0 && (
              <li className="p-3 text-[11px] leading-relaxed text-[#9699af]">
                {students.length ? "No students found." : school ? "Add a student or import Excel." : activeOrder ? "No students added yet." : "Select an order."}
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
        )}

        <div className={studio ? "relative order-2 min-h-[60vh] shrink-0 overflow-hidden bg-[#0d0f1c] bg-[radial-gradient(#2a2d45_1px,transparent_1px)] [background-size:18px_18px] lg:order-3 lg:min-h-0" : "relative min-h-[34vh] overflow-hidden bg-[radial-gradient(ellipse_at_50%_42%,#24253b_0%,#11131f_55%,#080912_100%)] md:min-h-0"}>
          <div ref={stageRef} className={`absolute inset-0 touch-none ${view3d ? "" : "hidden"} [&>canvas]:block [&>canvas]:size-full [&>canvas]:cursor-grab [&>canvas]:active:cursor-grabbing`} />

          {/* Static (default) / 3D toggle */}
          <div role="group" aria-label="Preview mode" className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 gap-1 rounded-full border border-[#34364a] bg-[#171927]/90 p-1 backdrop-blur">
            {([{ on: false, label: "Static", Icon: RectangleVertical }, { on: true, label: "3D", Icon: Box }] as const).map(({ on, label, Icon }) => (
              <button key={label} type="button" aria-pressed={view3d === on} onClick={() => setView3d(on)} className={`flex min-h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition ${view3d === on ? "bg-[#661cff] text-white" : "text-[#b8b9cc] hover:text-white"}`}>
                <Icon aria-hidden="true" className="size-3.5" /> {label}
              </button>
            ))}
          </div>

          {/* Static view: wahi 2D card canvas seedha dikhta hai (3D band) */}
          <div ref={previewRef} className={`absolute inset-x-4 bottom-14 top-14 md:bottom-16 md:top-16 ${view3d ? "hidden" : "block"}`}>
            <canvas ref={canvasRef} width={CARD_WIDTH} height={CARD_HEIGHT} onDoubleClick={() => setStaticZoom(1)} onPointerDown={() => setSelEl(null)} aria-label="ID card preview" style={{ transform: `scale(${staticZoom})`, transition: "transform 0.15s ease-out" }} className="size-full object-contain drop-shadow-[0_22px_40px_rgba(0,0,0,0.55)]" />
            {designMode && !view3d && view.s > 0 && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                {showGuides && <div className="pointer-events-none absolute rounded-lg border border-dashed border-[#ffb020]/60" style={{ left: view.left + SAFE_MARGIN * view.s, top: view.top + SAFE_MARGIN * view.s, width: (CARD_WIDTH - 2 * SAFE_MARGIN) * view.s, height: (CARD_HEIGHT - 2 * SAFE_MARGIN) * view.s }} />}
                {guides.x !== undefined && <div className="pointer-events-none absolute w-px bg-[#ff3d9a]" style={{ left: view.left + guides.x * view.s, top: view.top, height: CARD_HEIGHT * view.s }} />}
                {guides.y !== undefined && <div className="pointer-events-none absolute h-px bg-[#ff3d9a]" style={{ top: view.top + guides.y * view.s, left: view.left, width: CARD_WIDTH * view.s }} />}
                {/* card ke saare elements: click / touch karke drag, kone ke gol handle se size, double-click se text edit */}
                {PART_KEYS.map((key) => {
                  const b = partBounds[key];
                  if (!b || layout.parts?.[key]?.hidden) return null;
                  const sel = selEl === `p:${key}`;
                  const padX = Math.max(5, (28 - b.w * view.s) / 2), padY = Math.max(5, (28 - b.h * view.s) / 2); // chhote element touch par pakadne layak
                  const adj = layout.parts?.[key];
                  const nearEdge = Boolean(adj && (adj.dx || adj.dy || adj.s !== 1)) && (b.x < SAFE_MARGIN || b.y < SAFE_MARGIN || b.x + b.w > CARD_WIDTH - SAFE_MARGIN || b.y + b.h > CARD_HEIGHT - SAFE_MARGIN);
                  const locked = Boolean(adj?.locked);
                  const corner = "absolute size-3.5 touch-none rounded-full border-2 border-white bg-[#8d4bff]";
                  return (
                    <div key={key} data-part={key} onPointerDown={(e) => startDrag(e, `p:${key}`, "move")} onDoubleClick={() => { if (PART_FIELD[key]) setEditKey(key); }}
                      className="pointer-events-auto absolute touch-none hover:outline hover:outline-1 hover:outline-dashed hover:outline-[#8d4bff]/80"
                      style={{ left: view.left + b.x * view.s - padX, top: view.top + b.y * view.s - padY, width: b.w * view.s + padX * 2, height: b.h * view.s + padY * 2, cursor: locked ? "default" : "move", transform: adj?.rot ? `rotate(${adj.rot}deg)` : undefined, outline: sel ? `2px solid ${nearEdge ? "#ffb020" : "#8d4bff"}` : undefined, outlineOffset: 0 }}>
                      {sel && (
                        <>
                          <span className={`pointer-events-none absolute -top-6 left-0 flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-semibold ${nearEdge ? "bg-[#ffb020] text-black" : "bg-[#661cff] text-white"}`}>{locked && <Lock aria-hidden="true" className="size-3" />}{labelOf(key)}{nearEdge ? " · near edge" : ""}</span>
                          {!locked && (
                            <>
                              <span onPointerDown={(e) => startDrag(e, `p:${key}`, "resize")} aria-label="Resize" className={`${corner} -left-2 -top-2 cursor-nwse-resize`} />
                              <span onPointerDown={(e) => startDrag(e, `p:${key}`, "resize")} aria-label="Resize" className={`${corner} -right-2 -top-2 cursor-nesw-resize`} />
                              <span onPointerDown={(e) => startDrag(e, `p:${key}`, "resize")} aria-label="Resize" className={`${corner} -bottom-2 -left-2 cursor-nesw-resize`} />
                              <span onPointerDown={(e) => startDrag(e, `p:${key}`, "resize")} aria-label="Resize" className={`${corner} -bottom-2 -right-2 cursor-nwse-resize`} />
                              <span className="pointer-events-none absolute -top-7 left-1/2 h-5 w-px -translate-x-1/2 bg-[#8d4bff]" />
                              <span onPointerDown={(e) => startDrag(e, `p:${key}`, "rotate")} aria-label="Rotate" title="Rotate (Alt = free)" className="absolute -top-10 left-1/2 size-4 -translate-x-1/2 cursor-grab touch-none rounded-full border-2 border-white bg-[#ff3d9a]" />
                            </>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
                {editKey && partBounds[editKey] && PART_FIELD[editKey] && (() => {
                  const b = partBounds[editKey]!;
                  const field = PART_FIELD[editKey]!;
                  return (
                    <input autoFocus value={raw[field]} placeholder={sample[field]} aria-label={`Edit ${labelOf(editKey)}`}
                      onChange={(e) => updateDetail(field, e.target.value)} onBlur={() => setEditKey(null)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") setEditKey(null); }} onPointerDown={(e) => e.stopPropagation()}
                      className="pointer-events-auto absolute rounded-md border-2 border-[#8d4bff] bg-white px-2 text-center font-semibold text-[#1b1d2e] outline-none"
                      style={{ left: view.left + b.x * view.s - 6, top: view.top + b.y * view.s - 6, width: Math.max(b.w * view.s + 12, 140), height: Math.max(b.h * view.s + 12, 32), fontSize: Math.max(13, Math.min(22, b.h * view.s * 0.6)) }} />
                  );
                })()}
                {extras.map((el) => {
                  const sel = el.id === selEl;
                  const h = el.type === "text" ? textHeight(el) : el.h;
                  return (
                    <div key={el.id} onPointerDown={(e) => startDrag(e, el.id, "move")} className="pointer-events-auto absolute touch-none"
                      style={{ left: view.left + el.x * view.s, top: view.top + el.y * view.s, width: el.w * view.s, height: h * view.s, cursor: "move", outline: sel ? "2px dashed #8d4bff" : el.input ? "1px dashed #22c55e" : "none", outlineOffset: 2 }}>
                      {el.type === "text" ? (
                        <div style={{ fontSize: (el.size ?? 40) * view.s, color: el.color ?? "#1b1d2e", fontWeight: el.bold ? 800 : 500, textAlign: el.align ?? "left", lineHeight: 1.15, whiteSpace: "pre-wrap", wordBreak: "break-word", fontFamily: EXTRA_FONT, userSelect: "none" }}>{el.text}{el.input?.sample ?? ""}</div>
                      ) : el.src ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={el.src} alt="" draggable={false} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", borderRadius: `${el.radius ?? 0}%`, userSelect: "none" }} />
                      ) : null}
                      {sel && <span onPointerDown={(e) => startDrag(e, el.id, "resize")} className="absolute -bottom-2.5 -right-2.5 size-5 cursor-nwse-resize touch-none rounded-full border-2 border-white bg-[#8d4bff]" />}
                    </div>
                  );
                })}
                {/* logo: drag se jagah, gol handle se size */}
                {!layout.noLogo && <div onPointerDown={(e) => startDrag(e, "logo", "move")} className="pointer-events-auto absolute touch-none rounded-full"
                  style={{ left: view.left + (layout.x - layout.r - 12) * view.s, top: view.top + (layout.y - layout.r - 12) * view.s, width: 2 * (layout.r + 12) * view.s, height: 2 * (layout.r + 12) * view.s, cursor: "move", outline: selEl === "logo" ? "2px dashed #8d4bff" : "none", outlineOffset: 2 }}>
                  {selEl === "logo" && <span onPointerDown={(e) => startDrag(e, "logo", "resize")} className="absolute -bottom-1 -right-1 size-5 cursor-nwse-resize touch-none rounded-full border-2 border-white bg-[#8d4bff]" />}
                </div>}
              </div>
            )}
          </div>

          <p className="pointer-events-none absolute bottom-4 left-4 max-w-[52%] text-[11px] text-[#9699af] sm:max-w-none">{view3d ? "Drag to rotate · Scroll / pinch to zoom · Double-click to reset" : designMode ? "Drag to move · Double-click to edit text" : "Double-click to reset"}</p>
          <div className="absolute bottom-4 right-4 flex items-center gap-1.5">
            <button type="button" onClick={zoomOutView} aria-label="Zoom out" className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]"><ZoomOut aria-hidden="true" className="size-4" /></button>
            <button type="button" onClick={resetPreview} aria-label="Reset view" className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]"><RotateCcw aria-hidden="true" className="size-4" /></button>
            {!view3d && <span className="min-w-10 text-center text-xs font-semibold tabular-nums">{Math.round(staticZoom * 100)}%</span>}
              <button type="button" onClick={zoomInView} aria-label="Zoom in" className="grid size-9 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] hover:bg-[#24263a]"><ZoomIn aria-hidden="true" className="size-4" /></button>
          </div>
        </div>

        <ToolContext.Provider value={studio ? tool : null}>
        <aside className={studio ? "order-3 shrink-0 border-t border-[#26283b] bg-[#10121f] p-4 md:p-5 lg:order-2 lg:min-h-0 lg:overflow-y-auto lg:border-r lg:border-t-0" : "max-h-[40vh] min-h-0 overflow-y-auto border-t border-[#26283b] bg-[#10121f] p-4 md:max-h-none md:border-l md:border-t-0 md:p-5"}>
          {school ? (
            <>
              <div className="mb-4">
                <h2 className="text-sm font-bold">Card details</h2>
                <p className="mt-1 text-[11px] text-[#9699af]">{selectedId ? `Editing: ${current.name}` : "New student — fill the details and save."}</p>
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
                ] as const).filter(([key]) => builtInShown(key, viewLayout, viewFields.length > 0)).map(([key, label]) => (
                  <label key={key} className="min-w-0 text-[11px] font-medium text-[#aeb0c4]">
                    {labels[key] ?? label}
                    <input value={raw[key]} placeholder={sample[key]} disabled={locked} onChange={(event) => updateDetail(key, event.target.value)} className={`${fieldClass} mt-1 disabled:opacity-60`} />
                  </label>
                ))}
              </div>

              {schoolFields.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[.12em] text-[#9a9a90]">School details (one time)</h3>
                  <div className="grid grid-cols-2 gap-2.5">{schoolFields.map(customInput)}</div>
                </div>
              )}
              {studentFields.length > 0 && (
                <div className="mt-5">
                  <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[.12em] text-[#9a9a90]">More student details</h3>
                  <div className="grid grid-cols-2 gap-2.5">{studentFields.map(customInput)}</div>
                </div>
              )}

              <div className="mt-5">
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[.12em] text-[#9a9a90]">Images</h3>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    ["photo", "Photo", Boolean(photoSrc)],
                    ["logo", "Logo", Boolean(common.logo)],
                    ["signature", "Signature", Boolean(common.signature)],
                  ] as const).filter(([key]) => (key === "photo" ? !viewLayout.parts?.photo?.hidden : key === "logo" ? !viewLayout.noLogo : !viewLayout.parts?.signature?.hidden)).map(([key, label, added]) => (
                    <label key={key} className="flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-[#34364a] bg-[#171927] px-2 py-3 text-center text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff]">
                      <ImagePlus aria-hidden="true" className="size-5 text-[#c9a8ff]" />
                      {added ? `${label} added` : `Add ${label.toLowerCase()}`}
                      <input type="file" accept="image/*" disabled={locked} className="sr-only" onChange={(event) => void chooseImage(key, event)} />
                    </label>
                  ))}
                </div>

                <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#34364a] bg-[#171927] px-3 py-3 text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff]">
                  <Upload aria-hidden="true" className="size-4 text-[#c9a8ff]" />
                  Upload all student photos ({Object.keys(photoFiles).length ? "added" : "bulk"})
                  <input type="file" accept="image/*" multiple disabled={locked} className="sr-only" onChange={(event) => void importPhotos(event)} />
                </label>
                <p className="mt-2 text-[10px] leading-relaxed text-[#9699af]">Match file names to the Excel &quot;Photo&quot; column, or use image links.</p>
              </div>

              {!locked && (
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
              {status === "submitted" && (
                <p className="mt-5 rounded-xl border border-emerald-900/70 bg-emerald-950/50 p-3 text-xs leading-relaxed text-emerald-200">
                  <b>Submitted.</b> You can edit until printing starts.
                </p>
              )}
              {locked && (
                <p className="mt-5 flex items-start gap-2 rounded-xl border border-emerald-900/70 bg-emerald-950/50 p-3 text-xs leading-relaxed text-emerald-200">
                  <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <span><b>{STATUS_LABEL[status]}.</b> Printing has started. Contact the printer for changes.</span>
                </p>
              )}
            </>
          ) : orderView ? (
            /* businessman: customer ka student chuna hai -> print + status */
            <>
              <div className="mb-4 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold">Print &amp; status</h2>
                  <p className="mt-1 truncate text-[11px] text-[#9699af]">{orderView.label}</p>
                </div>
                <button type="button" onClick={() => setSelectedId(null)} className={headerButton}>
                  <Palette aria-hidden="true" className="size-4 text-[#c9a8ff]" />
                  Design
                </button>
              </div>

              {orderView.editedAfterSubmitAt && (
                <p className="mb-4 rounded-xl border border-amber-900/70 bg-amber-950/50 p-3 text-xs font-semibold leading-relaxed text-amber-200">Changed after submit. Create the PDF again.</p>
              )}

              <div className="rounded-xl border border-[#34364a] bg-[#171927] p-3 text-xs">
                <p className="mb-2 text-sm font-bold">{current.name}</p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[#d8d9eb]">
                  {([[labels.className, current.className], [labels.father, current.father], [labels.mother, current.mother], [labels.dob, current.dob], [labels.mobile, current.mobile], [labels.address, current.address]] as const).map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="text-[#9699af]">{label}</dt>
                      <dd className="break-words">{value || "—"}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="mt-4 grid gap-2">
                <button type="button" onClick={() => void printOrder([current.id])} disabled={Boolean(orderBusy)} className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5e19ff] to-[#a51eff] px-4 py-3 text-sm font-semibold text-white hover:brightness-110 disabled:opacity-60">
                  {orderBusy === "pdf" ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : <Printer aria-hidden="true" className="size-4" />}
                  Print this card
                </button>
                <button type="button" onClick={() => void printOrder()} disabled={Boolean(orderBusy) || !orderView.students.length} className={`${headerButton} justify-center disabled:opacity-60`}>
                  <Download aria-hidden="true" className="size-4" />
                  Print all ({orderView.students.length}) as PDF
                </button>
              </div>

              <h3 className={sectionTitle}>Update status</h3>
              <p className="mb-2 text-[11px] text-[#9699af]">Status: <b className="text-[#f1f0fa]">{STATUS_LABEL[orderView.status]}</b></p>
              <div className="grid grid-cols-2 gap-2">
                {STATUSES.map((st) => (
                  <button key={st} type="button" disabled={orderBusy === "status" || orderView.status === st} onClick={() => void setOrderStatus(st)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-60 ${orderView.status === st ? "border-[#8d4bff] bg-[#24263a] text-white" : "border-[#34364a] bg-[#171927] text-[#d8d9eb] hover:bg-[#24263a]"}`}>
                    {STATUS_SHORT[st]}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-[#9699af]">The customer can see this status.</p>
            </>
          ) : sendMode ? (
            /* organization panel: Create Template se bane templates, chunne ke baad businessman Send karta hai */
            <>
              <div className="mb-3">
                <h2 className="flex items-center gap-2 text-sm font-bold"><LayoutTemplate aria-hidden="true" className="size-4 text-[#c9a8ff]" /> Templates ({templates?.length ?? 0})</h2>
                <p className="mt-1 text-[11px] leading-relaxed text-[#9699af]">Select a template, then click Send.</p>
              </div>
              {!templates?.length ? (
                <p className="rounded-xl border border-[#34364a] bg-[#171927] p-3 text-[11px] leading-relaxed text-[#9699af]">No templates yet. Use <b className="text-[#f1f0fa]">Create Template</b>.</p>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {templates.map((t) => (
                    <div key={t.id} className="relative">
                    <button type="button" aria-pressed={activeTplId === t.id} onClick={() => applyOrgTemplate(t)}
                      className={`w-full rounded-xl border p-2 text-center transition ${activeTplId === t.id ? "border-[#8d4bff] bg-[#24263a]" : "border-[#34364a] bg-[#171927] hover:bg-[#24263a]"}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={t.thumb} alt="" className="mx-auto h-auto w-[108px] rounded-lg" />
                      <span className="mt-1.5 block truncate text-[11px] font-semibold text-[#f1f0fa]">{t.name}</span>
                    </button>
                    {onDeleteTemplate && (
                      <button type="button" aria-label={`Delete ${t.name}`} title="Delete template"
                        onClick={() => {
                          if (!window.confirm(`"${t.name}" — delete this template?`)) return;
                          onDeleteTemplate(t.id);
                          if (activeTplId === t.id) { setBackground(null); setCommon({ logo: null, signature: null }); setLayout((l) => ({ ...(horizontal ? DEFAULT_LAYOUT_H : DEFAULT_LAYOUT), square: l.square })); setStyle(DEFAULT_STYLE); setActiveTplId(null); }
                        }}
                        className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-lg border border-red-900/70 bg-[#171927] text-red-300 hover:bg-red-950">
                        <Trash2 aria-hidden="true" className="size-3.5" />
                      </button>
                    )}
                    </div>
                  ))}
                </div>
              )}
              {background && <button type="button" onClick={() => { setBackground(null); setCommon({ logo: null, signature: null }); setLayout((l) => ({ ...(horizontal ? DEFAULT_LAYOUT_H : DEFAULT_LAYOUT), square: l.square })); setStyle(DEFAULT_STYLE); setActiveTplId(null); }} className="mt-3 w-full rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2.5 text-xs font-semibold text-[#d8d9eb] hover:bg-[#24263a]">Remove template</button>}

              <h3 className={sectionTitle}>Card details</h3>
              <div className="grid gap-2.5">
                {([["place", "City / location"], ["session", "Session / year"]] as const).map(([key, label]) => (
                  <label key={key} className="min-w-0 text-[11px] font-medium text-[#aeb0c4]">
                    {label}
                    <input value={shared[key]} onChange={(event) => updateDetail(key, event.target.value)} className={`${fieldClass} mt-1`} />
                  </label>
                ))}
              </div>
            </>
          ) : (
            /* businessman: card design (koi student data input nahi) */
            <>
              {/* panel header */}
              <div className="-mx-4 -mt-4 mb-4 flex items-center justify-between gap-3 border-b border-[#26283b] bg-[#10121f] px-4 py-3.5 md:-mx-5 md:-mt-5 md:px-5">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold">Design card</h2>
                  </div>
                </div>
                <button type="button" title="Reset design" aria-label="Reset design" onClick={resetAll} className="grid size-9 shrink-0 place-items-center rounded-full border border-[#34364a] bg-[#171927] text-[#ececf7] transition hover:border-[#8d4bff] hover:bg-[#24263a]">
                  <RotateCcw aria-hidden="true" className="size-4" />
                </button>
              </div>

              <div className="space-y-3">
                {onSaveTemplate && (
                  <>
                    <PanelSection icon={<LayoutTemplate aria-hidden="true" className="size-4" />} title="Saved templates" defaultOpen>
                      {!templates?.length ? (
                        <p className="text-[11px] leading-relaxed text-[#9699af]">No saved templates.</p>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          {templates.map((t) => (
                            <div key={t.id} className="relative">
                              <button type="button" onClick={() => editSavedTemplate(t)} title={`${t.name} — edit`} className={`w-full rounded-xl border bg-[#171927] p-2 text-center hover:border-[#8d4bff] ${editTpl?.id === t.id ? "border-[#8d4bff]" : "border-[#34364a]"}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={t.thumb} alt="" className="mx-auto h-auto w-full rounded-lg" />
                                <span className="mt-1.5 block truncate text-[11px] font-semibold text-[#f1f0fa]">{t.name}</span>
                              </button>
                              {onDeleteTemplate && (
                                <button type="button" aria-label={`Delete ${t.name}`} title="Delete template"
                                  onClick={() => { if (window.confirm(`"${t.name}" — delete this template?`)) onDeleteTemplate(t.id); }}
                                  className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-lg border border-red-900/70 bg-[#171927] text-red-300 hover:bg-red-950">
                                  <Trash2 aria-hidden="true" className="size-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </PanelSection>

                    <PanelSection icon={<Palette aria-hidden="true" className="size-4" />} title="Start from a design" defaultOpen>

                      <div className="mb-3 grid grid-cols-2 gap-2 md:hidden" role="group" aria-label="Card orientation">
                        {([["Vertical", undefined], ["Horizontal", "h"]] as const).map(([label, o]) => (
                          <button key={label} type="button" aria-pressed={layout.o === o} onClick={() => setOrientation(o)} className={`rounded-xl border px-3 py-2 text-[11px] font-semibold ${layout.o === o ? "border-[#8d4bff] bg-[#1d1840] text-white" : "border-[#34364a] bg-[#171927] text-[#c9cade]"}`}>{label}</button>
                        ))}
                      </div>
                      <div className="mb-3 grid grid-cols-2 gap-2" role="group" aria-label="Card corners">
                        {([["Round corners", false], ["Sharp corners", true]] as const).map(([label, sq]) => (
                          <button key={label} type="button" aria-pressed={Boolean(layout.square) === sq} onClick={() => setLayout((l) => ({ ...l, square: sq }))} className={`rounded-xl border px-3 py-2 text-[11px] font-semibold ${Boolean(layout.square) === sq ? "border-[#8d4bff] bg-[#1d1840] text-white" : "border-[#34364a] bg-[#171927] text-[#c9cade]"}`}>{label}</button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {startersFor(layout.o).map((d) => (
                          <StarterThumb o={layout.o} sector={sector} key={d.id} d={d} onPick={() => applyStarter(d)} active={(style.bg ?? "wave") === (d.style.bg ?? "wave") && style.primary === (d.style.primary ?? DEFAULT_STYLE.primary) && style.secondary === (d.style.secondary ?? DEFAULT_STYLE.secondary)} />
                        ))}
                      </div>
                    </PanelSection>

                    <PanelSection icon={<Upload aria-hidden="true" className="size-4" />} title="Background design" defaultOpen>
                      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-[#44466a] bg-[#171927] px-3 py-5 text-center text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff]">
                        {background ? (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={background} alt="Background preview" className="h-24 w-auto rounded-lg border border-[#34364a] object-cover" />
                            <span className="flex items-center gap-1.5"><RefreshCw aria-hidden="true" className="size-3.5 text-[#c9a8ff]" /> Change background design</span>
                          </>
                        ) : (
                          <>
                            <Upload aria-hidden="true" className="size-5 text-[#c9a8ff]" />
                            <span>Upload background design</span>
                            <span className="text-[10px] font-normal text-[#9699af]">PNG / JPG, {horizontal ? "landscape" : "portrait"} card size</span>
                          </>
                        )}
                        <input type="file" accept="image/*" className="sr-only" onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void readImage(file).then((url) => { setBackground(url); setError(""); setBgWarn(""); const probe = new window.Image(); probe.onload = () => setBgWarn(probe.naturalWidth < 640 || probe.naturalHeight < 1010 ? `Image is ${probe.naturalWidth}×${probe.naturalHeight}px. Use at least 640×1010px for sharp printing.` : ""); probe.src = url; }).catch(() => setError("Couldn't add the background."));
                        }} />
                      </label>
                      {bgWarn && <p role="alert" className="mt-2 rounded-lg border border-amber-900/70 bg-amber-950/50 p-2 text-[10px] leading-relaxed text-amber-200">{bgWarn}</p>}
                      {background && <button type="button" onClick={() => { setBackground(null); setBgWarn(""); }} className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-red-300 hover:underline"><Trash2 aria-hidden="true" className="size-3.5" /> Remove background design</button>}
                    <div className="mt-3 border-t border-[#26283b] pt-3">
                        <p className="mb-2 text-[11px] font-medium text-[#aeb0c4]">Or choose a built-in background</p>
                        <div className="grid grid-cols-3 gap-1.5">
                          {BG_KINDS.map((kind) => (
                            <ToggleButton key={kind} active={!background && (style.bg ?? "wave") === kind} onClick={() => { setBackground(null); setBgWarn(""); updateStyle("bg", kind); }}>{BG_LABEL[kind]}</ToggleButton>
                          ))}
                        </div>
                        <div className="mt-2.5"><ColorField label="Card base color" value={style.cardBg ?? "#ffffff"} onChange={(v) => updateStyle("cardBg", v)} /></div>
                      </div>
                    </PanelSection>

                    <PanelSection icon={<MousePointer2 aria-hidden="true" className="size-4" />} title="Card elements" defaultOpen forceOpen={Boolean(selExtra) || Boolean(selPartKey)}>

                      {!studio && partProps}
                      <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={addExtraText} className="flex items-center justify-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2.5 text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff] hover:bg-[#24263a]"><TypeIcon aria-hidden="true" className="size-4 text-[#c9a8ff]" /> Add text</button>
                        <button type="button" onClick={() => extraImgInput.current?.click()} className="flex items-center justify-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2.5 text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff] hover:bg-[#24263a]"><ImagePlus aria-hidden="true" className="size-4 text-[#c9a8ff]" /> Add image</button>
                      </div>
                      <input ref={extraImgInput} type="file" accept="image/*" className="sr-only" onChange={(event) => { void addExtraImage(event.target.files?.[0]); event.target.value = ""; }} />
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <button type="button" onClick={addLogoElement} className="flex items-center justify-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2.5 text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff] hover:bg-[#24263a]"><ImagePlus aria-hidden="true" className="size-4 text-[#c9a8ff]" /> {layout.noLogo ? "+ Logo" : "Logo"}</button>
                        <button type="button" onClick={addSignatureElement} className="flex items-center justify-center gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2.5 text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff] hover:bg-[#24263a]"><ImagePlus aria-hidden="true" className="size-4 text-[#c9a8ff]" /> {layout.parts?.signature?.hidden ? "+ Signature" : "Signature"}</button>
                      </div>

                      <p className="mb-2 mt-3 text-[11px] font-semibold text-[#d8d9eb]">Customer input fields</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => addInputField("text")} className="rounded-xl border border-[#22c55e]/50 bg-[#171927] px-3 py-2.5 text-[11px] font-semibold text-[#d8d9eb] transition hover:bg-[#24263a]">+ Text input</button>
                        <button type="button" onClick={() => addInputField("photo")} className="rounded-xl border border-[#22c55e]/50 bg-[#171927] px-3 py-2.5 text-[11px] font-semibold text-[#d8d9eb] transition hover:bg-[#24263a]">+ Photo input</button>
                      </div>

                      <div className="mt-2 grid grid-cols-3 gap-1.5">
                        {([["Line", () => addShape(150, Math.round(CARD_HEIGHT * 0.69), 700, 8)], ["Strip", () => addShape(0, CARD_HEIGHT - 85, CARD_WIDTH, 85)], ["Box", () => addShape(300, 650, 400, 250, 8)], ["Circle", () => addShape(400, 650, 200, 200, 50)], ["QR code", () => void addQr()]] as const).map(([label, run]) => (
                          <button key={label} type="button" onClick={run} className="rounded-xl border border-[#34364a] bg-[#171927] px-2 py-2 text-[11px] font-semibold text-[#d8d9eb] hover:bg-[#24263a]">+ {label}</button>
                        ))}
                      </div>
                      {!studio && extraProps}
                    </PanelSection>
                    <PanelSection icon={<Layers aria-hidden="true" className="size-4" />} title="Layers">

                      <ul aria-label="Layers" className="space-y-1">
                        {[...PART_KEYS].reverse().map((key) => {
                          const a = layout.parts?.[key];
                          const on = selEl === `p:${key}`;
                          return (
                            <li key={key} className={`flex items-center gap-1 rounded-lg border px-2 py-1 ${on ? "border-[#8d4bff] bg-[#1d1840]" : "border-[#26283b]"}`}>
                              <button type="button" onClick={() => setSelEl(`p:${key}`)} aria-pressed={on} className={`min-w-0 flex-1 truncate py-1 text-left text-[12px] font-medium ${a?.hidden ? "text-[#6f7288] line-through" : "text-[#e4e3f3]"}`}>{labelOf(key)}</button>
                              <button type="button" onClick={() => patchPart(key, { hidden: !a?.hidden })} aria-label={a?.hidden ? `Show ${labelOf(key)}` : `Hide ${labelOf(key)}`} className="grid size-7 place-items-center rounded-md text-[#aeb0c4] hover:bg-[#24263a]">{a?.hidden ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}</button>
                              <button type="button" onClick={() => patchPart(key, { locked: !a?.locked })} aria-label={a?.locked ? `Unlock ${labelOf(key)}` : `Lock ${labelOf(key)}`} className={`grid size-7 place-items-center rounded-md hover:bg-[#24263a] ${a?.locked ? "text-[#ffb020]" : "text-[#aeb0c4]"}`}>{a?.locked ? <Lock aria-hidden="true" className="size-4" /> : <Unlock aria-hidden="true" className="size-4" />}</button>
                            </li>
                          );
                        })}
                        <li className={`flex items-center rounded-lg border px-2 py-1 ${selEl === "logo" ? "border-[#8d4bff] bg-[#1d1840]" : "border-[#26283b]"}`}>
                          <button type="button" onClick={() => setSelEl("logo")} aria-pressed={selEl === "logo"} className="min-w-0 flex-1 py-1 text-left text-[12px] font-medium text-[#e4e3f3]">Logo</button>
                          <button type="button" onClick={() => setLayout((l) => ({ ...l, noLogo: !l.noLogo }))} className="text-[11px] font-semibold text-[#c9a8ff]">{layout.noLogo ? "Show" : "Hide"}</button>
                        </li>
                      </ul>
                    </PanelSection>
                  </>
                )}

                <PanelSection icon={<TypeIcon aria-hidden="true" className="size-4" />} title="Card text" defaultOpen>
                  <div className="grid gap-2.5">
                    {([["school", "Institute / company name"], ["place", "City / location"], ["session", "Session / year"]] as const).map(([key, label]) => (
                      <label key={key} className="min-w-0 text-[11px] font-medium text-[#aeb0c4]">
                        {label}
                        <input value={shared[key]} onChange={(event) => updateDetail(key, event.target.value)} className={`${fieldClass} mt-1`} />
                      </label>
                    ))}
                  </div>
                  <label className="mt-2.5 flex items-start gap-2 text-[11px] font-medium text-[#d8d9eb]">
                    <input type="checkbox" className="mt-0.5 accent-[#8d4bff]" checked={Boolean(layout.fixedSchool)} disabled={!layout.fixedSchool && (!shared.school.trim() || shared.school === "YOUR SCHOOL")} onChange={(event) => { const on = event.target.checked; setLayout((l) => ({ ...l, fixedSchool: on })); }} />
                    School name is already set
                  </label>

                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => (Object.entries(LONG_SAMPLE) as [keyof CardDetails, string][]).forEach(([k, v]) => updateDetail(k, v))} className="rounded-xl border border-[#34364a] bg-[#171927] px-2 py-2 text-[11px] font-semibold text-[#d8d9eb] hover:bg-[#24263a]">Lamba text test</button>
                    <button type="button" onClick={() => (Object.keys(LONG_SAMPLE) as (keyof CardDetails)[]).forEach((k) => updateDetail(k, ""))} className="rounded-xl border border-[#34364a] bg-[#171927] px-2 py-2 text-[11px] font-semibold text-[#d8d9eb] hover:bg-[#24263a]">Sample wapas</button>
                  </div>
                </PanelSection>

                <PanelSection icon={<Paintbrush aria-hidden="true" className="size-4" />} title="Font & text style">
                  <select value={style.font} onChange={(event) => updateStyle("font", event.target.value as FontKey)} aria-label="Font" className={fieldClass} style={{ fontFamily: FONT_STACKS[style.font] }}>
                    {(Object.keys(FONT_STACKS) as FontKey[]).map((key) => <option key={key} value={key} style={{ fontFamily: FONT_STACKS[key] }}>{FONT_LABEL[key]}</option>)}
                  </select>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <ToggleButton active={style.bold} onClick={() => updateStyle("bold", !style.bold)}><Bold aria-hidden="true" className="size-4" /> Bold</ToggleButton>
                    <ToggleButton active={style.italic} onClick={() => updateStyle("italic", !style.italic)}><Italic aria-hidden="true" className="size-4" /> Italic</ToggleButton>
                    <ToggleButton active={style.uppercase} onClick={() => updateStyle("uppercase", !style.uppercase)}><span aria-hidden="true" className="text-[11px] font-bold">AA</span> Caps</ToggleButton>
                  </div>
                  <label className="mt-3 block text-[11px] font-medium text-[#aeb0c4]">
                    Heading size ({Math.round(style.headingScale * 100)}%)
                    <input type="range" min={0.6} max={1.2} step={0.05} value={style.headingScale} onChange={(event) => updateStyle("headingScale", Number(event.target.value))} className="mt-1 w-full accent-[#8d4bff]" />
                  </label>
                </PanelSection>

                <PanelSection icon={<Palette aria-hidden="true" className="size-4" />} title="Colors">
                  <p className="mb-2 text-[11px] font-medium text-[#aeb0c4]">Quick themes</p>
                  <div className="mb-3 flex flex-wrap gap-2">
                    {THEMES.map((t) => (
                      <button key={t.name} type="button" title={t.name} aria-label={`${t.name} theme`} onClick={() => setStyle((c) => ({ ...c, primary: t.primary, secondary: t.secondary, heading: t.heading, nameColor: t.nameColor }))}
                        className={`size-8 rounded-full border-2 transition hover:scale-110 ${style.primary === t.primary && style.secondary === t.secondary ? "border-white" : "border-[#34364a]"}`} style={{ background: `linear-gradient(135deg, ${t.primary}, ${t.secondary})` }} />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <ColorField label="Main color" value={style.primary} onChange={(v) => updateStyle("primary", v)} />
                    <ColorField label="Second color" value={style.secondary} onChange={(v) => updateStyle("secondary", v)} />
                    <ColorField label="Heading" value={style.heading} onChange={(v) => updateStyle("heading", v)} />
                    <ColorField label="Student name" value={style.nameColor} onChange={(v) => updateStyle("nameColor", v)} />
                    <ColorField label="Other text" value={style.text} onChange={(v) => updateStyle("text", v)} />
                    <button type="button" onClick={() => setStyle(DEFAULT_STYLE)} className="rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-[11px] font-semibold text-[#c9a8ff] hover:bg-[#24263a]">Reset style</button>
                  </div>

                </PanelSection>

                <PanelSection icon={<ImagePlus aria-hidden="true" className="size-4" />} title="Logo & signature">
                  <div className="grid grid-cols-2 gap-2">
                    {([["logo", "Logo", Boolean(common.logo)], ["signature", "Signature", Boolean(common.signature)]] as const).map(([key, label, added]) => (
                      <div key={key} className="flex flex-col gap-1.5">
                        <label className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border bg-[#171927] px-2 py-3 text-center text-[11px] font-semibold text-[#d8d9eb] transition hover:border-[#8d4bff] ${added ? "border-emerald-700/60" : "border-[#34364a]"}`}>
                          <ImagePlus aria-hidden="true" className={`size-5 ${added ? "text-emerald-300" : "text-[#c9a8ff]"}`} />
                          {added ? `Change ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`}
                          <input type="file" accept="image/*" className="sr-only" onChange={(event) => void chooseImage(key, event)} />
                        </label>
                        {added && <button type="button" onClick={() => setCommon((c) => ({ ...c, [key]: null }))} className="text-[11px] font-semibold text-red-300 hover:underline">Remove {label.toLowerCase()}</button>}
                      </div>
                    ))}
                  </div>

                  <h3 className="mb-1 mt-4 text-[11px] font-semibold uppercase tracking-[.12em] text-[#9a9a90]">Logo position</h3>
                  {([["x", "Left ↔ Right"], ["y", "Up ↕ Down"], ["r", "Size"]] as const).map(([key, label]) => (
                    <label key={key} className="mt-2 block text-[11px] font-medium text-[#aeb0c4]">
                      {label}
                      <input type="range" min={LAYOUT_LIMITS[key][0]} max={key === "x" && horizontal ? 1505 : LAYOUT_LIMITS[key][1]} value={layout[key]} onChange={(event) => setLayout((l) => ({ ...l, [key]: Number(event.target.value) }))} className="mt-1 w-full accent-[#8d4bff]" />
                    </label>
                  ))}
                  <button type="button" onClick={() => setLayout((l) => ({ ...(l.o === "h" ? DEFAULT_LAYOUT_H : DEFAULT_LAYOUT), sector: l.sector, square: l.square, noLogo: l.noLogo, fixedSchool: l.fixedSchool, parts: l.parts }))} className="mt-2 text-[11px] font-semibold text-[#c9a8ff] hover:underline">Reset logo position</button>
                </PanelSection>
              </div>

            </>
          )}

          {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-900/70 bg-emerald-950/50 p-3 text-xs text-emerald-200">{notice}</p>}
          {error && <p role="alert" className="mt-4 rounded-xl border border-red-900/70 bg-red-950/50 p-3 text-xs text-red-200">{error}</p>}
        </aside>
        </ToolContext.Provider>
        {studio && (
          <aside aria-label="Selected item settings" className="order-4 shrink-0 border-t border-[#26283b] bg-[#10121f] p-4 lg:min-h-0 lg:overflow-y-auto lg:border-l lg:border-t-0">
            <h2 className="mb-3 text-sm font-bold">{selPartKey ? labelOf(selPartKey) : selExtra ? "Selected item" : selEl === "logo" ? "Logo" : "Properties"}</h2>
            {partProps}
            {extraProps}
            {selEl === "logo" && (
              <div className="space-y-3">
                {([["x", "Left ↔ Right"], ["y", "Up ↕ Down"], ["r", "Size"]] as const).map(([key, label]) => (
                  <label key={key} className="block text-[11px] font-medium text-[#aeb0c4]">{label}
                    <input type="range" className="mt-1 w-full accent-[#8d4bff]" min={LAYOUT_LIMITS[key][0]} max={key === "x" && horizontal ? 1505 : LAYOUT_LIMITS[key][1]} value={layout[key]} onChange={(event) => setLayout((l) => ({ ...l, [key]: Number(event.target.value) }))} />
                  </label>
                ))}
                <button type="button" onClick={() => setLayout((l) => ({ ...l, noLogo: !l.noLogo }))} className="w-full rounded-xl border border-[#34364a] bg-[#171927] py-2 text-xs font-semibold">{layout.noLogo ? "Show logo" : "Hide logo"}</button>
              </div>
            )}
            {!selPartKey && !selExtra && selEl !== "logo" && <p className="text-[11px] leading-relaxed text-[#9699af]">Select an item on the card to edit it.</p>}
          </aside>
        )}
      </div>
      {nameDialog && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4" onClick={() => setNameDialog(false)}>
          <form role="dialog" aria-modal="true" aria-label="Save template" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") setNameDialog(false); }}
            onSubmit={(e) => { e.preventDefault(); const n = tplName.trim(); if (!n) return; setNameDialog(false); void saveOrgTemplate(n); }}
            className="w-full max-w-sm rounded-2xl border border-[#34364a] bg-[#10121f] p-5 text-[#f5f4ff] shadow-2xl">
            <h3 className="text-sm font-bold">Save template</h3>

            <input autoFocus value={tplName} onChange={(e) => setTplName(e.target.value)} maxLength={60} placeholder="Template name" aria-label="Template name" className={`${fieldClass} mt-3`} />
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setNameDialog(false)} className={headerButton}>Cancel</button>
              <button type="submit" disabled={!tplName.trim() || busy} className="flex items-center gap-2 rounded-xl bg-[#661cff] px-4 py-2 text-sm font-semibold text-white hover:bg-[#7a3aff] disabled:opacity-50"><Save aria-hidden="true" className="size-4" /> Save</button>
            </div>
          </form>
        </div>
      )}
      {sendOpen && !school && <SendDialog defaultLabel={shared.school} build={buildOrderPayload} onClose={() => setSendOpen(false)} />}
    </section>
  );
}

const STATUS_SHORT: Record<OrderStatus, string> = { awaiting: "Reopen for customer", submitted: "Data received", printing: "Printing", delivered: "Delivered" };

/* collapsible section used in the "Design card" panel */
const TOOLS = [["templates", "Templates", Palette], ["background", "Background", Upload], ["elements", "Elements", MousePointer2], ["text", "Text", TypeIcon], ["colors", "Colors", Paintbrush], ["logo", "Logo", ImagePlus], ["layers", "Layers", Layers], ["saved", "Saved", LayoutTemplate]] as const;
type ToolKey = (typeof TOOLS)[number][0];
const SECTION_TOOL: Record<string, ToolKey> = { "Start from a design": "templates", "Background design": "background", "Card elements": "elements", "Card text": "text", "Font & text style": "text", Colors: "colors", "Logo & signature": "logo", Layers: "layers", "Saved templates": "saved" };
const ToolContext = createContext<ToolKey | null>(null);

function PanelSection({ icon, title, defaultOpen = false, forceOpen = false, children }: { icon: ReactNode; title: string; defaultOpen?: boolean; forceOpen?: boolean; children: ReactNode }) {
  const tool = useContext(ToolContext);
  const [open, setOpen] = useState(defaultOpen);
  const [prevForce, setPrevForce] = useState(forceOpen);
  if (forceOpen !== prevForce) { setPrevForce(forceOpen); if (forceOpen) setOpen(true); } // selected element => section khul jaye
  // studio layout: left rail se chuna hua section hi dikhta hai, hamesha khula
  if (tool) return SECTION_TOOL[title] === tool ? <section><h3 className="mb-3 text-sm font-bold text-[#f1f0fa]">{title}</h3>{children}</section> : null;
  return (
    <section className="overflow-hidden rounded-xl border border-[#26283b] bg-[#12142200]">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-3 px-3.5 py-3 text-left">
        <span className="shrink-0 text-[#c9a8ff]">{icon}</span>
        <span className="min-w-0 flex-1">
          <b className="block text-[13px] font-semibold text-[#f1f0fa]">{title}</b>
        </span>
                <ChevronDown aria-hidden="true" className={`size-4 shrink-0 text-[#9699af] transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="border-t border-[#26283b] px-3.5 pb-4 pt-3.5">{children}</div>}
    </section>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-2 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-[11px] font-medium text-[#aeb0c4]">
      {label}
      <input type="color" value={value} onChange={(event) => onChange(event.target.value)} className="h-7 w-10 cursor-pointer rounded border-0 bg-transparent p-0" />
    </label>
  );
}

function ToggleButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-semibold transition ${active ? "border-[#8d4bff] bg-[#661cff] text-white" : "border-[#34364a] bg-[#171927] text-[#d8d9eb] hover:bg-[#24263a]"}`}>
      {children}
    </button>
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
      setError(messageOf(reason, "Couldn't create the link."));
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { setError("Couldn't copy. Select the link and copy it."); }
  };
  const field = "w-full rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2.5 text-sm text-[#f1f0fa] outline-none focus:border-[#8d4bff]";

  return (
    <div className="fixed inset-0 z-[120] grid place-items-center bg-black/70 p-4" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Send to customer" className="w-full max-w-md rounded-2xl border border-[#34364a] bg-[#0e101c] p-5 text-[#f5f4ff] shadow-2xl">
        <h2 className="text-base font-bold">{link ? "Link ready" : "Send to customer"}</h2>
        {!link ? (
          <>

            <label className="mt-4 block text-[11px] font-medium text-[#aeb0c4]">Customer / order name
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
// onCard diya ho to PDF save nahi hoti, sirf card ki image milti hai (order page ka preview)
export async function buildOrderPdf(order: PublicOrder, only?: string[], onCard?: (image: string) => void): Promise<number> {
  const { W: CARD_WIDTH, H: CARD_HEIGHT } = sizeOf(order.template.layout.o);
  const flat = CARD_WIDTH > CARD_HEIGHT;
  const page: [number, number] = flat ? [CARD_MM_HEIGHT, CARD_MM_WIDTH] : [CARD_MM_WIDTH, CARD_MM_HEIGHT];
  const pdf = new jsPDF({ orientation: flat ? "landscape" : "portrait", unit: "mm", format: page, compress: true });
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
  // template ke input fields: school wali values ek baar, student wali har card par
  const fields = order.template.fields ?? [];
  const fieldPhotos = async (list: Extra[], values: Record<string, string>) => {
    const out: Record<string, HTMLImageElement> = {};
    for (const f of list) {
      const image = f.input?.kind === "photo" && values[f.id] ? await tryLoad(values[f.id]) : undefined;
      if (image) out[f.id] = image;
    }
    return out;
  };
  const schoolValues = order.common.custom ?? {};
  const schoolPhotos = await fieldPhotos(fields.filter((f) => f.input?.scope === "school"), schoolValues);
  let missingPhotos = 0;
  const list = only ? order.students.filter((student) => only.includes(student.id)) : order.students;
  for (const [index, student] of list.entries()) {
    const photo = await tryLoad(student.photoUrl);
    if (!photo && !order.template.layout.parts?.photo?.hidden) missingPhotos += 1;
    const details: CardDetails = {
      school: order.common.school, place: order.common.place, session: order.common.session,
      name: student.name, className: student.className, father: student.father, mother: student.mother,
      dob: student.dob, mobile: student.mobile, address: student.address,
    };
    drawCard(context, details, { background, photo, logo, signature: (await tryLoad(student.signatureUrl ?? null)) ?? signature }, true, order.template.layout, order.template.style ?? DEFAULT_STYLE);
    if (fields.length) {
      const studentValues = student.custom ?? {};
      const studentPhotos = await fieldPhotos(fields.filter((f) => f.input?.scope !== "school"), studentValues);
      drawFields(context, fields, { ...schoolValues, ...studentValues }, { ...schoolPhotos, ...studentPhotos });
    }
    onCard?.(canvas.toDataURL("image/jpeg", 0.85));
    if (index > 0) pdf.addPage(page, flat ? "landscape" : "portrait");
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", 0, 0, page[0], page[1]);
    await new Promise((resolve) => window.setTimeout(resolve, 0));
  }
  if (!onCard) pdf.save(`${order.label.trim().replace(/[^\w-]+/g, "_") || "ID_Cards"}_ID_Cards.pdf`);
  return missingPhotos;
}