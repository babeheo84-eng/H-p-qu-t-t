import {
  Crop,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  ScanText,
  SquareDashedMousePointer,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { DEFAULT_IMAGE_TRANSFORM, type GiftSetItem } from '../types';
import type { OcrProgressInfo } from '../utils/textEraser';
import { parseItemsLines } from '../utils/textParser';

interface SetEditorFieldsProps {
  item: GiftSetItem;
  onChange: (next: GiftSetItem) => void;
  onPickImageFile: (file: File) => void;
  onRemoveImage: () => void;
  onOpenCrop: () => void;
  onOpenEraser: () => void;
  onRunOcrErase: () => void;
  onRestoreOriginal: () => void;
  ocrBusy?: boolean;
  ocrProgress?: OcrProgressInfo | null;
  lastErasedLabels?: string[];
}

export function SetEditorFields({
  item,
  onChange,
  onPickImageFile,
  onRemoveImage,
  onOpenCrop,
  onOpenEraser,
  onRunOcrErase,
  onRestoreOriginal,
  ocrBusy = false,
  ocrProgress = null,
  lastErasedLabels = [],
}: SetEditorFieldsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const itemCount = parseItemsLines(item.itemsText).length;
  const displayThumbUrl = item.cutoutUrl || item.imageUrl;
  const autoEraseEnabled = item.autoEraseCode !== false; // default ON

  const updateTransform = <K extends keyof GiftSetItem['transform']>(
    key: K,
    value: GiftSetItem['transform'][K]
  ) => {
    onChange({
      ...item,
      transform: {
        ...item.transform,
        [key]: value,
      },
    });
  };

  const handleFileList = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file.type.startsWith('image/')) return;
    onPickImageFile(file);
  };

  return (
    <div className="space-y-6">
      {/* 1. Image Upload & Code/Text Eraser */}
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#241614]">Ảnh sản phẩm</h3>
          {item.imageUrl && (
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...item,
                  transform: { ...DEFAULT_IMAGE_TRANSFORM },
                })
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-[#6B5750] hover:text-[#5A0B10] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Đặt lại vị trí
            </button>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            handleFileList(e.target.files);
            e.target.value = '';
          }}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFileList(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex items-center gap-3.5 p-3.5 rounded-xl border border-dashed transition-colors min-h-[68px] ${
            dragging
              ? 'border-[#5A0B10] bg-[#5A0B10]/5'
              : 'border-[#CFC2B6] bg-[#FAF7F4] hover:border-[#5A0B10]/60'
          }`}
        >
          {displayThumbUrl ? (
            <img
              src={displayThumbUrl}
              alt={item.imageName || 'Ảnh hộp quà'}
              className="w-12 h-12 rounded-lg object-contain bg-white border border-[#E5DDD5] shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-lg bg-white border border-[#E5DDD5] flex items-center justify-center text-[#5A0B10] shrink-0">
              <Upload className="w-5 h-5" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-[#241614] truncate">
              {item.imageName || 'Bấm chọn hoặc kéo thả ảnh hộp quà'}
            </p>
            <p className="text-xs text-[#78655E]">
              PNG, JPG hoặc WEBP · Tự quét &amp; xóa mã số quà trên ảnh
            </p>
          </div>
          {item.imageUrl && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRemoveImage();
              }}
              className="p-2 rounded-lg text-[#78655E] hover:text-[#5A0B10] hover:bg-white transition-colors shrink-0 min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="Xóa ảnh"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Auto-erase gift code & custom text box */}
        <div className="space-y-3 p-3.5 bg-[#FAF4EC] border border-[#EADBC8] rounded-xl">
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#241614] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoEraseEnabled}
                onChange={(e) => onChange({ ...item, autoEraseCode: e.target.checked })}
                className="w-4 h-4 rounded accent-[#5A0B10]"
              />
              Tự động xóa mã quà khi đưa ảnh lên (VD: G62)
            </label>
          </div>

          <label className="block">
            <span className="block text-[11px] font-medium text-[#5C4943] mb-1">
              Chữ / mã cần xóa trên ảnh (cách nhau dấu phẩy)
            </span>
            <input
              type="text"
              value={item.eraseTextQuery ?? ''}
              onChange={(e) => onChange({ ...item, eraseTextQuery: e.target.value })}
              placeholder={item.code ? `Tự dò mã ${item.code} hoặc nhập thêm VD: Set G62, Zalo` : 'VD: G62, Set G62, G52'}
              className="w-full h-10 px-3 text-xs bg-white border border-[#D8C7B4] rounded-lg text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] transition-colors"
            />
          </label>

          {item.imageUrl && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRunOcrErase}
                disabled={ocrBusy}
                className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 h-10 px-3.5 text-xs font-semibold text-white bg-[#5A0B10] hover:bg-[#43070B] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
              >
                {ocrBusy ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Đang quét &amp; xóa chữ...
                  </>
                ) : (
                  <>
                    <ScanText className="w-3.5 h-3.5" />
                    Quét &amp; xóa chữ ngay
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onOpenEraser}
                disabled={ocrBusy}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3.5 text-xs font-semibold text-[#5A0B10] bg-white border border-[#D8C7B4] hover:bg-[#F5EDE3] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <SquareDashedMousePointer className="w-3.5 h-3.5" />
                Chọn / Khoanh xóa tay
              </button>

              <button
                type="button"
                onClick={onOpenCrop}
                disabled={ocrBusy}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-3 text-xs font-medium text-[#473732] bg-white border border-[#DDD3C9] hover:bg-[#F4EFEA] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Crop className="w-3.5 h-3.5" />
                {item.transform.crop ? 'Đã cắt' : 'Cắt ảnh'}
              </button>
            </div>
          )}

          {ocrBusy && ocrProgress && (
            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#5A0B10] tabular-nums">
                <span>{ocrProgress.label}</span>
                <span>{ocrProgress.percent}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#E5D7C6] overflow-hidden">
                <div
                  className="h-full bg-[#5A0B10] transition-all duration-200"
                  style={{ width: `${ocrProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          {!ocrBusy && item.cutoutUrl && (
            <div className="flex items-center justify-between gap-2 text-xs pt-0.5">
              <span className="font-medium text-[#1F6A42] truncate">
                {lastErasedLabels.length > 0
                  ? `Đã xóa: ${lastErasedLabels.join(', ')}`
                  : 'Đã áp dụng bản ảnh đã xóa chữ'}
              </span>
              <button
                type="button"
                onClick={onRestoreOriginal}
                className="text-[#6B5750] hover:text-[#5A0B10] underline whitespace-nowrap shrink-0"
              >
                Dùng lại ảnh gốc
              </button>
            </div>
          )}
        </div>

        {/* Fast solid-color white background option */}
        <div className="space-y-3 pt-1">
          <label className="flex items-center gap-2.5 text-sm text-[#241614] cursor-pointer select-none min-h-[36px]">
            <input
              type="checkbox"
              checked={item.transform.removeBg}
              onChange={(e) => updateTransform('removeBg', e.target.checked)}
              className="w-4.5 h-4.5 rounded accent-[#5A0B10]"
            />
            <span className="font-medium">Làm trắng nền xám/ngà xung quanh (tùy chọn)</span>
          </label>

          {item.transform.removeBg && (
            <div className="bg-[#FAF7F4] border border-[#EAE2DA] rounded-xl px-3.5 py-3">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-[#473732]">Độ nhạy làm trắng nền</span>
                <span className="font-semibold text-[#5A0B10] tabular-nums">
                  {item.transform.bgTolerance}
                </span>
              </div>
              <input
                type="range"
                min={5}
                max={80}
                step={1}
                value={item.transform.bgTolerance}
                onChange={(e) => updateTransform('bgTolerance', Number(e.target.value))}
                className="w-full studio-slider"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-[#473732]">Phóng to (Zoom)</span>
                <span className="text-[#6B5750] tabular-nums">
                  {Math.round(item.transform.zoom * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.4}
                step={0.02}
                value={item.transform.zoom}
                onChange={(e) => updateTransform('zoom', Number(e.target.value))}
                className="w-full studio-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-[#473732]">Dịch ngang (X)</span>
                <span className="text-[#6B5750] tabular-nums">{item.transform.offsetX}</span>
              </div>
              <input
                type="range"
                min={-150}
                max={150}
                step={1}
                value={item.transform.offsetX}
                onChange={(e) => updateTransform('offsetX', Number(e.target.value))}
                className="w-full studio-slider"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-[#473732]">Dịch dọc (Y)</span>
                <span className="text-[#6B5750] tabular-nums">{item.transform.offsetY}</span>
              </div>
              <input
                type="range"
                min={-150}
                max={150}
                step={1}
                value={item.transform.offsetY}
                onChange={(e) => updateTransform('offsetY', Number(e.target.value))}
                className="w-full studio-slider"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-[#EFE8E1]" />

      {/* 2. Text Content & Auto-fit */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3.5">
          <label className="block">
            <span className="block text-xs font-semibold text-[#473732] mb-1.5">
              Tiêu đề Set (dòng chữ lớn)
            </span>
            <input
              type="text"
              value={item.title}
              onChange={(e) => onChange({ ...item, title: e.target.value })}
              placeholder="VD: Set G62"
              className="w-full h-11 px-3.5 text-sm bg-[#FAF7F4] border border-[#DDD3C9] rounded-xl text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] focus:bg-white transition-colors"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-semibold text-[#473732] mb-1.5">
              Mã Set (khớp ảnh)
            </span>
            <input
              type="text"
              value={item.code}
              onChange={(e) => onChange({ ...item, code: e.target.value.toUpperCase() })}
              placeholder="VD: G62"
              className="w-full h-11 px-3.5 text-sm font-mono bg-[#FAF7F4] border border-[#DDD3C9] rounded-xl text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] focus:bg-white transition-colors"
            />
          </label>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-semibold text-[#473732]">Dòng phụ đề ngắn</span>
            <button
              type="button"
              onClick={() => onChange({ ...item, showSubtitle: !item.showSubtitle })}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#6B5750] hover:text-[#5A0B10] transition-colors whitespace-nowrap"
            >
              {item.showSubtitle ? (
                <>
                  <Eye className="w-3.5 h-3.5" /> Đang hiện
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5" /> Đang ẩn
                </>
              )}
            </button>
          </div>
          <input
            type="text"
            value={item.subtitle}
            onChange={(e) => onChange({ ...item, subtitle: e.target.value })}
            disabled={!item.showSubtitle}
            placeholder="Thành phần set quà gồm:"
            className="w-full h-11 px-3.5 text-sm bg-[#FAF7F4] border border-[#DDD3C9] rounded-xl text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] focus:bg-white disabled:opacity-50 transition-colors"
          />
        </div>

        <label className="block">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-[#473732]">
              Danh sách thành phần (mỗi món một dòng)
            </span>
            <span className="text-xs text-[#78655E] tabular-nums">{itemCount} món</span>
          </div>
          <textarea
            rows={7}
            value={item.itemsText}
            onChange={(e) => onChange({ ...item, itemsText: e.target.value })}
            placeholder={`Vang đỏ Chile 750ml\nHạt điều rang muối 250g\nTrà ô long hộp thiếc\n...`}
            className="w-full p-3.5 text-sm leading-relaxed bg-[#FAF7F4] border border-[#DDD3C9] rounded-xl text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] focus:bg-white transition-colors resize-y"
          />
        </label>

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-[#473732]">Cỡ chữ ưu tiên (Auto-fit)</span>
            <span className="font-semibold text-[#5A0B10] tabular-nums">{item.fontScale}%</span>
          </div>
          <input
            type="range"
            min={70}
            max={130}
            step={2}
            value={item.fontScale}
            onChange={(e) => onChange({ ...item, fontScale: Number(e.target.value) })}
            className="w-full studio-slider"
          />
          <div className="flex justify-between text-[11px] text-[#8C7A72] mt-1 tabular-nums">
            <span>70% (gọn)</span>
            <span>100%</span>
            <span>130% (to)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
