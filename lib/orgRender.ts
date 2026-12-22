import type { CardStyle } from "./idcardTypes";

/* Create Template me card par drag karke rakhe gaye extra elements (image / text) ko canvas par banata hai.
   Coordinates ID card canvas ke hain: 1000 x 1585. */
export const FONT = "Inter, Arial, sans-serif";
const W = 1000;
const H = 1585;

// Customer input: designer ne jo element "input" banaya, uski value customer / student bharega.
// Ye element template ke background mein bake NAHI hota; card banate waqt value uski jagah par draw hoti hai.
export type InputSpec = {
  label: string;                  // form aur Excel column ka naam (template ke andar unique)
  kind: "text" | "photo";
  scope: "student" | "school";     // student: har student bharega, school: school ek baar bharega
  required?: boolean;
  sample?: string;                // designer preview / sample Excel ke liye
  fixed?: boolean;                // school name pehle se add hai: form mein nahi poochhte, card par `sample` chhapta hai
};

export type Extra = {
  id: string;
  type: "text" | "image";
  x: number; y: number; w: number; h: number;
  text?: string; size?: number; color?: string; bold?: boolean; align?: "left" | "center" | "right";
  kind?: "shape" | "qr" | "photo";
  src?: string; radius?: number; // radius: percent (50 = gol)
  input?: InputSpec;             // text input: `text` = value se pehle ka prefix (jaise "Blood Group : ")
};

// Designer mein photo input ki jagah dikhane ke liye grey box (card par print nahi hota)
export const PHOTO_PLACEHOLDER = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="350" height="430" viewBox="0 0 350 430"><rect width="350" height="430" fill="#e4e5ee"/><circle cx="175" cy="160" r="62" fill="#b9bbcd"/><path d="M50 400c0-82 56-130 125-130s125 48 125 130z" fill="#b9bbcd"/></svg>',
);

/** Template ke extras mein se customer-input wale */
export const inputsOf = (list: Extra[]) => list.filter((e) => e.input && !e.input.fixed);
/** Template ke extras mein se fixed wale (background mein bake hote hain) */
export const fixedOf = (list: Extra[]) => list
  .filter((e) => !e.input || e.input.fixed)
  .map((e) => (e.input ? { ...e, text: `${e.text ?? ""}${e.input.sample ?? ""}`, input: undefined } : e));

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image"));
    img.src = src;
  });
}

function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s, sh = h / s;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const test = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(test).width > maxW) { lines.push(line); line = word; } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

const fontOf = (el: Extra) => `${el.bold ? 800 : 500} ${el.size ?? 40}px ${FONT}`;

let measureCtx: CanvasRenderingContext2D | null = null;
/** Text element ki height (selection box ke liye) */
export function textHeight(el: Extra): number {
  if (el.input) return (el.size ?? 40) * 1.15; // input text ek line mein fit hota hai
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return (el.size ?? 40) * 1.15;
  measureCtx.font = fontOf(el);
  return wrap(measureCtx, el.text ?? "", el.w).length * (el.size ?? 40) * 1.15;
}

/** Extras ko ctx par bana deta hai (ctx par scale pehle se laga ho sakta hai) */
export async function drawExtras(ctx: CanvasRenderingContext2D, extras: Extra[]) {
  for (const el of extras) {
    if (el.input) continue; // input fields background mein nahi judte, drawFields() unhe student ke data se draw karta hai
    if (el.type === "text") {
      const size = el.size ?? 40;
      ctx.font = fontOf(el);
      ctx.fillStyle = el.color ?? "#1b1d2e";
      ctx.textBaseline = "top";
      const align = el.align ?? "left";
      ctx.textAlign = align;
      const x = align === "left" ? el.x : align === "center" ? el.x + el.w / 2 : el.x + el.w;
      wrap(ctx, el.text ?? "", el.w).forEach((line, i) => ctx.fillText(line, x, el.y + i * size * 1.15));
    } else if (el.src) {
      const img = await loadImage(el.src);
      ctx.save();
      ctx.beginPath();
      const r = (Math.min(el.w, el.h) * (el.radius ?? 0)) / 100;
      if (r > 0 && "roundRect" in ctx) ctx.roundRect(el.x, el.y, el.w, el.h, r); else ctx.rect(el.x, el.y, el.w, el.h);
      ctx.clip();
      cover(ctx, img, el.x, el.y, el.w, el.h);
      ctx.restore();
    }
  }
}

function drawWaves(ctx: CanvasRenderingContext2D, style: CardStyle) {
  const top = ctx.createLinearGradient(0, 0, 540, 340);
  top.addColorStop(0, style.primary);
  top.addColorStop(1, style.secondary);
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(560, 0);
  ctx.bezierCurveTo(420, 120, 180, 90, 0, 340);
  ctx.closePath();
  ctx.fill();
  const bottom = ctx.createLinearGradient(460, 1585, 1000, 1185);
  bottom.addColorStop(0, style.secondary);
  bottom.addColorStop(1, style.primary);
  ctx.fillStyle = bottom;
  ctx.beginPath();
  ctx.moveTo(1000, 1125);
  ctx.bezierCurveTo(930, 1305, 800, 1425, 640, 1495);
  ctx.bezierCurveTo(560, 1535, 500, 1565, 440, 1585);
  ctx.lineTo(1000, 1585);
  ctx.closePath();
  ctx.fill();
}

/** Template ka background: uploaded design (ya waves) + extras, ek image me. Student ka data editor khud upar draw karta hai. */
export async function bakeBackground({ base, extras, style, width = W, height = H }: { base: string | null; extras: Extra[]; style: CardStyle; width?: number; height?: number }): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  if (base) cover(ctx, await loadImage(base), 0, 0, width, height); else drawWaves(ctx, style);
  await drawExtras(ctx, extras);
  return canvas.toDataURL("image/jpeg", 0.92);
}

