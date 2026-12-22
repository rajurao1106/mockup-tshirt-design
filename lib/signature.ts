// Kagaz par kiye sign ki photo se background hata kar sirf ink rakhta hai (transparent PNG), browser mein hi.

/** RGBA pixels mein kagaz ko transparent karta hai. Ink ka box lautata hai; sign na mile to null. */
export function keepInkOnly(d: Uint8ClampedArray, w: number, h: number) {
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;

  // parchhai wali photo mein bhi chale, isliye har hisse ke kagaz ki roshni alag napte hain
  const size = Math.max(16, Math.round(Math.max(w, h) / 16));
  const cols = Math.ceil(w / size), rows = Math.ceil(h / size);
  const paper = new Float32Array(cols * rows);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const values: number[] = [];
    for (let y = cy * size; y < Math.min(h, (cy + 1) * size); y++)
      for (let x = cx * size; x < Math.min(w, (cx + 1) * size); x++) values.push(lum[y * w + x]);
    values.sort((a, b) => a - b);
    paper[cy * cols + cx] = values[Math.floor(values.length * 0.85)];
  }
  const at = (cx: number, cy: number) => paper[Math.min(rows - 1, Math.max(0, cy)) * cols + Math.min(cols - 1, Math.max(0, cx))];

  let count = 0, left = w, top = h, right = 0, bottom = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = x / size - 0.5, gy = y / size - 0.5;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), tx = gx - x0, ty = gy - y0;
    const bg = (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
    const i = y * w + x;
    const alpha = Math.min(1, Math.max(0, (bg - lum[i] - 22) / 40));
    d[i * 4 + 3] = Math.round(alpha * d[i * 4 + 3]);
    if (d[i * 4 + 3] > 80) {
      count++;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (count < w * h * 0.001 || count > w * h * 0.4) return null;
  const pad = 6;
  const x = Math.max(0, left - pad), y = Math.max(0, top - pad);
  return { x, y, w: Math.min(w, right + pad + 1) - x, h: Math.min(h, bottom + pad + 1) - y };
}

export async function cleanSignature(source: string): Promise<string> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Signature ki photo padhi nahi ja saki."));
    img.src = source;
  });
  const scale = Math.min(1, 1000 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Signature process nahi ho saka.");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);

  // pehle se transparent PNG ho to chhedne ki zarurat nahi
  let clear = 0;
  for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i] < 20) clear++;
  if (clear > (pixels.data.length / 4) * 0.2) return canvas.toDataURL("image/png");

  const box = keepInkOnly(pixels.data, canvas.width, canvas.height);
  if (!box) throw new Error("Sign saaf nahi dikha. Safed kagaz par dark pen se sign karke paas se photo lein.");
  ctx.putImageData(pixels, 0, 0);

  const fit = Math.min(1, 500 / Math.max(box.w, box.h));
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(box.w * fit));
  out.height = Math.max(1, Math.round(box.h * fit));
  out.getContext("2d")!.drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}