/* Lanyard design engine: every design is drawn in "strip units" (1275 x 54 per half).
   The right half of a real lanyard print is the same artwork rotated 180 degrees. */
/* eslint-disable @typescript-eslint/no-explicit-any */

export type LogoSource = HTMLImageElement | HTMLCanvasElement;
export type LanyardState = {
  tpl: number; name: string; sub: string; font: string; upper: boolean; showSub: boolean;
  textScale: number; logoScale: number; logoShape: "original" | "rounded" | "circle"; keyWhite: boolean;
  art?: HTMLImageElement | null; logoImg: LogoSource | null; bg: string; metal: "silver" | "gold" | "black"; card: boolean; sway: boolean;
};
export type Template = {
  name: string;
  colors: [string, string][];
  draw: (ctx: CanvasRenderingContext2D, c: string[]) => void;
  cur: string[];
};
type Ctx = CanvasRenderingContext2D;

export const HW = 1275;
export const H = 54;

export const FONTS = [
  { key:'Montserrat',       label:'Montserrat (bold sans)',  weight:800, stack:'"Montserrat", "Arial Black", Arial, sans-serif' },
  { key:'Poppins',          label:'Poppins',                 weight:700, stack:'"Poppins", Arial, sans-serif' },
  { key:'Playfair Display', label:'Playfair (serif)',        weight:800, stack:'"Playfair Display", Georgia, serif' },
  { key:'Cinzel',           label:'Cinzel (classic caps)',   weight:700, stack:'"Cinzel", Georgia, serif' },
  { key:'Roboto Slab',      label:'Roboto Slab',             weight:800, stack:'"Roboto Slab", Georgia, serif' },
  { key:'Oswald',           label:'Oswald (condensed)',      weight:600, stack:'"Oswald", "Arial Narrow", sans-serif' },
  { key:'Bebas Neue',       label:'Bebas Neue (tall)',       weight:400, stack:'"Bebas Neue", Impact, sans-serif' },
  { key:'Arial',            label:'Arial',                   weight:700, stack:'Arial, Helvetica, sans-serif' },
];
export const FONT_BY_KEY: Record<string, (typeof FONTS)[number]> = Object.fromEntries(FONTS.map(f => [f.key, f]));

export const st: LanyardState = {
  tpl: 0,
  name: 'YOUR COMPANY NAME',
  sub: 'TAGLINE OR SUB TITLE HERE',
  font: 'Montserrat',
  upper: true, showSub: true,
  textScale: 1, logoScale: 1, logoShape: 'original', keyWhite: false,
  logoImg: null,
  bg: '#e9edf3', metal: 'silver', card: false, sway: true,
};

export const fmt = (s: string) => st.upper ? String(s).toUpperCase() : String(s);

