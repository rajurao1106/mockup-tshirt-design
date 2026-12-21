import type { CardStyle } from "./idcardTypes";

/* Create Template me card par drag karke rakhe gaye extra elements (image / text) ko canvas par banata hai.
   Coordinates ID card canvas ke hain: 1000 x 1585. */
export const FONT = "Inter, Arial, sans-serif";
const W = 1000;
const H = 1585;

export type Extra = {
  id: string;
  type: "text" | "image";
  x: number; y: number; w: number; h: number;
  text?: string; size?: number; color?: string; bold?: boolean; align?: "left" | "center" | "right";
  kind?: "shape" | "qr";
  src?: string; radius?: number; // radius: percent (50 = gol)
};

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
  measureCtx ??= document.createElement("canvas").getContext("2d");
  if (!measureCtx) return (el.size ?? 40) * 1.15;
  measureCtx.font = fontOf(el);
  return wrap(measureCtx, el.text ?? "", el.w).length * (el.size ?? 40) * 1.15;
}

/** Extras ko ctx par bana deta hai (ctx par scale pehle se laga ho sakta hai) */
export async function drawExtras(ctx: CanvasRenderingContext2D, extras: Extra[]) {
  for (const el of extras) {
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