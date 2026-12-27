import type { BrandSettings, GiftSetItem } from '../types';
import { loadImageElement, processProductImage, type ProcessedProductImage } from './imageProcessor';
import { parseItemsLines } from './textParser';

export const CANVAS_SIZE = 1080;

let fontsReadyPromise: Promise<void> | null = null;
let cachedGrainCanvas: HTMLCanvasElement | null = null;

/**
 * Ensure Google Fonts ("Playfair Display" and "Be Vietnam Pro") are loaded before Canvas drawing.
 */
export function ensureCanvasFontsLoaded(): Promise<void> {
  if (!fontsReadyPromise) {
    fontsReadyPromise = (async () => {
      if (typeof document === 'undefined' || !document.fonts) return;
      try {
        await Promise.allSettled([
          document.fonts.load('700 64px "Playfair Display"'),
          document.fonts.load('600 54px "Playfair Display"'),
          document.fonts.load('700 28px "Be Vietnam Pro"'),
          document.fonts.load('600 24px "Be Vietnam Pro"'),
          document.fonts.load('500 24px "Be Vietnam Pro"'),
          document.fonts.load('400 24px "Be Vietnam Pro"'),
        ]);
        await document.fonts.ready;
      } catch {
        // Proceed with fallback system serif/sans fonts
      }
    })();
  }
  return fontsReadyPromise;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0 || (words.length === 1 && words[0] === '')) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    const testLine = `${current} ${word}`;
    if (ctx.measureText(testLine).width <= maxWidth) {
      current = testLine;
    } else {
      lines.push(current);
      current = word;
    }
  }
  lines.push(current);
  return lines;
}

function drawGoldDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.save();
  ctx.fillStyle = '#D9B66D';
  ctx.beginPath();
  ctx.moveTo(cx, cy - size);
  ctx.lineTo(cx + size * 0.85, cy);
  ctx.lineTo(cx, cy + size);
  ctx.lineTo(cx - size * 0.85, cy);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Tiny cached fine-paper grain canvas for tactile matte luxury depth (5-6% opacity).
 */
function getPaperGrainCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (!g) return null;

  const img = g.createImageData(size, size);
  const d = img.data;
  // Deterministic soft pseudo-random noise so output is crisp & repeatable
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.round(190 + (rand() - 0.5) * 90);
    d[i] = v;
    d[i + 1] = Math.round(v * 0.94);
    d[i + 2] = Math.round(v * 0.82);
    d[i + 3] = Math.round(rand() * 20);
  }
  g.putImageData(img, 0, 0);
  cachedGrainCanvas = c;
  return c;
}

/**
 * Draw subtle magnolia blossom line-art at a given origin (for background corner motifs ONLY).
 */
function drawFaintMagnoliaBlossom(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rotation: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);

  const petals = 6;
  for (let i = 0; i < petals; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI * 2) / petals);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      -radius * 0.34,
      -radius * 0.35,
      -radius * 0.28,
      -radius * 0.88,
      0,
      -radius
    );
    ctx.bezierCurveTo(
      radius * 0.28,
      -radius * 0.88,
      radius * 0.34,
      -radius * 0.35,
      0,
      0
    );
    ctx.stroke();
    ctx.restore();
  }

  // Delicate center stamen dots
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw subtle auspicious Tet cloud swirls (mây cát tường) & magnolia line-art
 * purely on two diagonal corners of the burgundy background at 5-8% opacity.
 */
