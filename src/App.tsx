import { Image as ImageIcon, Layers } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BrandSettingsPanel } from './components/BrandSettingsPanel';
import { BatchMode } from './components/BatchMode';
import { SingleMode } from './components/SingleMode';
import { ToastContainer } from './components/Toast';
import {
  DEFAULT_BRAND_SETTINGS,
  DEFAULT_IMAGE_TRANSFORM,
  SAMPLE_SINGLE_ITEMS,
  type BrandSettings,
  type GiftSetItem,
  type ToastMessage,
  type UnmatchedImage,
} from './types';
import {
  loadBatchRawText,
  loadBatchSets,
  loadBrandSettings,
  loadSingleSet,
  saveBatchRawText,
  saveBatchSets,
  saveBrandSettings,
  saveSingleSet,
} from './utils/storage';

type TabKey = 'single' | 'batch';

function createInitialSingleSet(defaultSubtitle: string): GiftSetItem {
  return {
    id: 'single-default',
    title: 'Set G62',
    code: 'G62',
    subtitle: defaultSubtitle,
    showSubtitle: true,
    itemsText: SAMPLE_SINGLE_ITEMS,
    fontScale: 100,
    transform: { ...DEFAULT_IMAGE_TRANSFORM },
    imageUrl: null,
    imageName: null,
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('single');
  const [brand, setBrand] = useState<BrandSettings>(() => loadBrandSettings());
  const [singleItem, setSingleItem] = useState<GiftSetItem>(() =>
    loadSingleSet(createInitialSingleSet(loadBrandSettings().defaultSubtitle))
  );
  const [batchRawText, setBatchRawText] = useState<string>(() => loadBatchRawText());
  const [batchSets, setBatchSets] = useState<GiftSetItem[]>(() => loadBatchSets());
  const [unmatchedImages, setUnmatchedImages] = useState<UnmatchedImage[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(1);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  // Auto-save text & brand settings to localStorage (never raw image data)
  useEffect(() => {
    saveBrandSettings(brand);
  }, [brand]);

  useEffect(() => {
    saveSingleSet(singleItem);
  }, [singleItem]);

  useEffect(() => {
    saveBatchSets(batchSets);
  }, [batchSets]);

  useEffect(() => {
    saveBatchRawText(batchRawText);
  }, [batchRawText]);

  const handleResetBrand = () => {
    setBrand({ ...DEFAULT_BRAND_SETTINGS });
    notify('info', 'Đã khôi phục Thông tin chung về mặc định.');
  };

  return (
    <div className="min-h-screen bg-[#FAF7F4] text-[#241614] pb-28 sm:pb-24">
      {/* Clean single-row top header */}
      <header className="bg-white border-b border-[#E5DDD5]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="min-w-0 flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#5A0B10] flex items-center justify-center shrink-0">
              <span
                className="text-[#E6C47A] text-sm font-bold leading-none"
                style={{ fontFamily: '"Playfair Display", Georgia, serif' }}
              >
                N
              </span>
            </div>
            <h1 className="text-[15px] sm:text-[17px] font-bold tracking-tight text-[#241614] truncate">
              Tạo Ảnh Quà Tết – Góc Tết nhà Ngọc
            </h1>
          </div>

          <div className="hidden sm:flex items-center gap-2 text-xs text-[#78655E] whitespace-nowrap shrink-0 tabular-nums">
            <span>1080 × 1080 PNG</span>
            <span aria-hidden="true">·</span>
            <span>Xử lý trực tiếp trên trình duyệt</span>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-5 sm:pt-6 space-y-5">
        {/* Shared Brand Settings */}
        <BrandSettingsPanel
          settings={brand}
          onChange={setBrand}
          onReset={handleResetBrand}
        />

        {/* Workspace Tab Switcher */}
        <div
          className="inline-flex items-center gap-1 p-1 bg-[#EFE8E1] rounded-xl border border-[#E5DDD5]"
          role="tablist"
          aria-label="Chế độ tạo ảnh"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'single'}
            onClick={() => setActiveTab('single')}
            className={`inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 text-sm font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 min-h-[42px] ${
              activeTab === 'single'
                ? 'bg-white text-[#5A0B10] shadow-xs'
                : 'text-[#5C4943] hover:text-[#241614]'
            }`}
          >
            <ImageIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
            Tạo lẻ
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'batch'}
            onClick={() => setActiveTab('batch')}
            className={`inline-flex items-center gap-2 px-4 sm:px-5 py-2.5 text-sm font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 min-h-[42px] ${
              activeTab === 'batch'
                ? 'bg-white text-[#5A0B10] shadow-xs'
                : 'text-[#5C4943] hover:text-[#241614]'
            }`}
          >
            <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
            Hàng loạt (ZIP)
            {batchSets.length > 0 && (
              <span className="ml-0.5 text-xs font-medium text-[#78655E] tabular-nums">
                ({batchSets.length})
              </span>
            )}
          </button>
        </div>

        {/* Active Mode Content */}
        {activeTab === 'single' ? (
          <SingleMode
            item={singleItem}
            brand={brand}
            onChange={setSingleItem}
            onNotify={notify}
          />
        ) : (
          <BatchMode
            brand={brand}
            rawText={batchRawText}
            sets={batchSets}
            unmatchedImages={unmatchedImages}
            onRawTextChange={setBatchRawText}
            onSetsChange={setBatchSets}
            onUnmatchedChange={setUnmatchedImages}
            onNotify={notify}
          />
        )}
      </main>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
