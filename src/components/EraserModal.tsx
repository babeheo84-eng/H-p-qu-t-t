import {
  Check,
  Eraser,
  Loader2,
  Paintbrush,
  RotateCcw,
  ScanText,
  SquareDashedMousePointer,
  Undo2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadImageElement } from '../utils/imageProcessor';
import {
  detectWordsOnCanvas,
  inpaintRectOnCanvas,
  type DetectedWord,
} from '../utils/textEraser';

interface EraserModalProps {
  activeUrl: string;
  originalUrl: string;
  itemCode?: string;
  onApply: (newCleanedUrl: string) => void;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

type ToolMode = 'rect' | 'brush' | 'restore';

export function EraserModal({
  activeUrl,
  originalUrl,
  onApply,
  onClose,
  onNotify,
}: EraserModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const rectStartRef = useRef<{ x: number; y: number } | null>(null);

  const [tool, setTool] = useState<ToolMode>('rect');
  const [brushSize, setBrushSize] = useState(28);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [scanLabel, setScanLabel] = useState('');
  const [scanPercent, setScanPercent] = useState(0);
  const [detectedWords, setDetectedWords] = useState<DetectedWord[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canvasDim, setCanvasDim] = useState({ w: 800, h: 800 });

  // Preview rectangle in canvas pixels while dragging
  const [dragRect, setDragRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const loadIntoEditor = useCallback(
    async (sourceUrl: string, origUrl: string) => {
      setLoading(true);
      try {
        const [activeImg, origImg] = await Promise.all([
          loadImageElement(sourceUrl),
          loadImageElement(origUrl),
        ]);

        const maxSide = 1280;
        const rawW = activeImg.naturalWidth || activeImg.width;
        const rawH = activeImg.naturalHeight || activeImg.height;
        const scale = Math.min(1, maxSide / Math.max(rawW, rawH));
        const w = Math.max(1, Math.round(rawW * scale));
        const h = Math.max(1, Math.round(rawH * scale));

        setCanvasDim({ w, h });

        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(activeImg, 0, 0, w, h);

        const origCanvas = document.createElement('canvas');
        origCanvas.width = w;
        origCanvas.height = h;
        const octx = origCanvas.getContext('2d', { willReadFrequently: true });
        if (octx) {
          octx.drawImage(origImg, 0, 0, w, h);
          originalCanvasRef.current = origCanvas;
        }

        historyRef.current = [];
        setCanUndo(false);
        setDetectedWords([]);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Không thể mở công cụ xóa chữ.');
      } finally {
        setLoading(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    loadIntoEditor(activeUrl, originalUrl);
  }, [activeUrl, originalUrl, loadIntoEditor]);

  const pushHistory = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    try {
      const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
      historyRef.current.push(snap);
      if (historyRef.current.length > 18) {
        historyRef.current.shift();
      }
      setCanUndo(true);
    } catch {
      // ignore memory pressure
    }
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    if (!canvas || historyRef.current.length === 0) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    const prev = historyRef.current.pop();
    if (prev) ctx.putImageData(prev, 0, 0);
    setCanUndo(historyRef.current.length > 0);
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.max(0, Math.min(canvas.width, ((e.clientX - rect.left) / rect.width) * canvas.width)),
      y: Math.max(0, Math.min(canvas.height, ((e.clientY - rect.top) / rect.height) * canvas.height)),
    };
  };

  const applyBrushStroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const scaleFactor = Math.max(1, canvas.width / 500);
    const radius = (brushSize * scaleFactor) / 2;

    if (tool === 'brush') {
      // Paint transparent erase (on white card it looks cleanly white, or user uses Rect to blend color)
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = radius * 2;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(to.x, to.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (tool === 'restore' && originalCanvasRef.current) {
      const origCanvas = originalCanvasRef.current;
      const dist = Math.hypot(to.x - from.x, to.y - from.y);
      const steps = Math.max(1, Math.ceil(dist / Math.max(2, radius * 0.3)));
      for (let s = 0; s <= steps; s++) {
        const t = steps === 0 ? 1 : s / steps;
        const cx = from.x + (to.x - from.x) * t;
        const cy = from.y + (to.y - from.y) * t;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(origCanvas, 0, 0);
        ctx.restore();
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (loading || scanning) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    if (!pt) return;

    if (tool === 'rect') {
      rectStartRef.current = pt;
      setDragRect({ x: pt.x, y: pt.y, width: 0, height: 0 });
      return;
    }

    pushHistory();
    isDrawingRef.current = true;
    lastPointRef.current = pt;
    applyBrushStroke(pt, pt);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (loading || scanning) return;
    const pt = getCanvasPoint(e);
    if (!pt) return;

    if (tool === 'rect' && rectStartRef.current) {
      e.preventDefault();
      const s = rectStartRef.current;
      setDragRect({
        x: Math.min(s.x, pt.x),
        y: Math.min(s.y, pt.y),
        width: Math.abs(pt.x - s.x),
        height: Math.abs(pt.y - s.y),
      });
      return;
    }

    if (!isDrawingRef.current || !lastPointRef.current) return;
    e.preventDefault();
    applyBrushStroke(lastPointRef.current, pt);
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    if (tool === 'rect' && rectStartRef.current && dragRect) {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d', { willReadFrequently: true });
      if (ctx && dragRect.width >= 6 && dragRect.height >= 6) {
        pushHistory();
        inpaintRectOnCanvas(ctx, dragRect);
      }
      rectStartRef.current = null;
      setDragRect(null);
      return;
    }
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleScanWords = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setScanning(true);
    setScanLabel('Đang quét tìm chữ trên ảnh...');
    setScanPercent(10);
    try {
      const words = await detectWordsOnCanvas(canvas, (info) => {
        setScanLabel(info.label);
        setScanPercent(info.percent);
      });
      setDetectedWords(words);
      if (words.length === 0) {
        onNotify(
          'info',
          'Không nhận diện được chữ rõ nét. Bạn hãy kéo khung "Khoanh xóa ô chữ" trực tiếp lên mã quà!'
        );
      } else {
        onNotify(
          'success',
          `Tìm thấy ${words.length} cụm chữ. Bấm vào thẻ chữ muốn xóa ở thanh phía trên!`
        );
      }
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? `Lỗi quét OCR: ${err.message}` : 'Không thể quét chữ trên ảnh.'
      );
    } finally {
      setScanning(false);
    }
  };

  const handleEraseDetectedWord = (idx: number) => {
    const word = detectedWords[idx];
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!word || !ctx) return;

    pushHistory();
    const padX = Math.max(6, Math.round(word.rect.height * 0.22));
    const padY = Math.max(5, Math.round(word.rect.height * 0.2));
    inpaintRectOnCanvas(ctx, {
      x: word.rect.x - padX,
      y: word.rect.y - padY,
      width: word.rect.width + padX * 2,
      height: word.rect.height + padY * 2,
    });
    setDetectedWords((prev) => prev.filter((_, i) => i !== idx));
    onNotify('success', `Đã xóa chữ "${word.text}".`);
  };

  const handleResetToOriginal = () => {
    pushHistory();
    const canvas = canvasRef.current;
    if (canvas && originalCanvasRef.current) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(originalCanvasRef.current, 0, 0);
      }
    }
    setDetectedWords([]);
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          onNotify('error', 'Không thể lưu ảnh sau khi xóa chữ.');
          return;
        }
        onApply(URL.createObjectURL(blob));
      },
      'image/png',
      1
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B090B]/80 flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Chọn hoặc khoanh vùng chữ cần xóa"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-[#E5DDD5] overflow-hidden flex flex-col max-h-[94vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#EFE8E1]">
          <div className="min-w-0">
            <h2 className="font-semibold text-base text-[#241614] truncate">
              Chọn &amp; xóa mã quà, chữ thừa trên ảnh
            </h2>
            <p className="text-xs text-[#78655E]">
              Kéo ô chữ nhật đè lên mã như <strong>G62</strong> để xóa liền màu nền, hoặc bấm <strong>Quét chữ trên ảnh</strong> để chọn xóa nhanh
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

        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-3 bg-[#FAF7F4] border-b border-[#EFE8E1]">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setTool('rect')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors min-h-[38px] whitespace-nowrap ${
                tool === 'rect'
                  ? 'bg-[#5A0B10] text-white'
                  : 'bg-white border border-[#DDD3C9] text-[#473732] hover:bg-[#F4EFEA]'
              }`}
            >
              <SquareDashedMousePointer className="w-3.5 h-3.5" />
              Khoanh xóa ô chữ
            </button>

            <button
              type="button"
              onClick={() => setTool('brush')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors min-h-[38px] whitespace-nowrap ${
                tool === 'brush'
                  ? 'bg-[#5A0B10] text-white'
                  : 'bg-white border border-[#DDD3C9] text-[#473732] hover:bg-[#F4EFEA]'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              Cọ tẩy xóa
            </button>

            <button
              type="button"
              onClick={() => setTool('restore')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-colors min-h-[38px] whitespace-nowrap ${
                tool === 'restore'
                  ? 'bg-[#5A0B10] text-white'
                  : 'bg-white border border-[#DDD3C9] text-[#473732] hover:bg-[#F4EFEA]'
              }`}
            >
              <Paintbrush className="w-3.5 h-3.5" />
              Khôi phục
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleScanWords}
              disabled={scanning || loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#5A0B10] bg-[#E6C47A]/40 hover:bg-[#E6C47A]/60 disabled:opacity-50 rounded-lg transition-colors min-h-[38px] whitespace-nowrap"
            >
              {scanning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ScanText className="w-3.5 h-3.5" />
              )}
              Quét chữ trên ảnh
            </button>

            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo || scanning}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-[#473732] bg-white border border-[#DDD3C9] hover:bg-[#F4EFEA] disabled:opacity-40 rounded-lg transition-colors min-h-[38px] whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Hoàn tác
            </button>

            <button
              type="button"
              onClick={handleResetToOriginal}
              disabled={scanning || loading}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-[#473732] bg-white border border-[#DDD3C9] hover:bg-[#F4EFEA] disabled:opacity-40 rounded-lg transition-colors min-h-[38px] whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Ảnh gốc
            </button>
          </div>
        </div>

        {/* Detected OCR word chips */}
        {detectedWords.length > 0 && (
          <div className="px-4 sm:px-5 py-2.5 bg-[#FFF9F0] border-b border-[#EFE0C9] flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#5A3A0E] shrink-0">
              Bấm vào chữ cần xóa:
            </span>
            <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto">
              {detectedWords.map((w, idx) => (
                <button
                  key={`${w.text}-${idx}`}
                  type="button"
                  onClick={() => handleEraseDetectedWord(idx)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-white border border-[#DEC9A8] hover:bg-[#5A0B10] hover:text-white hover:border-[#5A0B10] text-[#241614] rounded-md transition-colors"
                  title="Bấm để xóa chữ này khỏi ảnh"
                >
                  <span>{w.text}</span>
                  <X className="w-3 h-3 opacity-70" />
                </button>
              ))}
            </div>
          </div>
        )}

        {tool !== 'rect' && (
          <div className="flex items-center gap-3 px-4 sm:px-5 py-2 bg-white border-b border-[#EFE8E1]">
            <span className="text-xs font-medium text-[#473732] whitespace-nowrap">Cỡ cọ:</span>
            <input
              type="range"
              min={8}
              max={90}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="w-48 studio-slider"
            />
            <span className="text-xs font-semibold text-[#5A0B10] tabular-nums w-10">
              {brushSize}px
            </span>
          </div>
        )}

        <div className="relative flex-1 overflow-auto p-3 sm:p-5 bg-[#EDE6DF] flex items-center justify-center min-h-[280px]">
          <div className="relative rounded-xl overflow-hidden shadow-md border border-[#D8CEC4] bg-white">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`block max-w-full max-h-[54vh] w-auto h-auto touch-none select-none ${
                tool === 'rect' ? 'cursor-crosshair' : 'cursor-cell'
              }`}
              style={{ aspectRatio: `${canvasDim.w} / ${canvasDim.h}` }}
            />

            {/* Highlight boxes for OCR-detected words */}
            {detectedWords.map((w, idx) => (
              <button
                key={`box-${idx}`}
                type="button"
                onClick={() => handleEraseDetectedWord(idx)}
                className="absolute border-2 border-[#E11D48] bg-[#E11D48]/15 hover:bg-[#E11D48]/35 transition-colors cursor-pointer"
                style={{
                  left: `${(w.rect.x / canvasDim.w) * 100}%`,
                  top: `${(w.rect.y / canvasDim.h) * 100}%`,
                  width: `${(w.rect.width / canvasDim.w) * 100}%`,
                  height: `${(w.rect.height / canvasDim.h) * 100}%`,
                }}
                title={`Bấm để xóa "${w.text}"`}
                aria-label={`Xóa chữ ${w.text}`}
              />
            ))}

            {/* Active drag selection rectangle */}
            {dragRect && dragRect.width > 1 && dragRect.height > 1 && (
              <div
                className="absolute border-2 border-dashed border-[#5A0B10] bg-[#5A0B10]/15 pointer-events-none"
                style={{
                  left: `${(dragRect.x / canvasDim.w) * 100}%`,
                  top: `${(dragRect.y / canvasDim.h) * 100}%`,
                  width: `${(dragRect.width / canvasDim.w) * 100}%`,
                  height: `${(dragRect.height / canvasDim.h) * 100}%`,
                }}
              />
            )}
          </div>

          {(loading || scanning) && (
            <div className="absolute inset-0 bg-[#1B090B]/60 flex flex-col items-center justify-center text-white p-6 text-center gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-[#E6C47A]" />
              <div className="text-sm font-medium">{scanning ? scanLabel : 'Đang mở ảnh...'}</div>
              {scanning && (
                <div className="w-60 h-2 rounded-full bg-white/20 overflow-hidden">
                  <div
                    className="h-full bg-[#E6C47A] transition-all duration-200"
                    style={{ width: `${scanPercent}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-4 sm:px-5 py-3.5 border-t border-[#EFE8E1] bg-white">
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
            disabled={loading || scanning}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#5A0B10] hover:bg-[#43070B] disabled:opacity-50 rounded-xl transition-colors min-h-[44px] whitespace-nowrap"
          >
            <Check className="w-4 h-4" />
            Lưu ảnh đã xóa chữ
          </button>
        </div>
      </div>
    </div>
  );
}