function drawDiagonalTetMotifs(ctx: CanvasRenderingContext2D) {
  // Subtle paper grain overlay
  const grain = getPaperGrainCanvas();
  if (grain) {
    ctx.save();
    const pattern = ctx.createPattern(grain, 'repeat');
    if (pattern) {
      ctx.globalAlpha = 0.28; // combined with grain pixel alpha (~20/255) -> ~0.02-0.06 effective matte texture
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    }
    ctx.restore();
  }

  // Top-right corner: faint magnolia branch & cloud swirl
  ctx.save();
  ctx.strokeStyle = 'rgba(240, 210, 145, 0.068)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Delicate sweeping branch
  ctx.beginPath();
  ctx.moveTo(CANVAS_SIZE - 10, 14);
  ctx.bezierCurveTo(CANVAS_SIZE - 120, 70, CANVAS_SIZE - 170, 130, CANVAS_SIZE - 265, 195);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(CANVAS_SIZE - 140, 96);
  ctx.quadraticCurveTo(CANVAS_SIZE - 108, 155, CANVAS_SIZE - 65, 198);
  ctx.stroke();

  drawFaintMagnoliaBlossom(ctx, CANVAS_SIZE - 122, 82, 56, 0.35);
  drawFaintMagnoliaBlossom(ctx, CANVAS_SIZE - 216, 156, 38, -0.45);
  drawFaintMagnoliaBlossom(ctx, CANVAS_SIZE - 64, 188, 30, 0.9);

  // Subtle swirling auspicious cloud curves (mây cát tường)
  ctx.strokeStyle = 'rgba(235, 200, 130, 0.055)';
  ctx.beginPath();
  ctx.moveTo(CANVAS_SIZE - 340, 56);
  ctx.bezierCurveTo(CANVAS_SIZE - 275, 42, CANVAS_SIZE - 250, 96, CANVAS_SIZE - 196, 78);
  ctx.bezierCurveTo(CANVAS_SIZE - 150, 62, CANVAS_SIZE - 135, 108, CANVAS_SIZE - 78, 92);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(CANVAS_SIZE - 285, 92);
  ctx.bezierCurveTo(CANVAS_SIZE - 235, 84, CANVAS_SIZE - 220, 128, CANVAS_SIZE - 172, 118);
  ctx.stroke();
  ctx.restore();

  // Bottom-left corner: mirror-balanced cloud swirl & magnolia blossom
  ctx.save();
  ctx.strokeStyle = 'rgba(240, 210, 145, 0.06)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(12, CANVAS_SIZE - 18);
  ctx.bezierCurveTo(105, CANVAS_SIZE - 78, 170, CANVAS_SIZE - 140, 255, CANVAS_SIZE - 210);
  ctx.stroke();

  drawFaintMagnoliaBlossom(ctx, 112, CANVAS_SIZE - 94, 52, -0.4);
  drawFaintMagnoliaBlossom(ctx, 208, CANVAS_SIZE - 164, 34, 0.55);

  ctx.strokeStyle = 'rgba(235, 200, 130, 0.05)';
  ctx.beginPath();
  ctx.moveTo(46, CANVAS_SIZE - 186);
  ctx.bezierCurveTo(108, CANVAS_SIZE - 198, 122, CANVAS_SIZE - 148, 184, CANVAS_SIZE - 164);
  ctx.bezierCurveTo(232, CANVAS_SIZE - 176, 256, CANVAS_SIZE - 132, 316, CANVAS_SIZE - 148);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw a refined minimal Zalo chat-bubble vector icon.
 */
function drawZaloIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  const r = size / 2;
  ctx.save();
  // Soft rounded square badge
  roundRectPath(ctx, cx - r, cy - r, size, size, size * 0.28);
  ctx.strokeStyle = '#EED7A1';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Minimal speech bubble inside
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.04, size * 0.26, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(238, 215, 161, 0.16)';
  ctx.fill();
  ctx.fillStyle = '#EED7A1';
  ctx.font = `700 ${Math.round(size * 0.48)}px "Be Vietnam Pro", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Z', cx, cy + size * 0.03);
  ctx.restore();
}

/**
 * Draw text with gentle wide letter-spacing safely across all browsers.
 */
function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  spacing: number
) {
  const chars = Array.from(text);
  let curX = x;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], curX, y);
    curX += ctx.measureText(chars[i]).width + spacing;
  }
}

/**
 * Cache processed image results to keep sliders silky-smooth.
 */
const processedCache = new Map<string, ProcessedProductImage>();

function getCacheKey(
  url: string,
  removeBg: boolean,
  bgTolerance: number,
  crop: GiftSetItem['transform']['crop']
): string {
  const cropKey = crop
    ? `${crop.x.toFixed(3)},${crop.y.toFixed(3)},${crop.width.toFixed(3)},${crop.height.toFixed(3)}`
    : 'full';
  return `${url}|${removeBg ? 1 : 0}|${bgTolerance}|${cropKey}`;
}

export function clearProcessedCacheForUrl(url: string | null) {
  if (!url) return;
  for (const key of Array.from(processedCache.keys())) {
    if (key.startsWith(`${url}|`)) {
      processedCache.delete(key);
    }
  }
}

export async function getProcessedImage(item: GiftSetItem): Promise<ProcessedProductImage | null> {
  const activeUrl = item.cutoutUrl || item.imageUrl;
  if (!activeUrl) return null;

  const key = getCacheKey(
    activeUrl,
    item.transform.removeBg,
    item.transform.bgTolerance,
    item.transform.crop
  );
  const cached = processedCache.get(key);
  if (cached) return cached;

  const img = await loadImageElement(activeUrl);
  const processed = processProductImage(img, item.transform, 1200);

  if (processedCache.size > 24) {
    const oldestKey = processedCache.keys().next().value;
    if (oldestKey) processedCache.delete(oldestKey);
  }
  processedCache.set(key, processed);
  return processed;
}

/**
 * Render the refined luxury 1080×1080 Tet gift set poster onto a target HTMLCanvasElement.
 */
export async function renderGiftSetCanvas(
  canvas: HTMLCanvasElement,
  item: GiftSetItem,
  brand: BrandSettings,
  preProcessed?: ProcessedProductImage | null
): Promise<void> {
  await ensureCanvasFontsLoaded();

  canvas.width = CANVAS_SIZE;
  canvas.height = CANVAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Không thể khởi tạo Canvas 2D.');
  }

  ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

  // 1. Deep burgundy radial gradient (#5A0B10 center -> #2D0406 corners) + subtle Tet depth motifs
  const bgGrad = ctx.createRadialGradient(
    CANVAS_SIZE * 0.48,
    CANVAS_SIZE * 0.44,
    80,
    CANVAS_SIZE * 0.5,
    CANVAS_SIZE * 0.5,
    CANVAS_SIZE * 0.8
  );
  bgGrad.addColorStop(0, '#5A0B10');
  bgGrad.addColorStop(0.6, '#43070B');
  bgGrad.addColorStop(1, '#2B0406');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

  // Subtle paper grain + faint magnolia & auspicious cloud motifs (5-8% opacity) in diagonal corners
  drawDiagonalTetMotifs(ctx);

  // 2. Thin rounded gold outer frame inset 24px from all edges
  ctx.save();
  roundRectPath(ctx, 24, 24, CANVAS_SIZE - 48, CANVAS_SIZE - 48, 20);
  ctx.strokeStyle = 'rgba(197, 160, 89, 0.44)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // 3. Top bar inside frame (bold "GÓC TẾT NHÀ NGỌC" pill on top-left ONLY)
  const contentLeft = 58;
  const contentRight = CANVAS_SIZE - 58;
  const topBarY = 48;
  const topBarH = 52;

  if (brand.topLeftLabel.trim()) {
    const labelText = brand.topLeftLabel.trim().toUpperCase();
    ctx.save();
    ctx.font = '700 22px "Be Vietnam Pro", sans-serif';
    const textW = ctx.measureText(labelText).width;
    const pillPadX = 28;
    const pillW = Math.min(580, textW + pillPadX * 2);
    roundRectPath(ctx, contentLeft, topBarY, pillW, topBarH, topBarH / 2);
    ctx.fillStyle = 'rgba(28, 5, 7, 0.54)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(197, 160, 89, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = '#F3DFAF';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(labelText, contentLeft + pillPadX, topBarY + topBarH / 2 + 1, pillW - pillPadX * 2);
    ctx.restore();
  }

  if (brand.topRightLabel.trim()) {
    const rightText = brand.topRightLabel.trim().toUpperCase();
    ctx.save();
    ctx.font = '500 18px "Be Vietnam Pro", sans-serif';
    ctx.fillStyle = 'rgba(245, 230, 200, 0.85)';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillText(rightText, contentRight, topBarY + topBarH / 2 + 1, 420);
    ctx.restore();
  }

  // 4. Balanced 2-column geometry
  const footerLineY = CANVAS_SIZE - 94; // 986
  const footerCenterY = CANVAS_SIZE - 60; // 1020
  const mainTop = 128;
  const mainBottom = footerLineY - 30; // 956
  const mainHeight = mainBottom - mainTop; // 828

  const colGap = 40;
  const usableW = contentRight - contentLeft; // 964
  const leftColW = 468;
  const leftX = contentLeft;
  const rightX = leftX + leftColW + colGap;
  const rightW = contentRight - rightX; // 456

  // 5. Left Column: Hugs portrait 4:5 (or photo aspect) cleanly on warm giấy dó #FDF5E6 with thin gold border
  const processed = preProcessed !== undefined ? preProcessed : await getProcessedImage(item);

  // Target snug 4:5 portrait frame by default (468 x 585 -> or slightly taller if photo is vertical)
  let frameW = leftColW;
  let frameH = Math.round(leftColW * 1.25); // 585 (classic 4:5 portrait)
  if (processed) {
    const ratio = processed.trimBounds.width / Math.max(1, processed.trimBounds.height);
    if (ratio < 0.78) {
      // Taller photo: allow frame to grow gracefully up to mainHeight * 0.88
      frameH = Math.min(Math.round(mainHeight * 0.88), Math.round(leftColW / Math.max(0.64, ratio)));
    } else if (ratio > 1.15) {
      // Landscape photo: hug snugly so zero wasted vertical space
      frameH = Math.max(380, Math.round(leftColW / Math.min(1.38, ratio)));
    } else {
      // Near square or 4:5: keep elegant 4:5 portrait fill
      frameH = Math.min(Math.round(mainHeight * 0.82), Math.max(460, Math.round(leftColW / Math.min(1.02, Math.max(0.75, ratio)))));
    }
  } else {
    frameH = Math.round(leftColW * 1.25); // 4:5 portrait empty frame
  }

  // Keep slight top/bottom breathing room relative to right column
  frameH = Math.min(mainHeight - 20, frameH);
  const frameX = leftX + Math.round((leftColW - frameW) / 2);
  const frameY = mainTop + Math.round((mainHeight - frameH) / 2);
  const frameRadius = 24;

  // Soft warm ambient shadow behind product frame
  ctx.save();
  ctx.shadowColor = 'rgba(12, 2, 3, 0.48)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 14;
  roundRectPath(ctx, frameX, frameY, frameW, frameH, frameRadius);
  ctx.fillStyle = '#FDF5E6'; // warm giấy dó / ngà ấm instead of harsh pure #FFFFFF
  ctx.fill();
  ctx.restore();

  // Clip inside rounded frame and draw product photo edge-to-edge (cover fit trims outer hands/edges gently)
  ctx.save();
  roundRectPath(ctx, frameX, frameY, frameW, frameH, frameRadius);
  ctx.clip();

  if (processed) {
    const { canvas: srcCanvas, trimBounds } = processed;
    // Use cover scale so the photo naturally fills the 4:5 frame without pasted-on white borders
    const coverScale = Math.max(frameW / trimBounds.width, frameH / trimBounds.height);
    const drawScale = coverScale * item.transform.zoom;
    const drawW = trimBounds.width * drawScale;
    const drawH = trimBounds.height * drawScale;

    const centerX = frameX + frameW / 2 + item.transform.offsetX * 1.6;
    const centerY = frameY + frameH / 2 + item.transform.offsetY * 1.6;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      srcCanvas,
      trimBounds.x,
      trimBounds.y,
      trimBounds.width,
      trimBounds.height,
      centerX - drawW / 2,
      centerY - drawH / 2,
      drawW,
      drawH
    );
  } else {
    // Warm cream empty state frame
    ctx.fillStyle = '#FDF5E6';
    ctx.fillRect(frameX, frameY, frameW, frameH);

    ctx.strokeStyle = 'rgba(197, 160, 89, 0.5)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([8, 7]);
    roundRectPath(ctx, frameX + 24, frameY + 24, frameW - 48, frameH - 48, 16);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#6B5242';
    ctx.font = '600 21px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Chưa có ảnh sản phẩm', frameX + frameW / 2, frameY + frameH / 2 - 14);
    ctx.font = '400 16px "Be Vietnam Pro", sans-serif';
    ctx.fillStyle = '#9A8272';
    ctx.fillText('Tỷ lệ khung dọc 4:5 · PNG/JPG/WEBP', frameX + frameW / 2, frameY + frameH / 2 + 18);
  }
  ctx.restore();

  // Delicate thin gold hairline border around the rounded product photo
  ctx.save();
  roundRectPath(ctx, frameX, frameY, frameW, frameH, frameRadius);
  ctx.strokeStyle = 'rgba(218, 185, 118, 0.72)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  // 6. Right Column: Open, borderless luxury editorial layout flush-left aligned
  const titleText = item.title.trim() || 'Set Quà Tết';
  const subtitleText = item.showSubtitle ? item.subtitle.trim() : '';
  const items = parseItemsLines(item.itemsText);
  const ctaText = brand.ctaLabel.trim();
  const boxCode = item.code.trim();
  const userScale = Math.max(0.7, Math.min(1.3, (item.fontScale || 100) / 100));

  // Strictly 1-line auto-fit Title
  let titleSize = Math.round(58 * Math.min(1.12, Math.max(0.84, userScale)));
  const minTitleSize = 20;
  while (titleSize > minTitleSize) {
    ctx.font = `700 ${titleSize}px "Playfair Display", Georgia, serif`;
    if (ctx.measureText(titleText).width <= rightW) break;
    titleSize -= 1;
  }
  const titleLineH = titleSize * 1.16;
  const titleBlockH = titleLineH;

  // Fixed vertical rhythm heights
  const gapAfterTitle = 16;
  const dividerH = 1.5;
  const gapAfterDivider = subtitleText ? 18 : 22;

  const subtitleFontSize = Math.round(21 * Math.min(1.1, Math.max(0.86, userScale)));
  let subtitleLines: string[] = [];
  if (subtitleText) {
    ctx.font = `500 ${subtitleFontSize}px "Be Vietnam Pro", sans-serif`;
    subtitleLines = wrapTextLines(ctx, subtitleText, rightW);
  }
  const subtitleLineH = subtitleFontSize * 1.32;
  const subtitleBlockH = subtitleLines.length > 0 ? subtitleLines.length * subtitleLineH + 16 : 0;

  // Value hierarchy at bottom: MÃ HỘP (small tracked label) -> N02 (large refined code) -> subtle slim gold CTA
  const hasCode = boxCode.length > 0;
  const gapBeforeCodeBlock = hasCode ? 26 : 0;
  const codeDividerH = hasCode ? 1 : 0;
  const codeLabelH = hasCode ? 22 : 0;
  const codeGapLabelToVal = hasCode ? 4 : 0;

  let codeFontSize = 52;
  if (hasCode) {
    while (codeFontSize > 26) {
      ctx.font = `700 ${codeFontSize}px "Playfair Display", Georgia, serif`;
      if (ctx.measureText(boxCode).width <= rightW) break;
      codeFontSize -= 2;
    }
  }
  const codeValH = hasCode ? Math.round(codeFontSize * 1.08) : 0;
  const codeBlockH = hasCode ? codeDividerH + 18 + codeLabelH + codeGapLabelToVal + codeValH : 0;

  const ctaH = ctaText ? 46 : 0;
  const gapBeforeCta = ctaText ? (hasCode ? 20 : 28) : 0;

  const maxListH =
    mainHeight -
    (titleBlockH +
      gapAfterTitle +
      dividerH +
      gapAfterDivider +
      subtitleBlockH +
      gapBeforeCodeBlock +
      codeBlockH +
      gapBeforeCta +
      ctaH);

  // Auto-fit frameless item list directly on deep burgundy background
  const diamondSlotW = 22;
  const textMaxW = rightW - diamondSlotW;
  const safeItems = items.length > 0 ? items : ['Chưa nhập thành phần set quà'];

  interface ItemLayout {
    fontSize: number;
    lineHeight: number;
    itemGap: number;
    totalTextH: number;
  }

  let bestLayout: ItemLayout | null = null;
  const maxItemFont = Math.round(28 * userScale);
  const minItemFont = 15;

  for (let fs = maxItemFont; fs >= minItemFont; fs -= 1) {
    // Generous airy line spacing for easy mobile skimming
    const lineHeight = fs * (safeItems.length >= 10 ? 1.36 : 1.44);
    const itemGap = Math.max(8, Math.round(fs * (safeItems.length >= 10 ? 0.42 : 0.55)));
    ctx.font = `500 ${fs}px "Be Vietnam Pro", sans-serif`;

    const wrappedAll = safeItems.map((it) => wrapTextLines(ctx, it, textMaxW));
    const totalLines = wrappedAll.reduce((acc, ls) => acc + Math.max(1, ls.length), 0);
    const totalTextH = totalLines * lineHeight + Math.max(0, safeItems.length - 1) * itemGap;

    if (totalTextH <= maxListH) {
      bestLayout = { fontSize: fs, lineHeight, itemGap, totalTextH };
      break;
    }
  }

  if (!bestLayout) {
    const fs = minItemFont;
    const lineHeight = fs * 1.32;
    const itemGap = 5;
    bestLayout = { fontSize: fs, lineHeight, itemGap, totalTextH: maxListH };
  }

  ctx.font = `500 ${bestLayout.fontSize}px "Be Vietnam Pro", sans-serif`;
  const wrappedItems = safeItems.map((it) => wrapTextLines(ctx, it, textMaxW));

  // Vertically center the entire right column cleanly alongside the left product frame
  const totalRightContentH =
    titleBlockH +
    gapAfterTitle +
    dividerH +
    gapAfterDivider +
    subtitleBlockH +
    Math.min(maxListH, bestLayout.totalTextH) +
    gapBeforeCodeBlock +
    codeBlockH +
    gapBeforeCta +
    ctaH;
  let cursorY = mainTop + Math.max(0, (mainHeight - totalRightContentH) / 2);

  // Draw Title (1 single line)
  ctx.save();
  ctx.fillStyle = '#F5E6C8';
  ctx.font = `700 ${titleSize}px "Playfair Display", Georgia, serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(titleText, rightX, cursorY, rightW);
  cursorY += titleLineH;
  ctx.restore();

  cursorY += gapAfterTitle;

  // Thin horizontal gold divider fading smoothly on the right
  ctx.save();
  const divGrad = ctx.createLinearGradient(rightX, cursorY, rightX + rightW, cursorY);
  divGrad.addColorStop(0, '#C5A059');
  divGrad.addColorStop(0.65, 'rgba(197, 160, 89, 0.5)');
  divGrad.addColorStop(1, 'rgba(197, 160, 89, 0.05)');
  ctx.fillStyle = divGrad;
  ctx.fillRect(rightX, cursorY, rightW, dividerH);
  ctx.restore();

  cursorY += dividerH + gapAfterDivider;

  // Subtitle
  if (subtitleLines.length > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(239, 222, 188, 0.9)';
    ctx.font = `500 ${subtitleFontSize}px "Be Vietnam Pro", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (const sLine of subtitleLines) {
      ctx.fillText(sLine, rightX, cursorY, rightW);
      cursorY += subtitleLineH;
    }
    ctx.restore();
    cursorY += 16;
  }

  // Frameless Ingredient List (flush left with title, delicate small gold diamond, airy spacing)
  ctx.save();
  ctx.font = `500 ${bestLayout.fontSize}px "Be Vietnam Pro", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  const listEndLimit = cursorY + maxListH;
  // Slightly smaller, jeweler-like refined diamond
  const diamondSize = Math.max(3.8, bestLayout.fontSize * 0.16);

  for (let i = 0; i < wrappedItems.length; i++) {
    const linesForItem = wrappedItems[i];
    if (cursorY > listEndLimit - 8) break;

    drawGoldDiamond(
      ctx,
      rightX + 5.5,
      cursorY + bestLayout.lineHeight * 0.45,
      diamondSize
    );

    ctx.fillStyle = items.length > 0 ? '#FAF2E4' : 'rgba(245, 230, 200, 0.48)';
    for (let j = 0; j < linesForItem.length; j++) {
      if (cursorY > listEndLimit - 6) break;
      ctx.fillText(linesForItem[j], rightX + diamondSlotW, cursorY, textMaxW);
      cursorY += bestLayout.lineHeight;
    }

    if (i < wrappedItems.length - 1) {
      cursorY += bestLayout.itemGap;
    }
  }
  ctx.restore();

  // Value Hierarchy: subtle divider -> MÃ HỘP (small) -> N02 (large graceful)
  if (hasCode) {
    cursorY += gapBeforeCodeBlock;

    ctx.save();
    const softDiv = ctx.createLinearGradient(rightX, cursorY, rightX + rightW, cursorY);
    softDiv.addColorStop(0, 'rgba(197, 160, 89, 0.45)');
    softDiv.addColorStop(0.55, 'rgba(197, 160, 89, 0.2)');
    softDiv.addColorStop(1, 'rgba(197, 160, 89, 0)');
    ctx.fillStyle = softDiv;
    ctx.fillRect(rightX, cursorY, rightW, codeDividerH);
    ctx.restore();

    cursorY += codeDividerH + 18;

    ctx.save();
    ctx.fillStyle = 'rgba(235, 215, 180, 0.78)';
    ctx.font = '600 14px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    drawTrackedText(ctx, 'MÃ HỘP', rightX, cursorY, 3.2);
    ctx.restore();

    cursorY += codeLabelH + codeGapLabelToVal;

    ctx.save();
    ctx.fillStyle = '#F7E9CC';
    ctx.font = `700 ${codeFontSize}px "Playfair Display", Georgia, serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(boxCode, rightX, cursorY, rightW);
    ctx.restore();

    cursorY += codeValH;
  }

  // Subtle, slimmer champagne-gold CTA pill button at bottom of right column
  if (ctaText) {
    cursorY += gapBeforeCta;

    ctx.save();
    ctx.font = '600 19px "Be Vietnam Pro", sans-serif';
    const measuredW = ctx.measureText(ctaText).width;
    const btnW = Math.min(rightW, Math.max(248, measuredW + 56));

    const btnGrad = ctx.createLinearGradient(rightX, cursorY, rightX + btnW, cursorY + ctaH);
    btnGrad.addColorStop(0, '#E3CA93');
    btnGrad.addColorStop(1, '#BF9A52');

    ctx.shadowColor = 'rgba(0, 0, 0, 0.24)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;

    roundRectPath(ctx, rightX, cursorY, btnW, ctaH, ctaH / 2);
    ctx.fillStyle = btnGrad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, rightX, cursorY, btnW, ctaH, ctaH / 2);
    ctx.strokeStyle = 'rgba(255, 245, 220, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#241208';
    ctx.font = '600 19px "Be Vietnam Pro", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ctaText, rightX + btnW / 2, cursorY + ctaH / 2 + 1, btnW - 36);
    ctx.restore();
  }

  // 7. Elegant borderless Footer: thin horizontal gold rule fading at edges + centered Zalo icon & text
  ctx.save();
  const ruleGrad = ctx.createLinearGradient(contentLeft, footerLineY, contentRight, footerLineY);
  ruleGrad.addColorStop(0, 'rgba(197, 160, 89, 0)');
  ruleGrad.addColorStop(0.22, 'rgba(197, 160, 89, 0.42)');
  ruleGrad.addColorStop(0.5, 'rgba(197, 160, 89, 0.62)');
  ruleGrad.addColorStop(0.78, 'rgba(197, 160, 89, 0.42)');
  ruleGrad.addColorStop(1, 'rgba(197, 160, 89, 0)');
  ctx.fillStyle = ruleGrad;
  ctx.fillRect(contentLeft, footerLineY, usableW, 1.2);

  const rawZalo = brand.zaloFooter.trim();
  const footerZalo = rawZalo
    ? /^zalo/i.test(rawZalo)
      ? rawZalo
      : `Zalo liên hệ: ${rawZalo}`
    : '';

  if (footerZalo) {
    ctx.font = '600 22px "Be Vietnam Pro", sans-serif';
    const textW = ctx.measureText(footerZalo).width;
    const iconSize = 28;
    const iconGap = 12;
    const groupW = iconSize + iconGap + textW;
    const startX = (CANVAS_SIZE - groupW) / 2;

    drawZaloIcon(ctx, startX + iconSize / 2, footerCenterY, iconSize);

    ctx.fillStyle = '#F0DCAC';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(footerZalo, startX + iconSize + iconGap, footerCenterY + 1, usableW - 64);
  }
  ctx.restore();
}

/**
 * Render a GiftSetItem to a sharp 1080×1080 PNG Blob.
 */
export async function renderGiftSetToBlob(
  item: GiftSetItem,
  brand: BrandSettings
): Promise<Blob> {
  const offscreen = document.createElement('canvas');
  await renderGiftSetCanvas(offscreen, item, brand);
  return new Promise<Blob>((resolve, reject) => {
    offscreen.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`Không thể xuất file PNG cho "${item.title}".`));
        } else {
          resolve(blob);
        }
      },
      'image/png',
      1
    );
  });
}

/**
 * Trigger browser file download from a Blob.
 */
export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
