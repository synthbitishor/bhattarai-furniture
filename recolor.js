// Real-time HTML5 Canvas furniture color switcher & studio cutout engine (zero AI)
export const COLOR_SWATCHES = [
  { key: "original", label: "Original", hex: "conic-gradient(#d8b89a,#54748c,#7d5a44,#d8b89a)", swatchStyle: "background: conic-gradient(#d8b89a, #3b6978, #8c5a3c, #d8b89a)" },
  { key: "white", label: "White", hex: "#F4F2EE", target: [242, 240, 235], lRange: [0.58, 0.98] },
  { key: "black", label: "Black", hex: "#23252A", target: [38, 40, 45], lRange: [0.06, 0.34] },
  { key: "brown", label: "Brown", hex: "#6F462B", target: [115, 72, 44], lRange: [0.14, 0.56] },
  { key: "grey", label: "Grey", hex: "#6B7077", target: [108, 113, 120], lRange: [0.22, 0.62] },
  { key: "light-grey", label: "Light Grey", hex: "#C6C9CF", target: [198, 202, 208], lRange: [0.46, 0.88] }
];

const recolorCache = new Map();
const cutoutCache = new Map();
const imgPromiseCache = new Map();

function loadImage(src) {
  if (imgPromiseCache.has(src)) return imgPromiseCache.get(src);
  const p = new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
  imgPromiseCache.set(src, p);
  return p;
}

// Builds a soft foreground mask [0..255] using scanline-sampled studio backdrop + border BFS flood fill
function computeForegroundMask(data, w, h) {
  const leftBg = new Float32Array(h * 3);
  const rightBg = new Float32Array(h * 3);
  const sxL = Math.min(4, w - 1);
  const sxR = Math.max(0, w - 5);

  for (let y = 0; y < h; y++) {
    const iL = (y * w + sxL) * 4;
    const iR = (y * w + sxR) * 4;
    leftBg[y * 3] = data[iL]; leftBg[y * 3 + 1] = data[iL + 1]; leftBg[y * 3 + 2] = data[iL + 2];
    rightBg[y * 3] = data[iR]; rightBg[y * 3 + 1] = data[iR + 1]; rightBg[y * 3 + 2] = data[iR + 2];
  }

  const isBg = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;

  function bgDist(x, y, idx4) {
    const t = x / (w - 1 || 1);
    const y3 = y * 3;
    const br = leftBg[y3] * (1 - t) + rightBg[y3] * t;
    const bg = leftBg[y3 + 1] * (1 - t) + rightBg[y3 + 1] * t;
    const bb = leftBg[y3 + 2] * (1 - t) + rightBg[y3 + 2] * t;
    const dr = data[idx4] - br;
    const dg = data[idx4 + 1] - bg;
    const db = data[idx4 + 2] - bb;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  }

  const thresh = 28;
  const seed = (x, y) => {
    const p = y * w + x;
    if (isBg[p]) return;
    if (bgDist(x, y, p * 4) < thresh + 10) {
      isBg[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x++) { seed(x, 0); seed(x, h - 1); }
  for (let y = 0; y < h; y++) { seed(0, y); seed(w - 1, y); }

  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;
    const neighbors = [];
    if (x > 0) neighbors.push(p - 1);
    if (x < w - 1) neighbors.push(p + 1);
    if (y > 0) neighbors.push(p - w);
    if (y < h - 1) neighbors.push(p + w);
    for (let k = 0; k < neighbors.length; k++) {
      const np = neighbors[k];
      if (isBg[np]) continue;
      const nx = np % w;
      const ny = (np - nx) / w;
      if (bgDist(nx, ny, np * 4) < thresh) {
        isBg[np] = 1;
        queue[tail++] = np;
      }
    }
  }

  // Convert binary bg mask to soft foreground weight [0..255] with 2px feather
  const fg = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (isBg[p]) { fg[p] = 0; continue; }
      let bgNeighbors = 0;
      if (x > 0 && isBg[p - 1]) bgNeighbors++;
      if (x < w - 1 && isBg[p + 1]) bgNeighbors++;
      if (y > 0 && isBg[p - w]) bgNeighbors++;
      if (y < h - 1 && isBg[p + w]) bgNeighbors++;
      fg[p] = bgNeighbors > 0 ? Math.max(60, 255 - bgNeighbors * 55) : 255;
    }
  }
  return fg;
}

