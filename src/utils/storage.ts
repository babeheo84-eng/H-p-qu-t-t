import {
  DEFAULT_BRAND_SETTINGS,
  DEFAULT_IMAGE_TRANSFORM,
  type BrandSettings,
  type GiftSetItem,
} from '../types';

const KEYS = {
  brand: 'gtng_brand_settings_v1',
  single: 'gtng_single_set_v1',
  batchSets: 'gtng_batch_sets_v1',
  batchRaw: 'gtng_batch_raw_text_v1',
};

type PersistedSet = Omit<GiftSetItem, 'imageUrl' | 'cutoutUrl' | 'imageName'>;

function stripRuntimeImage(item: GiftSetItem): PersistedSet {
  return {
    id: item.id,
    title: item.title,
    code: item.code,
    subtitle: item.subtitle,
    showSubtitle: item.showSubtitle,
    itemsText: item.itemsText,
    fontScale: item.fontScale,
    eraseTextQuery: item.eraseTextQuery,
    autoEraseCode: item.autoEraseCode,
    transform: {
      ...DEFAULT_IMAGE_TRANSFORM,
      ...item.transform,
    },
  };
}

export function loadBrandSettings(): BrandSettings {
  try {
    const raw = window.localStorage.getItem(KEYS.brand);
    if (!raw) return { ...DEFAULT_BRAND_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<BrandSettings>;
    const merged: BrandSettings = {
      ...DEFAULT_BRAND_SETTINGS,
      ...parsed,
    };
    if (merged.brandFooter === 'GÓC TẾT NHÀ NGỌC - QUÀ TẾT 2027') {
      merged.brandFooter = '';
    }
    if (!merged.zaloFooter || !merged.zaloFooter.trim() || merged.zaloFooter.trim() === '0867656913') {
      merged.zaloFooter = DEFAULT_BRAND_SETTINGS.zaloFooter;
    }
    if (merged.ctaLabel.trim() === 'Nhắn mã hộp đang xem') {
      merged.ctaLabel = DEFAULT_BRAND_SETTINGS.ctaLabel;
    }
    return merged;
  } catch {
    return { ...DEFAULT_BRAND_SETTINGS };
  }
}

export function saveBrandSettings(settings: BrandSettings): boolean {
  try {
    window.localStorage.setItem(KEYS.brand, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

export function loadSingleSet(fallback: GiftSetItem): GiftSetItem {
  try {
    const raw = window.localStorage.getItem(KEYS.single);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedSet>;
    return {
      ...fallback,
      ...parsed,
      transform: {
        ...DEFAULT_IMAGE_TRANSFORM,
        ...(parsed.transform || {}),
      },
      imageUrl: null,
      imageName: null,
    };
  } catch {
    return fallback;
  }
}

export function saveSingleSet(item: GiftSetItem): void {
  try {
    window.localStorage.setItem(KEYS.single, JSON.stringify(stripRuntimeImage(item)));
  } catch {
    // Silently ignore storage quota errors on restricted private browsing
  }
}

export function loadBatchSets(): GiftSetItem[] {
  try {
    const raw = window.localStorage.getItem(KEYS.batchSets);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PersistedSet[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      ...item,
      transform: {
        ...DEFAULT_IMAGE_TRANSFORM,
        ...(item.transform || {}),
      },
      imageUrl: null,
      imageName: null,
    }));
  } catch {
    return [];
  }
}

export function saveBatchSets(items: GiftSetItem[]): void {
  try {
    window.localStorage.setItem(KEYS.batchSets, JSON.stringify(items.map(stripRuntimeImage)));
  } catch {
    // Ignore storage errors
  }
}

export function loadBatchRawText(): string {
  try {
    return window.localStorage.getItem(KEYS.batchRaw) || '';
  } catch {
    return '';
  }
}

export function saveBatchRawText(text: string): void {
  try {
    window.localStorage.setItem(KEYS.batchRaw, text);
  } catch {
    // Ignore storage errors
  }
}
