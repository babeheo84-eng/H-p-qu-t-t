import { Check, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CropRect } from '../types';

interface CropModalProps {
  imageUrl: string;
  initialCrop: CropRect | null;
  onApply: (crop: CropRect | null) => void;
  onClose: () => void;
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

const MIN_SIZE = 0.08;

export function CropModal({ imageUrl, initialCrop, onApply, onClose }: CropModalProps) {
  const [crop, setCrop] = useState<CropRect>(
    initialCrop || { x: 0.04, y: 0.04, width: 0.92, height: 0.92 }
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    origin: CropRect;
  } | null>(null);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!dragRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const dx = (e.clientX - dragRef.current.startX) / rect.width;
      const dy = (e.clientY - dragRef.current.startY) / rect.height;
      const { mode, origin } = dragRef.current;

      let { x, y, width, height } = origin;

      if (mode === 'move') {
        x = Math.max(0, Math.min(1 - width, origin.x + dx));
        y = Math.max(0, Math.min(1 - height, origin.y + dy));
      } else if (mode === 'nw') {
        const nextX = Math.max(0, Math.min(origin.x + origin.width - MIN_SIZE, origin.x + dx));
        const nextY = Math.max(0, Math.min(origin.y + origin.height - MIN_SIZE, origin.y + dy));
        width = origin.x + origin.width - nextX;
        height = origin.y + origin.height - nextY;
        x = nextX;
        y = nextY;
      } else if (mode === 'ne') {
        const nextW = Math.max(MIN_SIZE, Math.min(1 - origin.x, origin.width + dx));
        const nextY = Math.max(0, Math.min(origin.y + origin.height - MIN_SIZE, origin.y + dy));
        width = nextW;
        height = origin.y + origin.height - nextY;
        y = nextY;
      } else if (mode === 'sw') {
        const nextX = Math.max(0, Math.min(origin.x + origin.width - MIN_SIZE, origin.x + dx));
        const nextH = Math.max(MIN_SIZE, Math.min(1 - origin.y, origin.height + dy));
        width = origin.x + origin.width - nextX;
        height = nextH;
        x = nextX;
      } else if (mode === 'se') {
        width = Math.max(MIN_SIZE, Math.min(1 - origin.x, origin.width + dx));
        height = Math.max(MIN_SIZE, Math.min(1 - origin.y, origin.height + dy));
      }

      setCrop({ x, y, width, height });
    };

    const onPointerUp = () => {
      dragRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const beginDrag = (mode: DragMode, e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      origin: { ...crop },
    };
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B090B]/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Cắt ảnh thủ công"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-[#E5DDD5] overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EFE8E1]">
          <div>
            <h2 className="font-semibold text-base text-[#241614]">Cắt ảnh thủ công</h2>
            <p className="text-xs text-[#78655E]">
              Kéo khung hoặc 4 góc để giữ lại đúng phần hộp quà Tết
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#6B5750] hover:bg-[#F4EFEA] transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
            aria-label="Đóng"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 bg-[#FAF7F4] flex-1 overflow-auto flex items-center justify-center select-none">
          <div
            ref={containerRef}
            className="relative inline-block max-w-full max-h-[58vh] touch-none"
          >
            <img
              src={imageUrl}
              alt="Ảnh gốc để cắt"
              className="block max-w-full max-h-[58vh] object-contain pointer-events-none select-none rounded-lg"
              draggable={false}
            />
            {/* Darkened outside overlay */}
            <div
              className="absolute inset-0 bg-black/45 pointer-events-none rounded-lg"
              style={{
                clipPath: `polygon(
                  0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%,
                  ${crop.x * 100}% ${crop.y * 100}%,
                  ${crop.x * 100}% ${(crop.y + crop.height) * 100}%,
                  ${(crop.x + crop.width) * 100}% ${(crop.y + crop.height) * 100}%,
                  ${(crop.x + crop.width) * 100}% ${crop.y * 100}%,
                  ${crop.x * 100}% ${crop.y * 100}%
                )`,
              }}
            />

            {/* Active crop box */}
            <div
              className="absolute border-2 border-[#E6C47A] shadow-[0_0_0_1px_rgba(0,0,0,0.4)] cursor-move touch-none"
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.width * 100}%`,
                height: `${crop.height * 100}%`,
              }}
              onPointerDown={(e) => beginDrag('move', e)}
            >
              {/* Rule of thirds guide */}
              <div className="absolute inset-0 pointer-events-none opacity-45">
                <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white" />
                <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white" />
                <div className="absolute top-1/3 left-0 right-0 h-px bg-white" />
                <div className="absolute top-2/3 left-0 right-0 h-px bg-white" />
              </div>

              {/* 4 corner handles */}
              <div
                onPointerDown={(e) => beginDrag('nw', e)}
                className="absolute -left-2.5 -top-2.5 w-6 h-6 bg-[#5A0B10] border-2 border-white rounded-full shadow cursor-nwse-resize touch-none"
                aria-label="Kéo góc trên trái"
              />
              <div
                onPointerDown={(e) => beginDrag('ne', e)}
                className="absolute -right-2.5 -top-2.5 w-6 h-6 bg-[#5A0B10] border-2 border-white rounded-full shadow cursor-nesw-resize touch-none"
                aria-label="Kéo góc trên phải"
              />
              <div
                onPointerDown={(e) => beginDrag('sw', e)}
                className="absolute -left-2.5 -bottom-2.5 w-6 h-6 bg-[#5A0B10] border-2 border-white rounded-full shadow cursor-nesw-resize touch-none"
                aria-label="Kéo góc dưới trái"
              />
              <div
                onPointerDown={(e) => beginDrag('se', e)}
                className="absolute -right-2.5 -bottom-2.5 w-6 h-6 bg-[#5A0B10] border-2 border-white rounded-full shadow cursor-nwse-resize touch-none"
                aria-label="Kéo góc dưới phải"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-[#EFE8E1] bg-white">
          <button
            type="button"
            onClick={() => onApply(null)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-[#5C4943] bg-[#F4EFEA] hover:bg-[#EAE2DA] rounded-xl transition-colors min-h-[44px] whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Bỏ cắt (giữ ảnh gốc)
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-sm font-medium text-[#473732] hover:bg-[#F4EFEA] rounded-xl transition-colors min-h-[44px] whitespace-nowrap"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={() => onApply(crop)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-[#5A0B10] hover:bg-[#43070B] rounded-xl transition-colors min-h-[44px] whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              Áp dụng vùng cắt
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