// "Father name : " jaise left-aligned rows: sabka label ek x se, ":" ek seedhi line mein, value uske baad
const ROW = /^(.*?)\s*(:)\s*$/;
type Row = { label: string; x: number; colonX: number; valueX: number; right: number };

function alignRows(ctx: CanvasRenderingContext2D, fields: Extra[]) {
  const rows = fields
    .filter((f) => f.input?.kind === "text" && (f.align ?? "left") === "left" && ROW.test(f.text ?? ""))
    .sort((a, b) => a.x - b.x);
  const groups: Extra[][] = [];
  for (const el of rows) {
    const group = groups[groups.length - 1];
    if (group && el.x - group[0].x <= 80) group.push(el); else groups.push([el]); // paas-paas wale ek column
  }
  const out = new Map<string, Row>();
  ctx.save();
  for (const group of groups) {
    if (group.length < 2) continue;
    const labels = group.map((el) => {
      ctx.font = fontOf(el);
      return { label: ROW.exec(el.text ?? "")![1], width: ctx.measureText(ROW.exec(el.text ?? "")![1]).width, colon: ctx.measureText(": ").width, gap: (el.size ?? 40) * 0.25 };
    });
    const x = group[0].x;
    const colonX = x + Math.max(...labels.map((l) => l.width + l.gap));
    const valueX = colonX + Math.max(...labels.map((l) => l.colon));
    const right = Math.max(...group.map((el) => el.x + el.w));
    group.forEach((el, i) => out.set(el.id, { label: labels[i].label, x, colonX, valueX, right }));
  }
  ctx.restore();
  return out;
}

/** Lamba text ek line mein na aaye to shabdon par todkar agli line mein le jaata hai */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  const push = (chunk: string) => { if (chunk) lines.push(chunk); };
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) { line = test; continue; }
    push(line);
    line = "";
    if (ctx.measureText(word).width <= maxWidth) { line = word; continue; }
    for (const ch of word) { // bahut lamba bina space wala shabd: akshar-akshar karke todte hain
      if (ctx.measureText(line + ch).width > maxWidth && line) { push(line); line = ch; } else line += ch;
    }
  }
  push(line);
  return lines.length ? lines : [text];
}

/** Input fields ko student / school ki values ke saath card par draw karta hai (preview aur PDF dono yahi use karte hain).
 *  values: { fieldId: text ya photo URL }, images: { fieldId: loaded photo }. placeholder=true: khali field par sample dikhta hai. */
export function drawFields(ctx: CanvasRenderingContext2D, fields: Extra[], values: Record<string, string>, images: Record<string, HTMLImageElement>, opts: { placeholder?: boolean } = {}) {
  const rows = alignRows(ctx, fields);
  for (const el of fields) {
    const spec = el.input;
    if (!spec) continue;
    ctx.save();
    if (spec.kind === "photo") {
      const img = images[el.id];
      if (img) {
        ctx.beginPath();
        const r = (Math.min(el.w, el.h) * (el.radius ?? 0)) / 100;
        if (r > 0 && "roundRect" in ctx) ctx.roundRect(el.x, el.y, el.w, el.h, r); else ctx.rect(el.x, el.y, el.w, el.h);
        ctx.clip();
        cover(ctx, img, el.x, el.y, el.w, el.h);
      }
      ctx.restore();
      continue;
    }
    const value = (values[el.id] ?? "").trim() || (opts.placeholder ? spec.sample ?? "" : "");
    const row = rows.get(el.id);
    if (row) {
      ctx.font = fontOf(el);
      ctx.fillStyle = el.color ?? "#1b1d2e";
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.fillText(row.label, row.x, el.y);
      ctx.fillText(":", row.colonX, el.y);
      // lambi value sirf apna size chhota karti hai, label aur ":" apni jagah rehte hain
      const room = Math.max(row.right - row.valueX, 1);
      // thoda chhota karte hain (max 30%), phir bhi na aaye to agli line mein wrap
      let size = el.size ?? 40;
      const floor = Math.max(20, Math.round(size * 0.7));
      while (size > floor && ctx.measureText(value).width > room) { size -= 2; ctx.font = fontOf({ ...el, size }); }
      ctx.font = fontOf({ ...el, size });
      const lines = ctx.measureText(value).width > room ? wrapLines(ctx, value, room) : [value];
      lines.forEach((line, i) => ctx.fillText(line, row.valueX, el.y + i * size * 1.15));
      ctx.restore();
      continue;
    }
    const full = `${el.text ?? ""}${value}`;
    if (full.trim()) {
      // lamba text box ke andar fit hone ke liye chhota ho jaata hai
      let size = el.size ?? 40;
      const font = (s: number) => `${el.bold ? 800 : 500} ${s}px ${FONT}`;
      ctx.font = font(size);
      const floor = Math.max(20, Math.round(size * 0.7));
      while (size > floor && ctx.measureText(full).width > el.w) { size -= 2; ctx.font = font(size); }
      ctx.font = font(size);
      ctx.fillStyle = el.color ?? "#1b1d2e";
      ctx.textBaseline = "top";
      const align = el.align ?? "left";
      ctx.textAlign = align;
      const x = align === "left" ? el.x : align === "center" ? el.x + el.w / 2 : el.x + el.w;
      const lines = ctx.measureText(full).width > el.w ? wrapLines(ctx, full, el.w) : [full];
      lines.forEach((line, i) => ctx.fillText(line, x, el.y + i * size * 1.15));
    }
    ctx.restore();
  }
}