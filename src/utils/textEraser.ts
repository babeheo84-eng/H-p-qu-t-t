import Tesseract, { type Worker } from 'tesseract.js';
import type { CropRect } from '../types';
import { loadImageElement } from './imageProcessor';

export interface TextRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DetectedWord {
  text: string;
  confidence: number;
  rect: TextRect; // coordinates relative to the processed canvas
}

export interface EraseTextResult {
  resultUrl: string;
  erasedTexts: string[];
  allWords: DetectedWord[];
  width: number;
  height: number;
}

export interface OcrProgressInfo {
  label: string;
  percent: number;
}

let cachedWorker: Worker | null = null;
let workerBusyPromise: Promise<unknown> = Promise.resolve();

async function getOcrWorker(onProgress?: (info: OcrProgressInfo) => void): Promise<Worker> {
  if (cachedWorker) return cachedWorker;

  onProgress?.({ label: 'Đang nạp bộ đọc chữ OCR (chỉ tải 1 lần)...', percent: 15 });
  const worker = await Tesseract.createWorker('eng', 1, {
    logger: (msg) => {
      if (!onProgress) return;
      const pct = typeof msg.progress === 'number' ? Math.round(msg.progress * 100) : 0;
      if (msg.status === 'loading tesseract core') {
        onProgress({ label: 'Đang tải lõi đọc chữ...', percent: Math.round(10 + pct * 0.25) });
      } else if (msg.status === 'initializing tesseract') {
        onProgress({ label: 'Đang khởi tạo OCR...', percent: Math.round(35 + pct * 0.15) });
      } else if (msg.status === 'loading language traineddata') {
        onProgress({ label: 'Đang tải dữ liệu chữ...', percent: Math.round(45 + pct * 0.2) });
      } else if (msg.status === 'recognizing text') {
        onProgress({ label: 'Đang quét tìm mã quà trên ảnh...', percent: Math.round(65 + pct * 0.28) });
      }
    },
  });
  cachedWorker = worker;
  return worker;
}

/**
 * Normalize text for robust matching (strip Vietnamese diacritics, spaces, hyphens, case).
 */
function normalizeMatchText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Common OCR look-alike normalization specifically for comparing short gift codes (e.g. G62 vs 662 / G6Z / O vs 0).
 */
function fuzzyCodeKey(s: string): string {
  return normalizeMatchText(s)
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1')
    .replace(/Z/g, '2')
    .replace(/S/g, '5')
    .replace(/B/g, '8');
}

const IGNORED_UNITS = new Set([
  'ML',
  'GR',
  'KG',
  'MG',
  'OZ',
  'CL',
  'ABV',
  'VOL',
  'X1',
  'X2',
  'X3',
  'X6',
  'X12',
]);

/**
 * Decide whether a token looks like a stamped gift code (e.g. G62, G52, T08, QT12, MS05)
 * while strictly ignoring product volumes/weights (750ml, 250g, 2027, etc.).
 */
export function isLikelyGiftCode(rawText: string): boolean {
  const clean = normalizeMatchText(rawText);
  if (!clean || clean.length < 2 || clean.length > 6) return false;
  if (IGNORED_UNITS.has(clean)) return false;
  if (/^\d+(ML|G|GR|KG|L|CL|OZ|PCS|HOP)$/.test(clean)) return false;
  if (/^20\d{2}$/.test(clean)) return false;

  // Classic gift set codes: 1-2 letters followed by 1-3 digits (optional trailing letter)
  // e.g. G62, G52, G59, G60, QT12, MS05, T10, A8
  return /^[A-Z]{1,2}\d{1,3}[A-Z]?$/.test(clean);
}

/**
 * Compute median RGB of an array of pixel samples.
 */
function medianRgb(samples: Array<[number, number, number]>): [number, number, number] {
  if (samples.length === 0) return [255, 255, 255];
  const rs = samples.map((s) => s[0]).sort((a, b) => a - b);
  const gs = samples.map((s) => s[1]).sort((a, b) => a - b);
  const bs = samples.map((s) => s[2]).sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  return [rs[mid], gs[mid], bs[mid]];
}

