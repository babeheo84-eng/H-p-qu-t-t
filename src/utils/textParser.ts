import { DEFAULT_IMAGE_TRANSFORM, type GiftSetItem } from '../types';

/**
 * Strip leading emoji, dingbats, variation selectors, and whitespace.
 */
export function stripLeadingEmoji(input: string): string {
  return input
    .replace(
      /^[\s\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\u2600-\u27BF\uE000-\uF8FF•·♦◆▪▸►\-*+]+/gu,
      ''
    )
    .trim();
}

/**
 * Clean a raw title line like "🎁 Set G62 gồm:" -> "Set G62"
 */
export function cleanSetTitle(rawLine: string): string {
  let cleaned = stripLeadingEmoji(rawLine);
  // Remove trailing words like "gồm:", "bao gồm:", "gồm", ":"
  cleaned = cleaned.replace(/\s*(?:bao\s+gồm|gồm)\s*:?\s*$/i, '').trim();
  cleaned = cleaned.replace(/[:;,\s]+$/, '').trim();
  return cleaned || rawLine.trim();
}

/**
 * Clean a single ingredient/item line by stripping bullet markers.
 */
export function cleanItemLine(rawLine: string): string {
  return rawLine
    .replace(/^[\s•·♦◆▪▸►\-*+]+/u, '')
    .trim();
}

/**
 * Convert raw itemsText string into array of clean item strings.
 */
export function parseItemsLines(itemsText: string): string[] {
  return itemsText
    .split(/\r?\n/)
    .map((line) => cleanItemLine(line))
    .filter((line) => line.length > 0);
}

/**
 * Remove Vietnamese diacritics and convert to a safe lowercase filename slug.
 */
export function slugifyVietnamese(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/**
 * Extract likely Set code (e.g. "G52", "G62", "T01", "QT12", "MS05A") from text or filename.
 */
export function extractSetCode(text: string): string | null {
  if (!text) return null;
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');

  // Prefer explicit codes prefixed by letters + digits, e.g. G62, G-62, QT05, A12B
  // Ignore common image extension/dimension tokens like 1080x1080, IMG_2026
  const candidates: string[] = [];
  const regex = /(?:^|[^A-Za-z0-9])([A-Za-z]{1,4})[\s_-]?(\d{1,5}[A-Za-z]?)(?=$|[^A-Za-z0-9])/g;
  let match: RegExpExecArray | null;
  const ignoredPrefixes = new Set([
    'img',
    'dsc',
    'pxl',
    'vid',
    'pic',
    'scr',
    'zalo',
    'ver',
    'tet',
  ]);

  while ((match = regex.exec(normalized)) !== null) {
    const prefix = match[1].toLowerCase();
    const num = match[2].toUpperCase();
    if (ignoredPrefixes.has(prefix)) continue;
    // Skip year numbers like T2027 or G2026 only if prefix is empty/odd — allow G2027 if explicit? Usually set codes are 1-3 digits.
    if (/^20\d{2}$/.test(num) && prefix.length > 2) continue;
    candidates.push(`${prefix.toUpperCase()}${num}`);
  }

  if (candidates.length > 0) {
    // Prefer codes starting with G/S/T/M/Q/H/A/B or short 1-2 letter prefixes
    const preferred = candidates.find((c) => /^[A-Z]{1,2}\d{1,3}[A-Z]?$/.test(c));
    return preferred || candidates[0];
  }

  // Fallback: "Set 12" or "Mã 08"
  const setNumMatch = normalized.match(/\b(?:set|ma|hop|combo)\s*#?\s*(\d{1,4}[A-Za-z]?)\b/i);
  if (setNumMatch) {
    return `SET${setNumMatch[1].toUpperCase()}`;
  }

  return null;
}

/**
 * Check whether a filename matches a given Set code or Set title cleanly.
 */
export function matchFilenameToSet(filename: string, code: string, title: string): boolean {
  const baseName = filename.replace(/\.[^.]+$/, '');
  const cleanFile = baseName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase();

  // 1. Direct normalized code boundary match (e.g. G62 matches "set-g62.jpg" or "G_62 final.png", NOT "G620.jpg")
  if (code) {
    const normalizedCode = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const codeParts = normalizedCode.match(/^([A-Z]+)(\d+[A-Z]?)$/);
    if (codeParts) {
      const pattern = new RegExp(`(?:^|[^A-Z0-9])${codeParts[1]}[\\s_-]?${codeParts[2]}(?=$|[^A-Z0-9])`, 'i');
      if (pattern.test(cleanFile)) return true;
    } else {
      const pattern = new RegExp(`(?:^|[^A-Z0-9])${normalizedCode}(?=$|[^A-Z0-9])`, 'i');
      if (pattern.test(cleanFile)) return true;
    }
  }

  // 2. Fallback: exact slug match on title if filename contains the whole normalized title
  const titleSlug = slugifyVietnamese(title);
  const fileSlug = slugifyVietnamese(baseName);
  if (titleSlug.length >= 4 && fileSlug.includes(titleSlug)) {
    return true;
  }

  return false;
}

/**
 * Parse raw pasted batch text into GiftSetItem array using flexible blank-line or "---" delimiter.
 */
export function parseBatchSetsText(rawText: string, defaultSubtitle: string): GiftSetItem[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // Exact flexible regex required: blank lines (including whitespace-only) or --- (3+ dashes)
  const blocks = trimmed
    .split(/\r?\n(?:\s*-{3,}\s*|\s*)\r?\n+/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0 && !/^-+$/.test(block));

  const results: GiftSetItem[] = [];
  const now = Date.now();

  blocks.forEach((block, index) => {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !/^-{3,}$/.test(l));

    if (lines.length === 0) return;

    const rawTitleLine = lines[0];
    const title = cleanSetTitle(rawTitleLine);
    const code = extractSetCode(rawTitleLine) || extractSetCode(title) || `S${String(index + 1).padStart(2, '0')}`;
    const itemLines = lines
      .slice(1)
      .map((line) => cleanItemLine(line))
      .filter((line) => line.length > 0);

    results.push({
      id: `batch-${now}-${index}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      code,
      subtitle: defaultSubtitle,
      showSubtitle: true,
      itemsText: itemLines.join('\n'),
      fontScale: 100,
      transform: { ...DEFAULT_IMAGE_TRANSFORM },
      imageUrl: null,
      imageName: null,
    });
  });

  return results;
}

/**
 * Build a clean PNG filename inside ZIP (e.g. "set-g62-goc-tet-nha-ngoc.png").
 */
export function buildExportFilename(
  setItem: Pick<GiftSetItem, 'title' | 'code'>,
  brandSuffix = 'goc-tet-nha-ngoc'
): string {
  let slug = slugifyVietnamese(setItem.title);
  if (!slug) {
    slug = slugifyVietnamese(setItem.code) || 'set-qua-tet';
  }
  if (!slug.startsWith('set-') && setItem.code && slug === slugifyVietnamese(setItem.code)) {
    slug = `set-${slug}`;
  }
  return `${slug}-${brandSuffix}.png`;
}
