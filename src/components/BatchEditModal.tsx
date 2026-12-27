import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { BrandSettings, GiftSetItem } from '../types';
import { clearProcessedCacheForUrl, renderGiftSetCanvas } from '../utils/canvasRenderer';
import { autoEraseCodeOnImage, type OcrProgressInfo } from '../utils/textEraser';
import { CropModal } from './CropModal';
import { EraserModal } from './EraserModal';
import { SetEditorFields } from './SetEditorFields';

interface BatchEditModalProps {
  initialItem: GiftSetItem;
  brand: BrandSettings;
  onSave: (updated: GiftSetItem, urlsToRevoke: string[]) => void;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

export function BatchEditModal({
  initialItem,
  brand,
  onSave,
  onClose,
  onNotify,
}: BatchEditModalProps) {
  const [draft, setDraft] = useState<GiftSetItem>({
    ...initialItem,
    transform: { ...initialItem.transform },
  });
  const createdTempUrlsRef = useRef<string[]>([]);
  const savedRef = useRef(false);

  const [cropOpen, setCropOpen] = useState(false);
  const [eraserOpen, setEraserOpen] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgressInfo | null>(null);
  const [lastErasedLabels, setLastErasedLabels] = useState<string[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    return () => {
      if (!savedRef.current) {
        createdTempUrlsRef.current.forEach((url) => {
          clearProcessedCacheForUrl(url);
          URL.revokeObjectURL(url);
        });
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      if (!canvasRef.current) return;
      try {
        await renderGiftSetCanvas(canvasRef.current, draft, brand);
      } catch (err) {
        if (active) {
          onNotify('error', err instanceof Error ? err.message : 'Lỗi khi vẽ ảnh xem trước.');
        }
      }
    }, 45);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [draft, brand, onNotify]);

  const registerTempUrl = (url: string) => {
    createdTempUrlsRef.current.push(url);
    return url;
  };

  const runOcr = async (target: GiftSetItem) => {
    if (!target.imageUrl) return;
    setOcrBusy(true);
    setOcrProgress({ label: 'Đang chuẩn bị ảnh...', percent: 5 });
    try {
      const res = await autoEraseCodeOnImage(
        target.imageUrl,
        {
          crop: target.transform.crop,
          itemCode: target.code,
          customEraseText: target.eraseTextQuery || '',
          autoDetectCode: target.autoEraseCode !== false,
        },
        (info) => setOcrProgress(info)
      );
      if (res.erasedTexts.length > 0) {
        registerTempUrl(res.resultUrl);
        setLastErasedLabels(res.erasedTexts);
        setDraft({
          ...target,
          cutoutUrl: res.resultUrl,
          transform: { ...target.transform, crop: null },
        });
        onNotify('success', `Đã xóa ${res.erasedTexts.join(', ')}.`);
      } else {
        URL.revokeObjectURL(res.resultUrl);
        setLastErasedLabels([]);
        onNotify('info', 'Không tìm thấy chữ/mã phù hợp. Bạn có thể bấm "Chọn / Khoanh xóa tay".');
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? `Lỗi quét chữ OCR: ${err.message}` : 'Không thể quét chữ trên ảnh.'
      );
    } finally {
      setOcrBusy(false);
      setOcrProgress(null);
    }
  };

  const handlePickImage = (file: File) => {
    try {
      const url = registerTempUrl(URL.createObjectURL(file));
      const nextDraft: GiftSetItem = {
        ...draft,
        imageUrl: url,
        cutoutUrl: null,
        imageName: file.name,
        transform: {
          ...draft.transform,
          crop: null,
          zoom: 1,
          offsetX: 0,
          offsetY: 0,
        },
      };
      setLastErasedLabels([]);
      setDraft(nextDraft);
      if (nextDraft.autoEraseCode !== false) {
        void runOcr(nextDraft);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể đọc tệp ảnh.');
    }
  };

  const handleRemoveImage = () => {
    setLastErasedLabels([]);
    setDraft({
      ...draft,
      imageUrl: null,
      cutoutUrl: null,
      imageName: null,
      transform: { ...draft.transform, crop: null },
    });
  };

  const handleSave = () => {
    savedRef.current = true;
    const urlsToRevoke: string[] = [];

    if (initialItem.imageUrl && initialItem.imageUrl !== draft.imageUrl) {
      urlsToRevoke.push(initialItem.imageUrl);
    }
    if (initialItem.cutoutUrl && initialItem.cutoutUrl !== draft.cutoutUrl) {
      urlsToRevoke.push(initialItem.cutoutUrl);
    }
    createdTempUrlsRef.current.forEach((url) => {
      if (url !== draft.imageUrl && url !== draft.cutoutUrl) {
        urlsToRevoke.push(url);
      }
    });

    onSave(draft, urlsToRevoke);
  };

  const activeImageUrl = draft.cutoutUrl || draft.imageUrl;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B090B]/75 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={`Chỉnh sửa ${initialItem.title}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-white rounded-2xl shadow-2xl border border-[#E5DDD5] overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#EFE8E1]">
          <div className="min-w-0">
            <h2 className="font-semibold text-base text-[#241614] truncate">
              Chỉnh sửa Set: {draft.title || 'Chưa đặt tên'}
            </h2>
            <p className="text-xs text-[#78655E]">
              Chỉnh riêng chữ, xóa mã quà trên ảnh, zoom và vùng cắt cho Set này
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#6B5750] hover:bg-[#F4EFEA] transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
            <div className="order-2 lg:order-1">
              <SetEditorFields
                item={draft}
                onChange={setDraft}
                onPickImageFile={handlePickImage}
                onRemoveImage={handleRemoveImage}
                onOpenCrop={() => setCropOpen(true)}
                onOpenEraser={() => setEraserOpen(true)}
                onRunOcrErase={() => void runOcr(draft)}
                onRestoreOriginal={() => {
                  setLastErasedLabels([]);
                  setDraft({ ...draft, cutoutUrl: null });
                }}
                ocrBusy={ocrBusy}
                ocrProgress={ocrProgress}
                lastErasedLabels={lastErasedLabels}
              />
            </div>
            <div className="order-1 lg:order-2 lg:sticky lg:top-0">
              <div className="rounded-xl overflow-hidden bg-[#2D0406] shadow-md aspect-square max-w-[360px] mx-auto">
                <canvas ref={canvasRef} className="w-full h-full block" />
              </div>
              <p className="mt-2.5 text-center text-xs text-[#78655E]">
                Xem trước trực tiếp 1080 × 1080 px
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-[#EFE8E1] bg-white">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-medium text-[#473732] hover:bg-[#F4EFEA] rounded-xl transition-colors min-h-[44px] whitespace-nowrap"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={ocrBusy}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#5A0B10] hover:bg-[#43070B] disabled:opacity-50 rounded-xl transition-colors min-h-[44px] whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            Lưu thay đổi
          </button>
        </div>
      </div>

      {cropOpen && activeImageUrl && (
        <CropModal
          imageUrl={activeImageUrl}
          initialCrop={draft.transform.crop}
          onClose={() => setCropOpen(false)}
          onApply={(crop) => {
            setDraft({
              ...draft,
              transform: { ...draft.transform, crop },
            });
            setCropOpen(false);
          }}
        />
      )}

      {eraserOpen && draft.imageUrl && activeImageUrl && (
        <EraserModal
          activeUrl={activeImageUrl}
          originalUrl={draft.imageUrl}
          itemCode={draft.code}
          onClose={() => setEraserOpen(false)}
          onNotify={onNotify}
          onApply={(newCleanedUrl) => {
            registerTempUrl(newCleanedUrl);
            setLastErasedLabels([]);
            setDraft({
              ...draft,
              cutoutUrl: newCleanedUrl,
              transform: { ...draft.transform, crop: null },
            });
            setEraserOpen(false);
            onNotify('success', 'Đã lưu ảnh sau khi xóa mã quà / chữ thừa.');
          }}
        />
      )}
    </div>
  );
}