/* ---------- small drawing helpers ---------- */
function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number){
  r = Math.min(r, w/2, h/2);
  ctx.beginPath();
  ctx.moveTo(x+r, y); ctx.arcTo(x+w, y, x+w, y+h, r); ctx.arcTo(x+w, y+h, x, y+h, r);
  ctx.arcTo(x, y+h, x, y, r); ctx.arcTo(x, y, x+w, y, r); ctx.closePath();
}
function hgrad(ctx: Ctx, x0: number, x1: number, stops: [number, string][]){
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}
function slash(ctx: Ctx, x: number, w: number, skew: number, color: string){
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x + skew, 0); ctx.lineTo(x + skew + w, 0); ctx.lineTo(x + w, H); ctx.lineTo(x, H);
  ctx.closePath(); ctx.fill();
}
function rng(seed: number){ return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- logo ---------- */
export function drawLogo(ctx: Ctx, cx: number, cy: number, size: number, ring = '#1b2a6b'){
  ctx.save();
  const img = st.logoImg;
  if (img){
    const iw = img.width, ih = img.height;
    if (st.logoShape === 'circle'){
      ctx.beginPath(); ctx.arc(cx, cy, size/2, 0, Math.PI*2); ctx.clip();
      const sc = Math.max(size/iw, size/ih);
      ctx.drawImage(img, cx - iw*sc/2, cy - ih*sc/2, iw*sc, ih*sc);
    } else {
      const sc = Math.min(size/iw, size/ih), w = iw*sc, h = ih*sc;
      if (st.logoShape === 'rounded'){ rr(ctx, cx - w/2, cy - h/2, w, h, Math.min(w, h)*.2); ctx.clip(); }
      ctx.drawImage(img, cx - w/2, cy - h/2, w, h);
    }
  } else {
    // placeholder monogram
    ctx.beginPath(); ctx.arc(cx, cy, size/2, 0, Math.PI*2);
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = Math.max(1.5, size*.06); ctx.strokeStyle = ring; ctx.stroke();
    const ch = (st.name.match(/[A-Za-z0-9]/) || ['L'])[0].toUpperCase();
    ctx.fillStyle = ring; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `800 ${size*.52}px "Montserrat", Arial, sans-serif`;
    ctx.fillText(ch, cx, cy + size*.03);
  }
  ctx.restore();
}

/* ---------- text ---------- */
function textLayout(ctx: Ctx, maxW: number, sizeMul = 1): any{
  const f = FONT_BY_KEY[st.font];
  const name = fmt(st.name.trim() || ' ');
  const sub = st.showSub ? fmt(st.sub.trim()) : '';
  const fs0 = 100;
  ctx.font = `${f.weight} ${fs0}px ${f.stack}`;
  const mw = Math.max(1, ctx.measureText(name).width);
  const base = (sub ? 21 : 25) * st.textScale * sizeMul;
  const fs = Math.min(base, fs0 * maxW / mw);
  const nameW = mw * fs / fs0;
  const lay: any = { name, sub, fs, nameW, capH: fs*.72, f, fsSub:0, subW:0, subH:0, gapV:0, extra:0, w:nameW };
  if (sub){
    let fsSub = Math.min(fs*.42, 10*st.textScale);
    ctx.font = `700 ${fsSub}px ${f.stack}`;
    let sw = ctx.measureText(sub).width;
    if (sw > nameW){ fsSub *= nameW / sw; sw = nameW; }
    const gaps = Math.max(0, sub.length - 1);
    let extra = gaps ? (nameW - sw) / gaps : 0;
    extra = Math.min(Math.max(extra, 0), fsSub*.5);
    lay.fsSub = fsSub; lay.extra = extra; lay.subW = sw + extra*gaps;
    lay.subH = fsSub*.72; lay.gapV = fs*.16; lay.w = Math.max(nameW, lay.subW);
  }
  return lay;
}
function drawText(ctx: Ctx, lay: any, x: number, cy: number, color: string, align: CanvasTextAlign = 'left', stroke: { c: string; w: number } | null = null){
  const total = lay.capH + (lay.sub ? lay.gapV + lay.subH : 0);
  const top = cy - total/2;
  ctx.save();
  ctx.textBaseline = 'alphabetic'; ctx.textAlign = align;
  ctx.font = `${lay.f.weight} ${lay.fs}px ${lay.f.stack}`;
  if (stroke){ ctx.lineJoin = 'round'; ctx.lineWidth = stroke.w; ctx.strokeStyle = stroke.c; ctx.strokeText(lay.name, x, top + lay.capH); }
  ctx.fillStyle = color; ctx.fillText(lay.name, x, top + lay.capH);
  if (lay.sub){
    ctx.font = `700 ${lay.fsSub}px ${lay.f.stack}`; ctx.textAlign = 'left';
    const y = top + lay.capH + lay.gapV + lay.subH;
    let cx = align === 'center' ? x - lay.subW/2 : x;
    if (align === 'center' && lay.subW < lay.nameW) cx = x - lay.subW/2;
    for (const ch of lay.sub){
      if (stroke){ ctx.lineWidth = stroke.w*.6; ctx.strokeStyle = stroke.c; ctx.strokeText(ch, cx, y); }
      ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + lay.extra;
    }
  }
  ctx.restore();
}

/* brand = logo + name (+ tagline) placed inside a region */
function brand(ctx: Ctx, o: any){
  const { x, w, color, stroke = null, ring } = o;
  const cy = H/2;
  if (o.logoBox){                       // logo in white box, text to the right
    ctx.fillStyle = o.boxFill || '#fff'; ctx.fillRect(x, 0, o.logoBox, H);
    drawLogo(ctx, x + o.logoBox/2, cy, Math.min(o.logoBox - 8, H - 8) * st.logoScale, ring);
    const lay = textLayout(ctx, w - o.logoBox - 10, o.size);
    drawText(ctx, lay, x + o.logoBox + 8, cy, color, 'left', stroke);
    return;
  }
  if (o.noLogo){                        // centred text only
    const lay = textLayout(ctx, w, o.size);
    drawText(ctx, lay, x + w/2, cy, color, 'center', stroke);
    return;
  }
  const L = Math.min(52, 38 * st.logoScale), gap = 8;
  const lay = textLayout(ctx, w - L - gap, o.size);
  const group = L + gap + lay.w;
  const sx = x + (w - group)/2;
  drawLogo(ctx, sx + L/2, cy, L, ring);
  drawText(ctx, lay, sx + L + gap, cy, color, 'left', stroke);
}

/* ---------- THE 9 DESIGNS ---------- */
function satyamDraw(ctx: Ctx, c: string[], deco: string){
  const [left, m1, m2, txt, box] = c;
  // panels
  ctx.fillStyle = left; ctx.fillRect(0, 0, 172, H);
  ctx.fillStyle = m1;   ctx.fillRect(233, 0, 240, H);
  ctx.fillStyle = hgrad(ctx, 534, 890, [[0, m1], [1, m2]]); ctx.fillRect(534, 0, 356, H);
  ctx.fillStyle = m2;   ctx.fillRect(950, 0, HW - 950, H);
  const r = rng(7);
  if (deco === 'stars'){
    for (let i = 0; i < 38; i++){ ctx.fillStyle = `rgba(255,255,255,${.25 + r()*.6})`; ctx.beginPath(); ctx.arc(r()*172, r()*H, .5 + r()*1.1, 0, 7); ctx.fill(); }
    for (let i = 0; i < 18; i++){ ctx.fillStyle = `rgba(255,255,255,${.1 + r()*.25})`; ctx.beginPath(); ctx.arc(950 + r()*(HW-950), r()*H, .8 + r()*1.8, 0, 7); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.beginPath(); ctx.arc(1120, 20, 48, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(1030, 50, 36, 0, 7); ctx.fill();
  } else {
    ctx.lineWidth = .9;
    for (let k = 0; k < 9; k++){
      ctx.strokeStyle = `rgba(190,215,255,${.18 + (k%3)*.07})`;
      for (const [x0, x1] of [[0, 172], [950, HW]]){
        ctx.beginPath();
        for (let x = x0; x <= x1; x += 4){ const y = 6 + k*5.2 + Math.sin(x*.045 + k*.7)*3.2; if (x === x0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.beginPath(); ctx.arc(700, 40, 70, 0, 7); ctx.fill();
  }
  // white logo boxes
  [172, 473, 890].forEach(x => {
    ctx.fillStyle = box; ctx.fillRect(x, 0, 61, H);
    drawLogo(ctx, x + 30.5, H/2, Math.min(50, 44*st.logoScale), '#1b2a6b');
  });
  // texts
  brand(ctx, { x: 241, w: 224, noLogo: true, color: txt, size: .95 });
  brand(ctx, { x: 544, w: 336, noLogo: true, color: txt, size: .95 });
}

export const TEMPLATES: Template[] = [
  { cur: [], name: 'Wave Stripe',
    colors: [['Start','#0a0d2c'],['Blend','#2a3fa6'],['Panel','#00a651'],['Slash 1','#1b90e0'],['Slash 2','#b38b5a'],['Slash 3','#2a56c6'],['Text','#ffffff']],
    draw(ctx: Ctx, c: string[]){
      ctx.fillStyle = hgrad(ctx, 0, 640, [[0, c[0]], [.4, c[0]], [1, c[1]]]); ctx.fillRect(0, 0, 660, H);
      slash(ctx, 508, 16, 30, c[3]); slash(ctx, 531, 25, 30, c[4]); slash(ctx, 563, 34, 30, c[5]);
      ctx.fillStyle = c[2]; ctx.beginPath(); ctx.moveTo(627, 0); ctx.lineTo(HW, 0); ctx.lineTo(HW, H); ctx.lineTo(597, H); ctx.closePath(); ctx.fill();
      brand(ctx, { x: 127, w: 250, color: c[6] });
      brand(ctx, { x: 663, w: 250, color: c[6] });
    } },
  { cur: [], name: 'Gradient Lines',
    colors: [['Left','#e5192b'],['Middle','#3b2f9f'],['Right','#8f2aa6'],['Lines','#ffffff'],['Text','#ffffff']],
    draw(ctx: Ctx, c: string[]){
      ctx.fillStyle = hgrad(ctx, 0, HW, [[0, c[0]], [.1, c[1]], [.55, c[1]], [1, c[2]]]); ctx.fillRect(0, 0, HW, H);
      ctx.strokeStyle = c[3]; ctx.lineWidth = 1.1;
      [[0, 155], [505, 685], [1070, 1225]].forEach(([a, b]) => {
        for (let y = 5; y < H - 3; y += 3.6){ ctx.globalAlpha = .85; ctx.beginPath(); ctx.moveTo(a, y); ctx.lineTo(b, y); ctx.stroke(); }
      });
      ctx.globalAlpha = 1;
      brand(ctx, { x: 165, w: 342, color: c[4], size: 1.1 });
      brand(ctx, { x: 702, w: 343, color: c[4], size: 1.1 });
    } },
  { cur: [], name: 'Fade with Logo Box',
    colors: [['Dark','#16286f'],['Light','#eaf6ff'],['Mid blue','#5b86e6'],['End','#3b2f8f'],['Text','#e61e2a'],['Box','#ffffff']],
    draw(ctx: Ctx, c: string[]){
      ctx.fillStyle = hgrad(ctx, 0, HW, [[0, c[0]], [.09, c[0]], [.36, c[2]], [.46, c[1]], [.58, c[1]], [.82, c[3]], [1, c[3]]]); ctx.fillRect(0, 0, HW, H);
      const r = rng(3); ctx.strokeStyle = 'rgba(160,200,255,.28)'; ctx.lineWidth = .8;
      for (let i = 0; i < 12; i++){ ctx.beginPath(); let x = r()*30, y = r()*H; ctx.moveTo(x, y); for (let k = 0; k < 4; k++){ x += 10 + r()*18; y += (r()-.5)*18; ctx.lineTo(x, y); } ctx.stroke(); }
      const st2: { c: string; w: number } = { c: 'rgba(255,255,255,.85)', w: 1.6 };
      [[117, 275], [493, 275], [870, 280]].forEach(([x, w]) => brand(ctx, { x, w, logoBox: 46, boxFill: c[5], color: c[4], stroke: st2, ring: c[0] }));
    } },
  { cur: [], name: 'Blue to Black',
    colors: [['Left','#2b66ad'],['Right','#0e0e10'],['Text','#ffffff']],
    draw(ctx: Ctx, c: string[]){
      ctx.fillStyle = hgrad(ctx, 0, HW, [[0, c[0]], [.52, c[1]], [1, c[1]]]); ctx.fillRect(0, 0, HW, H);
      brand(ctx, { x: 127, w: 250, color: c[2] });
      brand(ctx, { x: 505, w: 250, color: c[2] });
      brand(ctx, { x: 881, w: 250, color: c[2] });
    } },
  { cur: [], name: 'Tricolor on Grey',
    colors: [['Base','#a9a6a6'],['Top','#f6b800'],['Middle','#1f9d3b'],['Bottom','#2146a8'],['Text','#2a4ea0']],
    draw(ctx: Ctx, c: string[]){
      ctx.fillStyle = c[0]; ctx.fillRect(0, 0, HW, H);
      [[0, 183], [512, 183]].forEach(([x, w]) => {
        ctx.fillStyle = c[1]; ctx.fillRect(x, 0, w, H/3 + .5);
        ctx.fillStyle = c[2]; ctx.fillRect(x, H/3, w, H/3 + .5);
        ctx.fillStyle = c[3]; ctx.fillRect(x, 2*H/3, w, H/3);
      });
      brand(ctx, { x: 222, w: 250, color: c[4] });
      brand(ctx, { x: 810, w: 250, color: c[4] });
    } },
  { cur: [], name: 'Navy & Gold',
    colors: [['Navy','#1d2a73'],['Dark','#070a1c'],['Gold text','#c9971b'],['Stripe 1','#18a64a'],['Stripe 2','#f4d800'],['Stripe 3','#ffffff'],['Stripe 4','#e31b23']],
    draw(ctx: Ctx, c: string[]){
      ctx.fillStyle = hgrad(ctx, 0, HW, [[0, c[1]], [.18, c[0]], [.5, c[0]], [1, c[1]]]); ctx.fillRect(0, 0, HW, H);
      slash(ctx, 500, 15, 34, c[3]); slash(ctx, 520, 17, 34, c[4]); slash(ctx, 542, 17, 34, c[5]); slash(ctx, 564, 17, 34, c[6]);
      brand(ctx, { x: 127, w: 250, color: c[2] });
      brand(ctx, { x: 663, w: 250, color: c[2] });
    } },
  { cur: [], name: 'Logo Panels – Dusk',
    colors: [['Left panel','#0a0a22'],['Panel A','#4b2aa6'],['Panel B','#cf3aa8'],['Text','#ffe600'],['Logo box','#ffffff']],
    draw(ctx: Ctx, c: string[]){ satyamDraw(ctx, c, 'stars'); } },
  { cur: [], name: 'Logo Panels – Blue',
    colors: [['Left panel','#2848a8'],['Panel A','#2c2c9c'],['Panel B','#3a3aa8'],['Text','#ffe600'],['Logo box','#ffffff']],
    draw(ctx: Ctx, c: string[]){ satyamDraw(ctx, c, 'waves'); } },
  { cur: [], name: 'Cyan Slash',
    colors: [['Base','#00aeef'],['Slash','#2f2a97'],['Text','#ffffff']],
    draw(ctx: Ctx, c: string[]){
      ctx.fillStyle = c[0]; ctx.fillRect(0, 0, HW, H);
      [217, 843].forEach(x => { slash(ctx, x, 40, 34, c[1]); slash(ctx, x + 52, 11, 34, c[1]); slash(ctx, x + 70, 38, 34, c[1]); });
      brand(ctx, { x: 375, w: 450, color: c[2], size: 1.1 });
    } },
];
TEMPLATES.forEach(t => { t.cur = t.colors.map(x => x[1]); });

/* render one strip half into any canvas (scale = canvas.width / HW) */
export function renderHalf(canvas: HTMLCanvasElement, tpl: Template){
  const ctx = canvas.getContext('2d')!;
  const S = canvas.width / HW;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(S, S);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, HW, H); ctx.clip();
  const art = st.art;
  if (art) {
    // admin template strap par repeat hota hai
    const w = Math.max(1, (art.width / art.height) * H);
    for (let x = 0; x < HW; x += w) ctx.drawImage(art, x, 0, w, H);
    // Uploaded artwork background hai; company name, tagline aur logo uske upar alag layer mein dikhein.
    const stroke = { c: 'rgba(0,0,0,.55)', w: 1.25 };
    [[127, 250], [505, 250], [881, 250]].forEach(([x, width]) =>
      brand(ctx, { x, w: width, color: '#ffffff', stroke, ring: '#1b2a6b' }),
    );
  } else tpl.draw(ctx, tpl.cur);
  ctx.restore();
}


/* helpers used by the batch exporter (they mutate the shared engine state) */
export function applyDesign(o: { tpl: number; name: string; sub: string; font: string; colors: string[] | null; logo: LogoSource | null }) {
  st.tpl = o.tpl;
  st.name = o.name;
  st.sub = o.sub;
  st.font = o.font;
  TEMPLATES[o.tpl].cur = o.colors ? o.colors.slice() : TEMPLATES[o.tpl].colors.map((c) => c[1]);
  st.logoImg = o.logo;
}
export function snapshotColors() { return TEMPLATES.map((t) => t.cur); }
export function restoreColors(list: string[][]) { list.forEach((cur, i) => { TEMPLATES[i].cur = cur; }); }