import { Download, Loader2, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type BrandSettings, type GiftSetItem } from '../types';
import {
  clearProcessedCacheForUrl,
  renderGiftSetCanvas,
  renderGiftSetToBlob,
  triggerBlobDownload,
} from '../utils/canvasRenderer';
import { autoEraseCodeOnImage, type OcrProgressInfo } from '../utils/textEraser';
import { buildExportFilename, extractSetCode } from '../utils/textParser';
import { CropModal } from './CropModal';
import { EraserModal } from './EraserModal';
import { SetEditorFields } from './SetEditorFields';

interface SingleModeProps {
  item: GiftSetItem;
  brand: BrandSettings;
  onChange: (next: GiftSetItem) => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

export function SingleMode({ item, brand, onChange, onNotify }: SingleModeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendering, setRendering] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const [eraserOpen, setEraserOpen] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgressInfo | null>(null);
  const [lastErasedLabels, setLastErasedLabels] = useState<string[]>([]);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (!canvasRef.current) return;
      setRendering(true);
      setRenderError(null);
      try {
        await renderGiftSetCanvas(canvasRef.current, item, brand);
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Lỗi khi dựng ảnh xem trước.';
          setRenderError(msg);
          onNotify('error', msg);
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }, 40);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [item, brand, onNotify]);

  const executeOcrErase = async (targetItem: GiftSetItem, isAuto: boolean) => {
    if (!targetItem.imageUrl) return;
    setOcrBusy(true);
    setOcrProgress({ label: 'Đang chuẩn bị ảnh...', percent: 5 });
    try {
      const result = await autoEraseCodeOnImage(
        targetItem.imageUrl,
        {
          crop: targetItem.transform.crop,
          itemCode: targetItem.code,
          customEraseText: targetItem.eraseTextQuery || '',
          autoDetectCode: targetItem.autoEraseCode !== false,
        },
        (info) => setOcrProgress(info)
      );

      if (result.erasedTexts.length > 0) {
        if (targetItem.cutoutUrl) {
          clearProcessedCacheForUrl(targetItem.cutoutUrl);
          URL.revokeObjectURL(targetItem.cutoutUrl);
        }
        setLastErasedLabels(result.erasedTexts);
        onChange({
          ...targetItem,
          cutoutUrl: result.resultUrl,
          transform: {
            ...targetItem.transform,
            crop: null,
          },
        });
        onNotify(
          'success',
          `Đã tự động xóa ${result.erasedTexts.length} mã/chữ: ${result.erasedTexts.join(', ')}.`
        );
      } else {
        URL.revokeObjectURL(result.resultUrl);
        setLastErasedLabels([]);
        onNotify(
          'info',
          isAuto
            ? `Chưa thấy mã quà tự động trên ảnh. Bạn có thể gõ chữ cần xóa hoặc bấm "Chọn / Khoanh xóa tay".`
            : `Không tìm thấy chữ khớp với "${targetItem.eraseTextQuery || targetItem.code}". Hãy thử bấm "Chọn / Khoanh xóa tay".`
        );
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? `Lỗi quét chữ OCR: ${err.message}`
          : 'Không thể quét chữ trên ảnh. Hãy dùng nút "Chọn / Khoanh xóa tay".'
      );
    } finally {
      setOcrBusy(false);
      setOcrProgress(null);
    }
  };

  const handlePickImage = (file: File) => {
    try {
      if (item.cutoutUrl) {
        clearProcessedCacheForUrl(item.cutoutUrl);
        URL.revokeObjectURL(item.cutoutUrl);
      }
      if (item.imageUrl) {
        clearProcessedCacheForUrl(item.imageUrl);
        URL.revokeObjectURL(item.imageUrl);
      }
      const nextUrl = URL.createObjectURL(file);
      const codeFromFile = extractSetCode(file.name);
      const nextItem: GiftSetItem = {
        ...item,
        imageUrl: nextUrl,
        cutoutUrl: null,
        imageName: file.name,
        code: item.code || codeFromFile || '',
        transform: {
          ...item.transform,
          crop: null,
          offsetX: 0,
          offsetY: 0,
          zoom: 1,
        },
      };
      setLastErasedLabels([]);
      onChange(nextItem);

      if (nextItem.autoEraseCode !== false) {
        void executeOcrErase(nextItem, true);
      } else {
        onNotify('success', `Đã tải ảnh "${file.name}".`);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể đọc tệp ảnh.');
    }
  };

  const handleRemoveImage = () => {
    if (item.cutoutUrl) {
      clearProcessedCacheForUrl(item.cutoutUrl);
      URL.revokeObjectURL(item.cutoutUrl);
    }
    if (item.imageUrl) {
      clearProcessedCacheForUrl(item.imageUrl);
      URL.revokeObjectURL(item.imageUrl);
    }
    setLastErasedLabels([]);
    onChange({
      ...item,
      imageUrl: null,
      cutoutUrl: null,
      imageName: null,
      transform: { ...item.transform, crop: null },
    });
    onNotify('info', 'Đã gỡ ảnh sản phẩm.');
  };

  const handleRestoreOriginal = () => {
    if (item.cutoutUrl) {
      clearProcessedCacheForUrl(item.cutoutUrl);
      URL.revokeObjectURL(item.cutoutUrl);
    }
    setLastErasedLabels([]);
    onChange({
      ...item,
      cutoutUrl: null,
    });
    onNotify('info', 'Đã khôi phục ảnh gốc.');
  };

  const handleDownload = async () => {
    if (!item.imageUrl) {
      onNotify('warning', 'Bạn chưa tải ảnh hộp quà. Ảnh xuất ra sẽ để khung trắng chờ ảnh.');
    }
    setDownloading(true);
    try {
      const blob = await renderGiftSetToBlob(item, brand);
      const filename = buildExportFilename(item);
      triggerBlobDownload(blob, filename);
      onNotify('success', `Đã tải ảnh "${filename}" (1080×1080 px).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể xuất ảnh PNG.');
    } finally {
      setDownloading(false);
    }
  };

  const activeImageUrl = item.cutoutUrl || item.imageUrl;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_480px] xl:grid-cols-[minmax(0,1fr)_520px] gap-6 items-start">
      <div className="bg-white border border-[#E5DDD5] rounded-2xl p-5 sm:p-6 shadow-sm order-2 lg:order-1">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-[#EFE8E1]">
          <div>
            <h2 className="text-base font-semibold text-[#241614]">Chi tiết Set quà</h2>
            <p className="text-xs text-[#78655E]">
              Chỉnh sửa ảnh và nội dung, bản xem trước bên cạnh tự cập nhật tức thì
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...item,
                title: 'Set G62',
                code: 'G62',
                subtitle: brand.defaultSubtitle,
                showSubtitle: true,
                fontScale: 100,
              })
            }
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B5750] hover:text-[#5A0B10] transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Đặt lại chữ
          </button>
        </div>

        <SetEditorFields
          item={item}
          onChange={onChange}
          onPickImageFile={handlePickImage}
          onRemoveImage={handleRemoveImage}
          onOpenCrop={() => setCropOpen(true)}
          onOpenEraser={() => setEraserOpen(true)}
          onRunOcrErase={() => void executeOcrErase(item, false)}
          onRestoreOriginal={handleRestoreOriginal}
          ocrBusy={ocrBusy}
          ocrProgress={ocrProgress}
          lastErasedLabels={lastErasedLabels}
        />
      </div>

      <div className="order-1 lg:order-2 lg:sticky lg:top-6 space-y-4">
        <div className="bg-white border border-[#E5DDD5] rounded-2xl p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-sm font-semibold text-[#241614]">Xem trước 1080 × 1080</span>
            <span className="text-xs text-[#78655E] tabular-nums">
              {rendering ? 'Đang cập nhật...' : 'Tỷ lệ 1:1'}
            </span>
          </div>

          <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-[#2D0406] shadow-md">
            <canvas ref={canvasRef} className="w-full h-full block" />
            {renderError && (
              <div className="absolute inset-0 bg-[#2D0406]/90 flex items-center justify-center p-6 text-center text-[#FFE5E5] text-sm">
                {renderError}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 h-12 px-5 text-sm font-semibold text-white bg-[#5A0B10] hover:bg-[#43070B] active:scale-[0.99] disabled:opacity-60 rounded-xl shadow-sm transition-all whitespace-nowrap"
          >
            {downloading ? (
              <>
                <Loader2 className="w-4.5 h-4.5 animate-spin" />
                Đang xuất ảnh PNG...
              </>
            ) : (
              <>
                <Download className="w-4.5 h-4.5" />
                Tải ảnh PNG (1080×1080)
              </>
            )}
          </button>

          <p className="mt-2.5 text-center text-[11px] text-[#8C7A72]">
            Xử lý hoàn toàn trên trình duyệt · Không tải ảnh lên máy chủ
          </p>
        </div>
      </div>

      {cropOpen && activeImageUrl && (
        <CropModal
          imageUrl={activeImageUrl}
          initialCrop={item.transform.crop}
          onClose={() => setCropOpen(false)}
          onApply={(crop) => {
            onChange({
              ...item,
              transform: {
                ...item.transform,
                crop,
              },
            });
            setCropOpen(false);
            onNotify('success', crop ? 'Đã áp dụng vùng cắt ảnh.' : 'Đã bỏ cắt, giữ nguyên ảnh gốc.');
          }}
        />
      )}

      {eraserOpen && item.imageUrl && activeImageUrl && (
        <EraserModal
          activeUrl={activeImageUrl}
          originalUrl={item.imageUrl}
          itemCode={item.code}
          onClose={() => setEraserOpen(false)}
          onNotify={onNotify}
          onApply={(newCleanedUrl) => {
            if (item.cutoutUrl) {
              clearProcessedCacheForUrl(item.cutoutUrl);
              URL.revokeObjectURL(item.cutoutUrl);
            }
            setLastErasedLabels([]);
            onChange({
              ...item,
              cutoutUrl: newCleanedUrl,
              transform: {
                ...item.transform,
                crop: null,
              },
            });
            setEraserOpen(false);
            onNotify('success', 'Đã lưu ảnh sau khi xóa mã quà / chữ thừa.');
          }}
        />
      )}
    </div>
  );
}
