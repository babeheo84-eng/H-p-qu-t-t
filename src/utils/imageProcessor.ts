import type { CropRect, ImageTransform } from '../types';

export interface ProcessedProductImage {
  canvas: HTMLCanvasElement;
  trimBounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

/**
 * Load an HTMLImageElement from an object URL or data URL.
 */
export function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không thể đọc tệp ảnh. Vui lòng chọn lại ảnh PNG/JPG/WEBP hợp lệ.'));
    img.src = url;
  });
}

function colorDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114);
}

/**
 * Sample representative border colors from the four edges/corners to detect solid/off-white backdrop.
 */
function sampleBorderColor(data: Uint8ClampedArray, width: number, height: number): [number, number, number] {
  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(width / 16));
  const stepY = Math.max(1, Math.floor(height / 16));

  const pushPixel = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (data[idx + 3] > 200) {
      samples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  };

  for (let x = 0; x < width; x += stepX) {
    pushPixel(x, 0);
    pushPixel(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    pushPixel(0, y);
    pushPixel(width - 1, y);
  }

  if (samples.length === 0) return [255, 255, 255];

  // Median channel value resists outliers (e.g. a ribbon touching one corner)
  const rs = samples.map((s) => s[0]).sort((a, b) => a - b);
  const gs = samples.map((s) => s[1]).sort((a, b) => a - b);
  const bs = samples.map((s) => s[2]).sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  return [rs[mid], gs[mid], bs[mid]];
}

/**
 * Apply manual crop (if provided), optional edge-connected flood-fill background removal,
 * and compute tight auto-trim bounds around the actual product.
 * Keeps 100% of product interior untouched.
 */
export function processProductImage(
  img: HTMLImageElement,
  transform: Pick<ImageTransform, 'removeBg' | 'bgTolerance' | 'crop'>,
  maxWorkSide = 1200
): ProcessedProductImage {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const crop: CropRect = transform.crop || { x: 0, y: 0, width: 1, height: 1 };
  const sx = Math.max(0, Math.min(srcW - 1, Math.round(crop.x * srcW)));
  const sy = Math.max(0, Math.min(srcH - 1, Math.round(crop.y * srcH)));
  const sw = Math.max(1, Math.min(srcW - sx, Math.round(crop.width * srcW)));
  const sh = Math.max(1, Math.min(srcH - sy, Math.round(crop.height * srcH)));

  const scale = Math.min(1, maxWorkSide / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = w;
  workCanvas.height = h;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xử lý Canvas 2D.');
  }

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  // Step 1: Optional edge-connected flood-fill background removal
  if (transform.removeBg) {
    const [bgR, bgG, bgB] = sampleBorderColor(data, w, h);
    // Tolerance 5..80 mapped to perceptible color distance
    const hardTol = transform.bgTolerance * 1.45;
    const softTol = hardTol + 14;
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let head = 0;
    let tail = 0;

    const tryEnqueue = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const p = y * w + x;
      if (visited[p]) return;
      const idx = p * 4;
      const a = data[idx + 3];
      if (a <= 16) {
        visited[p] = 1;
        queue[tail++] = p;
        return;
      }
      const dist = colorDistance(data[idx], data[idx + 1], data[idx + 2], bgR, bgG, bgB);
      // Also catch pure near-white shadows/highlights if border itself is bright
      const isNearWhiteBg = bgR > 215 && bgG > 215 && bgB > 215;
      const brightness = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
      const distWhite = isNearWhiteBg
        ? colorDistance(data[idx], data[idx + 1], data[idx + 2], 255, 255, 255)
        : 999;

      if (dist <= hardTol || (isNearWhiteBg && brightness > 255 - transform.bgTolerance * 1.1 && distWhite <= hardTol * 1.15)) {
        visited[p] = 1;
        queue[tail++] = p;
      } else if (dist <= softTol) {
        // Soft edge feathering without expanding deep into product
        const factor = Math.max(0, Math.min(1, (dist - hardTol) / (softTol - hardTol)));
        data[idx + 3] = Math.round(data[idx + 3] * factor);
        // Slightly push color toward pure white to avoid gray halo
        data[idx] = Math.round(data[idx] * factor + 255 * (1 - factor));
        data[idx + 1] = Math.round(data[idx + 1] * factor + 255 * (1 - factor));
        data[idx + 2] = Math.round(data[idx + 2] * factor + 255 * (1 - factor));
      }
    };

    // Seed from all four borders
    for (let x = 0; x < w; x++) {
      tryEnqueue(x, 0);
      tryEnqueue(x, h - 1);
    }
    for (let y = 1; y < h - 1; y++) {
      tryEnqueue(0, y);
      tryEnqueue(w - 1, y);
    }

    while (head < tail) {
      const p = queue[head++];
      const x = p % w;
      const y = (p - x) / w;
      data[p * 4 + 3] = 0; // transparent background (sits on pure #FFFFFF card)
      tryEnqueue(x - 1, y);
      tryEnqueue(x + 1, y);
      tryEnqueue(x, y - 1);
      tryEnqueue(x, y + 1);
    }

    ctx.putImageData(imageData, 0, 0);
  }

  // Step 2: Auto-trim whitespace / transparent bounds
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const a = data[idx + 3];
      if (a <= 24) continue;
      // If background removal is off, still auto-trim pure/near-white borders
      const isNearWhite =
        !transform.removeBg &&
        data[idx] >= 246 &&
        data[idx + 1] >= 246 &&
        data[idx + 2] >= 246;
      if (isNearWhite) continue;

      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  // Fallback to full frame if image is totally white/transparent
  if (maxX < minX || maxY < minY) {
    return {
      canvas: workCanvas,
      trimBounds: { x: 0, y: 0, width: w, height: h },
    };
  }

  // Add tiny 2px safety bleed so no anti-aliased edge pixel is clipped
  const pad = 2;
  const tx = Math.max(0, minX - pad);
  const ty = Math.max(0, minY - pad);
  const tw = Math.min(w - tx, maxX - minX + 1 + pad * 2);
  const th = Math.min(h - ty, maxY - minY + 1 + pad * 2);

  return {
    canvas: workCanvas,
    trimBounds: { x: tx, y: ty, width: tw, height: th },
  };
}
