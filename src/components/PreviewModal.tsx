import { Download, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { BrandSettings, GiftSetItem } from '../types';
import {
  renderGiftSetCanvas,
  renderGiftSetToBlob,
  triggerBlobDownload,
} from '../utils/canvasRenderer';
import { buildExportFilename } from '../utils/textParser';

interface PreviewModalProps {
  item: GiftSetItem;
  brand: BrandSettings;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

export function PreviewModal({ item, brand, onClose, onNotify }: PreviewModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendering, setRendering] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const draw = async () => {
      if (!canvasRef.current) return;
      setRendering(true);
      setRenderError(null);
      try {
        await renderGiftSetCanvas(canvasRef.current, item, brand);
      } catch (err) {
        if (active) {
          setRenderError(err instanceof Error ? err.message : 'Lỗi khi vẽ ảnh xem trước.');
        }
      } finally {
        if (active) setRendering(false);
      }
    };
    draw();
    return () => {
      active = false;
    };
  }, [item, brand]);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const blob = await renderGiftSetToBlob(item, brand);
      const filename = buildExportFilename(item);
      triggerBlobDownload(blob, filename);
      onNotify('success', `Đã tải ảnh "${filename}" (1080×1080).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Không thể tải ảnh PNG.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B090B]/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Xem trước ${item.title}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-[#E5DDD5] overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#EFE8E1]">
          <div className="min-w-0">
            <h2 className="font-semibold text-base text-[#241614] truncate">
              Xem trước: {item.title || 'Set Quà Tết'}
            </h2>
            <p className="text-xs text-[#78655E] tabular-nums">Kích thước xuất: 1080 × 1080 px (PNG)</p>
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

        <div className="p-4 sm:p-5 bg-[#FAF7F4] overflow-auto flex items-center justify-center">
          <div className="relative w-full max-w-[480px] aspect-square rounded-xl overflow-hidden shadow-md bg-[#2D0406]">
            <canvas ref={canvasRef} className="w-full h-full block" />
            {rendering && (
              <div className="absolute inset-0 bg-[#2D0406]/55 flex items-center justify-center text-[#F5E6C8] text-sm gap-2">
                <Loader2 className="w-5 h-5 animate-spin" />
                Đang vẽ ảnh 1080×1080...
              </div>
            )}
            {renderError && (
              <div className="absolute inset-0 bg-[#2D0406]/90 flex items-center justify-center p-6 text-center text-[#FFE5E5] text-sm">
                {renderError}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-[#EFE8E1] bg-white">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 text-sm font-medium text-[#473732] hover:bg-[#F4EFEA] rounded-xl transition-colors min-h-[44px] whitespace-nowrap"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#5A0B10] hover:bg-[#43070B] disabled:opacity-60 rounded-xl transition-colors min-h-[44px] whitespace-nowrap"
          >
            {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            Tải lẻ ảnh PNG
          </button>
        </div>
      </div>
    </div>
  );
}