/**
 * Seamlessly erase a rectangular region by sampling surrounding border pixels
 * and performing directional gradient interpolation + soft edge feathering.
 */
export function inpaintRectOnCanvas(ctx: CanvasRenderingContext2D, rect: TextRect) {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;

  const rx = Math.max(0, Math.floor(rect.x));
  const ry = Math.max(0, Math.floor(rect.y));
  const rw = Math.max(1, Math.min(cw - rx, Math.ceil(rect.width)));
  const rh = Math.max(1, Math.min(ch - ry, Math.ceil(rect.height)));

  const ring = Math.max(3, Math.min(10, Math.round(Math.min(rw, rh) * 0.2)));
  const sx = Math.max(0, rx - ring);
  const sy = Math.max(0, ry - ring);
  const sw = Math.min(cw - sx, rw + ring * 2);
  const sh = Math.min(ch - sy, rh + ring * 2);

  const imgData = ctx.getImageData(sx, sy, sw, sh);
  const data = imgData.data;

  const topSamples: Array<[number, number, number]> = [];
  const bottomSamples: Array<[number, number, number]> = [];
  const leftSamples: Array<[number, number, number]> = [];
  const rightSamples: Array<[number, number, number]> = [];

  const innerLeft = rx - sx;
  const innerRight = innerLeft + rw;
  const innerTop = ry - sy;
  const innerBottom = innerTop + rh;

  const pushSample = (arr: Array<[number, number, number]>, px: number, py: number) => {
    const idx = (py * sw + px) * 4;
    if (data[idx + 3] > 180) {
      arr.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  };

  for (let px = innerLeft; px < innerRight; px++) {
    for (let py = 0; py < innerTop; py++) pushSample(topSamples, px, py);
    for (let py = innerBottom; py < sh; py++) pushSample(bottomSamples, px, py);
  }
  for (let py = innerTop; py < innerBottom; py++) {
    for (let px = 0; px < innerLeft; px++) pushSample(leftSamples, px, py);
    for (let px = innerRight; px < sw; px++) pushSample(rightSamples, px, py);
  }

  const allSamples = [...topSamples, ...bottomSamples, ...leftSamples, ...rightSamples];
  const fallback = medianRgb(allSamples);

  const topColor = topSamples.length > 0 ? medianRgb(topSamples) : fallback;
  const bottomColor = bottomSamples.length > 0 ? medianRgb(bottomSamples) : fallback;
  const leftColor = leftSamples.length > 0 ? medianRgb(leftSamples) : fallback;
  const rightColor = rightSamples.length > 0 ? medianRgb(rightSamples) : fallback;

  // Check if surrounding region is near-white studio background -> snap gently to pure white if very bright
  const isNearWhite = fallback[0] > 236 && fallback[1] > 236 && fallback[2] > 236;

  for (let py = innerTop; py < innerBottom; py++) {
    const v = rh <= 1 ? 0.5 : (py - innerTop) / (rh - 1);
    const vColor: [number, number, number] = [
      topColor[0] * (1 - v) + bottomColor[0] * v,
      topColor[1] * (1 - v) + bottomColor[1] * v,
      topColor[2] * (1 - v) + bottomColor[2] * v,
    ];

    for (let px = innerLeft; px < innerRight; px++) {
      const u = rw <= 1 ? 0.5 : (px - innerLeft) / (rw - 1);
      const hColor: [number, number, number] = [
        leftColor[0] * (1 - u) + rightColor[0] * u,
        leftColor[1] * (1 - u) + rightColor[1] * u,
        leftColor[2] * (1 - u) + rightColor[2] * u,
      ];

      let fr = (vColor[0] + hColor[0]) * 0.5;
      let fg = (vColor[1] + hColor[1]) * 0.5;
      let fb = (vColor[2] + hColor[2]) * 0.5;

      if (isNearWhite) {
        fr = 255;
        fg = 255;
        fb = 255;
      }

      const idx = (py * sw + px) * 4;
      const distEdge = Math.min(px - innerLeft, innerRight - 1 - px, py - innerTop, innerBottom - 1 - py);
      const alphaMix = distEdge <= 1 ? 0.72 : 1;

      data[idx] = Math.round(data[idx] * (1 - alphaMix) + fr * alphaMix);
      data[idx + 1] = Math.round(data[idx + 1] * (1 - alphaMix) + fg * alphaMix);
      data[idx + 2] = Math.round(data[idx + 2] * (1 - alphaMix) + fb * alphaMix);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, sx, sy);
}

/**
 * Draw image onto a working canvas (applying optional normalized crop).
 */
async function drawImageToWorkCanvas(
  imageUrl: string,
  crop: CropRect | null,
  maxSide = 1400
): Promise<HTMLCanvasElement> {
  const img = await loadImageElement(imageUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const rect: CropRect = crop || { x: 0, y: 0, width: 1, height: 1 };
  const sx = Math.max(0, Math.min(srcW - 1, Math.round(rect.x * srcW)));
  const sy = Math.max(0, Math.min(srcH - 1, Math.round(rect.y * srcH)));
  const sw = Math.max(1, Math.min(srcW - sx, Math.round(rect.width * srcW)));
  const sh = Math.max(1, Math.min(srcH - sy, Math.round(rect.height * srcH)));

  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  return canvas;
}

/**
 * Extract words & bounding boxes using client-side Tesseract.js v7 (blocks: true).
 */
export async function detectWordsOnCanvas(
  canvas: HTMLCanvasElement,
  onProgress?: (info: OcrProgressInfo) => void
): Promise<DetectedWord[]> {
  // Serialize access to the shared worker safely
  const run = async (): Promise<DetectedWord[]> => {
    const worker = await getOcrWorker(onProgress);
    onProgress?.({ label: 'Đang quét tìm mã quà trên ảnh...', percent: 70 });

    const { data } = await worker.recognize(canvas, {}, { blocks: true });

    const words: DetectedWord[] = (data.blocks ?? []).flatMap((block) =>
      block.paragraphs.flatMap((paragraph) =>
        paragraph.lines.flatMap((line) =>
          line.words
            .filter((word) => word.text.trim().length > 0 && word.confidence >= 25)
            .map((word) => ({
              text: word.text.trim(),
              confidence: word.confidence,
              rect: {
                x: word.bbox.x0,
                y: word.bbox.y0,
                width: Math.max(1, word.bbox.x1 - word.bbox.x0),
                height: Math.max(1, word.bbox.y1 - word.bbox.y0),
              },
            }))
        )
      )
    );

    return words;
  };

  const nextPromise = workerBusyPromise.then(run, run);
  workerBusyPromise = nextPromise.catch(() => {});
  return nextPromise;
}

/**
 * Match detected OCR words against target text terms and/or automatic gift code patterns.
 */
function findMatchingWordRects(
  words: DetectedWord[],
  itemCode: string,
  customEraseText: string,
  autoDetectCode: boolean
): { rects: TextRect[]; matchedLabels: string[] } {
  const customTerms = customEraseText
    .split(/[,;\n]+/)
    .map((t) => normalizeMatchText(t))
    .filter((t) => t.length >= 2);

  const normalizedItemCode = normalizeMatchText(itemCode);
  const fuzzyItemCode = normalizedItemCode.length >= 2 ? fuzzyCodeKey(normalizedItemCode) : '';

  const rects: TextRect[] = [];
  const matchedLabels: string[] = [];
  const used = new Set<number>();

  // 1) Check adjacent 2-word pairs for multi-token targets like "Set G62" or "G 62"
  for (let i = 0; i < words.length - 1; i++) {
    const a = words[i];
    const b = words[i + 1];
    // Only merge if vertically aligned on roughly the same line and reasonably close
    const sameLine = Math.abs(a.rect.y - b.rect.y) < Math.max(a.rect.height, b.rect.height) * 0.8;
    const gapX = b.rect.x - (a.rect.x + a.rect.width);
    const closeX = gapX >= -8 && gapX < Math.max(a.rect.height, b.rect.height) * 1.6;
    if (!sameLine || !closeX) continue;

    const combinedNorm = normalizeMatchText(`${a.text}${b.text}`);
    const combinedFuzzy = fuzzyCodeKey(`${a.text}${b.text}`);
    const matchCustom = customTerms.some(
      (term) => combinedNorm === term || (term.length >= 3 && combinedNorm.includes(term))
    );
    const matchItemCode =
      Boolean(fuzzyItemCode) &&
      (combinedNorm === normalizedItemCode || combinedFuzzy === fuzzyItemCode);

    if (matchCustom || matchItemCode) {
      const minX = Math.min(a.rect.x, b.rect.x);
      const minY = Math.min(a.rect.y, b.rect.y);
      const maxX = Math.max(a.rect.x + a.rect.width, b.rect.x + b.rect.width);
      const maxY = Math.max(a.rect.y + a.rect.height, b.rect.y + b.rect.height);
      rects.push({ x: minX, y: minY, width: maxX - minX, height: maxY - minY });
      matchedLabels.push(`${a.text} ${b.text}`);
      used.add(i);
      used.add(i + 1);
    }
  }

  // 2) Check individual words
  words.forEach((word, idx) => {
    if (used.has(idx)) return;
    const norm = normalizeMatchText(word.text);
    if (!norm) return;
    const fuzzy = fuzzyCodeKey(word.text);

    const matchCustom = customTerms.some(
      (term) => norm === term || (term.length >= 3 && norm.includes(term))
    );
    const matchItemCode =
      Boolean(fuzzyItemCode) &&
      fuzzyItemCode.length >= 2 &&
      (norm === normalizedItemCode ||
        fuzzy === fuzzyItemCode ||
        (normalizedItemCode.length >= 3 && norm.includes(normalizedItemCode)));
    const matchAutoCode = autoDetectCode && isLikelyGiftCode(word.text);

    if (matchCustom || matchItemCode || matchAutoCode) {
      rects.push(word.rect);
      matchedLabels.push(word.text);
    }
  });

  return { rects, matchedLabels };
}

/**
 * Automatically scan an image with client-side OCR, detect gift code text (e.g. G62)
 * or custom user-entered words, and seamlessly erase them with local background color interpolation.
 */
export async function autoEraseCodeOnImage(
  imageUrl: string,
  options: {
    crop: CropRect | null;
    itemCode: string;
    customEraseText: string;
    autoDetectCode: boolean;
  },
  onProgress?: (info: OcrProgressInfo) => void
): Promise<EraseTextResult> {
  onProgress?.({ label: 'Đang chuẩn bị ảnh...', percent: 5 });
  const canvas = await drawImageToWorkCanvas(imageUrl, options.crop, 1400);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');

  const allWords = await detectWordsOnCanvas(canvas, onProgress);

  onProgress?.({ label: 'Đang xóa mã quà trên ảnh...', percent: 94 });
  const { rects, matchedLabels } = findMatchingWordRects(
    allWords,
    options.itemCode,
    options.customEraseText,
    options.autoDetectCode
  );

  // Erase matched regions with generous padding so outlines/shadows disappear cleanly
  rects.forEach((r) => {
    const padX = Math.max(6, Math.round(r.height * 0.22));
    const padY = Math.max(5, Math.round(r.height * 0.2));
    inpaintRectOnCanvas(ctx, {
      x: r.x - padX,
      y: r.y - padY,
      width: r.width + padX * 2,
      height: r.height + padY * 2,
    });
  });

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Không thể lưu ảnh sau khi xóa chữ.'))),
      'image/png',
      1
    );
  });

  onProgress?.({ label: 'Hoàn tất quét chữ', percent: 100 });

  return {
    resultUrl: URL.createObjectURL(blob),
    erasedTexts: matchedLabels,
    allWords,
    width: canvas.width,
    height: canvas.height,
  };
}