function recolorPixels(data, fgMask, w, h, swatch) {
  // Find foreground luminance 5th & 95th percentile to preserve texture & folds across light/dark shifts
  const hist = new Uint32Array(256);
  let fgCount = 0;
  for (let i = 0; i < w * h; i++) {
    if (fgMask[i] > 180) {
      const j = i * 4;
      const lum = Math.round(0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2]);
      hist[lum]++;
      fgCount++;
    }
  }
  let pLo = 25, pHi = 230;
  if (fgCount > 100) {
    let acc = 0;
    for (let k = 0; k < 256; k++) {
      acc += hist[k];
      if (acc >= fgCount * 0.04) { pLo = k; break; }
    }
    acc = 0;
    for (let k = 255; k >= 0; k--) {
      acc += hist[k];
      if (acc >= fgCount * 0.04) { pHi = k; break; }
    }
  }
  const span = Math.max(30, pHi - pLo);
  const [tr, tg, tb] = swatch.target;
  const [lMin, lMax] = swatch.lRange;
  const tLum = (0.299 * tr + 0.587 * tg + 0.114 * tb) / 255 || 0.05;

  for (let i = 0; i < w * h; i++) {
    const wgt = fgMask[i];
    if (wgt === 0) continue;
    const j = i * 4;
    const r = data[j], g = data[j + 1], b = data[j + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const norm = Math.max(0, Math.min(1, (lum - pLo) / span));
    // Keep very light wood/metal specular highlights or recolor naturally
    const outLum = lMin + norm * (lMax - lMin);
    const scale = outLum / tLum;
    const nr = Math.min(255, Math.max(0, tr * scale));
    const ng = Math.min(255, Math.max(0, tg * scale));
    const nb = Math.min(255, Math.max(0, tb * scale));
    const alpha = (wgt / 255) * 0.94;
    data[j] = Math.round(r * (1 - alpha) + nr * alpha);
    data[j + 1] = Math.round(g * (1 - alpha) + ng * alpha);
    data[j + 2] = Math.round(b * (1 - alpha) + nb * alpha);
  }
}

export async function getRecoloredImage(src, colorKey, maxWidth = 800) {
  if (!colorKey || colorKey === "original") return src;
  const cacheKey = `${src}|${colorKey}|${maxWidth}`;
  if (recolorCache.has(cacheKey)) return recolorCache.get(cacheKey);

  const swatch = COLOR_SWATCHES.find(s => s.key === colorKey);
  if (!swatch || !swatch.target) return src;

  const img = await loadImage(src);
  const scale = Math.min(1, maxWidth / img.naturalWidth);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const fgMask = computeForegroundMask(imgData.data, w, h);
  recolorPixels(imgData.data, fgMask, w, h, swatch);
  ctx.putImageData(imgData, 0, 0);

  const url = canvas.toDataURL("image/webp", 0.88);
  recolorCache.set(cacheKey, url);
  return url;
}

export async function createFurnitureCutout(src, colorKey = "original", maxWidth = 800) {
  const cacheKey = `cut|${src}|${colorKey}|${maxWidth}`;
  if (cutoutCache.has(cacheKey)) return cutoutCache.get(cacheKey);

  const img = await loadImage(src);
  const scale = Math.min(1, maxWidth / img.naturalWidth);
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const fgMask = computeForegroundMask(imgData.data, w, h);

  if (colorKey && colorKey !== "original") {
    const swatch = COLOR_SWATCHES.find(s => s.key === colorKey);
    if (swatch && swatch.target) recolorPixels(imgData.data, fgMask, w, h, swatch);
  }

  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const a = fgMask[p];
      imgData.data[p * 4 + 3] = a;
      if (a > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Tightly crop transparent margins so Room Visualizer positioning & scaling feel exact
  if (maxX > minX && maxY > minY) {
    const pad = 6;
    const cx = Math.max(0, minX - pad);
    const cy = Math.max(0, minY - pad);
    const cw = Math.min(w - cx, maxX - minX + pad * 2);
    const ch = Math.min(h - cy, maxY - minY + pad * 2);
    const crop = document.createElement("canvas");
    crop.width = cw;
    crop.height = ch;
    crop.getContext("2d").drawImage(canvas, cx, cy, cw, ch, 0, 0, cw, ch);
    const url = crop.toDataURL("image/png");
    cutoutCache.set(cacheKey, url);
    return url;
  }

  const url = canvas.toDataURL("image/png");
  cutoutCache.set(cacheKey, url);
  return url;
}
