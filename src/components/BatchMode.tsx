import JSZip from 'jszip';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Eye,
  FileText,
  ImagePlus,
  Link2,
  Loader2,
  Pencil,
  ScanText,
  SlidersHorizontal,
  SquareDashedMousePointer,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  SAMPLE_BATCH_TEXT,
  type BrandSettings,
  type GiftSetItem,
  type UnmatchedImage,
} from '../types';
import {
  clearProcessedCacheForUrl,
  renderGiftSetToBlob,
  triggerBlobDownload,
} from '../utils/canvasRenderer';
import { autoEraseCodeOnImage } from '../utils/textEraser';
import {
  buildExportFilename,
  extractSetCode,
  matchFilenameToSet,
  parseBatchSetsText,
  parseItemsLines,
} from '../utils/textParser';
import { BatchEditModal } from './BatchEditModal';
import { EraserModal } from './EraserModal';
import { PreviewModal } from './PreviewModal';

interface BatchModeProps {
  brand: BrandSettings;
  rawText: string;
  sets: GiftSetItem[];
  unmatchedImages: UnmatchedImage[];
  onRawTextChange: (text: string) => void;
  onSetsChange: (sets: GiftSetItem[]) => void;
  onUnmatchedChange: (images: UnmatchedImage[]) => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void;
}

export function BatchMode({
  brand,
  rawText,
  sets,
  unmatchedImages,
  onRawTextChange,
  onSetsChange,
  onUnmatchedChange,
  onNotify,
}: BatchModeProps) {
  const bulkFileInputRef = useRef<HTMLInputElement>(null);
  const rowFileInputRef = useRef<HTMLInputElement>(null);
  const [replacingSetId, setReplacingSetId] = useState<string | null>(null);
  const [draggingBulk, setDraggingBulk] = useState(false);
  const [dragOverSetId, setDragOverSetId] = useState<string | null>(null);
  const [draggedUnmatchedId, setDraggedUnmatchedId] = useState<string | null>(null);

  const [previewItem, setPreviewItem] = useState<GiftSetItem | null>(null);
  const [editingItem, setEditingItem] = useState<GiftSetItem | null>(null);
  const [erasingItem, setErasingItem] = useState<GiftSetItem | null>(null);

  const [batchRemoveBg, setBatchRemoveBg] = useState(false);
  const [batchTolerance, setBatchTolerance] = useState(24);
  const [batchCustomEraseText, setBatchCustomEraseText] = useState('');
  const [batchAutoEraseCode, setBatchAutoEraseCode] = useState(true);

  // Batch OCR erase progress
  const [batchOcrRunning, setBatchOcrRunning] = useState(false);
  const [batchOcrProgress, setBatchOcrProgress] = useState<{
    current: number;
    total: number;
    percent: number;
    label: string;
  }>({ current: 0, total: 0, percent: 0, label: '' });

  // ZIP export state
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{
    current: number;
    total: number;
    label: string;
  }>({
    current: 0,
    total: 0,
    label: '',
  });
  const [onlyWithImage, setOnlyWithImage] = useState(true);

  const setsWithImage = sets.filter((s) => Boolean(s.imageUrl)).length;
  const setsMissingImage = sets.length - setsWithImage;

  const revokeSetUrls = (s?: GiftSetItem | null) => {
    if (!s) return;
    if (s.cutoutUrl) {
      clearProcessedCacheForUrl(s.cutoutUrl);
      URL.revokeObjectURL(s.cutoutUrl);
    }
    if (s.imageUrl) {
      clearProcessedCacheForUrl(s.imageUrl);
      URL.revokeObjectURL(s.imageUrl);
    }
  };

  const runBatchOcrOnSets = async (targetSets: GiftSetItem[], onlyMissingCutout = true) => {
    const queue = targetSets.filter((s) =>
      onlyMissingCutout ? Boolean(s.imageUrl) && !s.cutoutUrl : Boolean(s.imageUrl)
    );
    if (queue.length === 0) {
      onNotify('info', 'Không có ảnh nào cần quét xóa mã quà.');
      return;
    }

    setBatchOcrRunning(true);
    let workingSets = targetSets.map((s) => ({ ...s }));
    let totalErasedSets = 0;

    try {
      for (let i = 0; i < queue.length; i++) {
        const target = queue[i];
        if (!target.imageUrl) continue;

        setBatchOcrProgress({
          current: i + 1,
          total: queue.length,
          percent: 0,
          label: `Đang quét mã ${i + 1}/${queue.length} (${target.title || target.code})...`,
        });

        try {
          const customQuery = [target.eraseTextQuery || '', batchCustomEraseText]
            .filter(Boolean)
            .join(', ');

          const res = await autoEraseCodeOnImage(
            target.imageUrl,
            {
              crop: target.transform.crop,
              itemCode: target.code,
              customEraseText: customQuery,
              autoDetectCode: batchAutoEraseCode,
            },
            (info) => {
              setBatchOcrProgress({
                current: i + 1,
                total: queue.length,
                percent: info.percent,
                label: `(${i + 1}/${queue.length}) ${target.title}: ${info.label}`,
              });
            }
          );

          if (res.erasedTexts.length > 0) {
            workingSets = workingSets.map((s) => {
              if (s.id !== target.id) return s;
              if (s.cutoutUrl) {
                clearProcessedCacheForUrl(s.cutoutUrl);
                URL.revokeObjectURL(s.cutoutUrl);
              }
              return {
                ...s,
                cutoutUrl: res.resultUrl,
                transform: { ...s.transform, crop: null },
              };
            });
            onSetsChange(workingSets);
            totalErasedSets++;
          } else {
            URL.revokeObjectURL(res.resultUrl);
          }
        } catch (err) {
          onNotify(
            'warning',
            `Không quét được "${target.title}": ${err instanceof Error ? err.message : 'Lỗi OCR'}.`
          );
        }

        await new Promise((r) => window.setTimeout(r, 60));
      }

      onNotify(
        totalErasedSets > 0 ? 'success' : 'info',
        totalErasedSets > 0
          ? `Đã tự động xóa mã quà trên ${totalErasedSets}/${queue.length} ảnh!`
          : `Đã quét xong ${queue.length} ảnh nhưng chưa thấy mã phù hợp. Bạn có thể nhập thêm vào ô chữ cần xóa hoặc bấm "Chỉnh sửa → Chọn / Khoanh xóa tay".`
      );
    } finally {
      setBatchOcrRunning(false);
    }
  };

  const handleParseText = (sourceText?: string) => {
    const textToParse = sourceText !== undefined ? sourceText : rawText;
    try {
      const parsed = parseBatchSetsText(textToParse, brand.defaultSubtitle);
      if (parsed.length === 0) {
        onNotify(
          'warning',
          'Không tìm thấy Set quà nào. Hãy dán danh sách và ngăn cách các Set bằng dòng trống hoặc dòng ---.'
        );
        return;
      }

      const existingByCode = new Map<string, GiftSetItem>();
      sets.forEach((s) => {
        if (s.imageUrl && s.code) existingByCode.set(s.code.toUpperCase(), s);
      });

      const merged = parsed.map((newSet) => {
        const match = existingByCode.get(newSet.code.toUpperCase());
        if (match && match.imageUrl) {
          existingByCode.delete(newSet.code.toUpperCase());
          return {
            ...newSet,
            imageUrl: match.imageUrl,
            cutoutUrl: match.cutoutUrl || null,
            imageName: match.imageName,
            eraseTextQuery: match.eraseTextQuery || batchCustomEraseText,
            autoEraseCode: batchAutoEraseCode,
            transform: { ...match.transform },
          };
        }
        return {
          ...newSet,
          eraseTextQuery: batchCustomEraseText,
          autoEraseCode: batchAutoEraseCode,
          transform: {
            ...newSet.transform,
            removeBg: batchRemoveBg,
            bgTolerance: batchTolerance,
          },
        };
      });

      const stillUnmatched: UnmatchedImage[] = [];
      let matchedFromTray = 0;

      unmatchedImages.forEach((img) => {
        const target = merged.find(
          (s) => !s.imageUrl && matchFilenameToSet(img.name, s.code, s.title)
        );
        if (target) {
          target.imageUrl = img.url;
          target.cutoutUrl = null;
          target.imageName = img.name;
          matchedFromTray++;
        } else {
          stillUnmatched.push(img);
        }
      });

      onSetsChange(merged);
      onUnmatchedChange(stillUnmatched);

      onNotify(
        'success',
        matchedFromTray > 0
          ? `Đã tách ${merged.length} Set và tự khớp thêm ${matchedFromTray} ảnh.`
          : `Đã tách thành công ${merged.length} Set quà.`
      );

      if (batchAutoEraseCode && matchedFromTray > 0) {
        void runBatchOcrOnSets(merged, true);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi tách danh sách Set.');
    }
  };

  const handleLoadSample = () => {
    onRawTextChange(SAMPLE_BATCH_TEXT);
    handleParseText(SAMPLE_BATCH_TEXT);
  };

  const handleBulkImages = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const validFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (validFiles.length === 0) {
        onNotify('warning', 'Không có tệp ảnh hợp lệ (PNG, JPG, WEBP).');
        return;
      }

      const nextSets = sets.map((s) => ({ ...s }));
      const nextUnmatched = [...unmatchedImages];
      let matchedCount = 0;
      let unmatchedCount = 0;

      validFiles.forEach((file) => {
        const url = URL.createObjectURL(file);
        const detectedCode = extractSetCode(file.name);

        const targetIdx = nextSets.findIndex(
          (s) => !s.imageUrl && matchFilenameToSet(file.name, s.code, s.title)
        );

        if (targetIdx !== -1) {
          nextSets[targetIdx] = {
            ...nextSets[targetIdx],
            imageUrl: url,
            cutoutUrl: null,
            imageName: file.name,
            autoEraseCode: batchAutoEraseCode,
            eraseTextQuery: nextSets[targetIdx].eraseTextQuery || batchCustomEraseText,
            transform: {
              ...nextSets[targetIdx].transform,
              removeBg: batchRemoveBg,
              bgTolerance: batchTolerance,
              crop: null,
              zoom: 1,
              offsetX: 0,
              offsetY: 0,
            },
          };
          matchedCount++;
        } else {
          nextUnmatched.push({
            id: `unmatched-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            url,
            name: file.name,
            detectedCode,
          });
          unmatchedCount++;
        }
      });

      onSetsChange(nextSets);
      onUnmatchedChange(nextUnmatched);

      if (sets.length === 0) {
        onNotify(
          'info',
          `Đã tải ${validFiles.length} ảnh vào khay "Ảnh chưa gắn". Hãy bấm "Tách danh sách" để tự khớp theo mã Set.`
        );
      } else {
        onNotify(
          'success',
          `Đã tự khớp ${matchedCount}/${validFiles.length} ảnh.${
            unmatchedCount > 0 ? ` ${unmatchedCount} ảnh chưa trùng mã đang nằm trong khay phía dưới.` : ''
          }`
        );

        // Automatically scan & erase gift codes on newly matched images when enabled
        if (batchAutoEraseCode && matchedCount > 0) {
          void runBatchOcrOnSets(nextSets, true);
        }
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Lỗi khi xử lý tải ảnh hàng loạt.');
    }
  };

  const assignUnmatchedToSet = (unmatchedId: string, setId: string) => {
    const img = unmatchedImages.find((u) => u.id === unmatchedId);
    const target = sets.find((s) => s.id === setId);
    if (!img || !target) return;

    const oldUrl = target.imageUrl;
    const oldCutout = target.cutoutUrl;
    const nextSets = sets.map((s) =>
      s.id === setId
        ? {
            ...s,
            imageUrl: img.url,
            cutoutUrl: null,
            imageName: img.name,
            autoEraseCode: batchAutoEraseCode,
            transform: {
              ...s.transform,
              removeBg: batchRemoveBg,
              bgTolerance: batchTolerance,
              crop: null,
              zoom: 1,
              offsetX: 0,
              offsetY: 0,
            },
          }
        : s
    );

    const nextUnmatched = unmatchedImages.filter((u) => u.id !== unmatchedId);
    if (oldCutout) {
      clearProcessedCacheForUrl(oldCutout);
      URL.revokeObjectURL(oldCutout);
    }
    if (oldUrl && oldUrl !== img.url) {
      clearProcessedCacheForUrl(oldUrl);
      URL.revokeObjectURL(oldUrl);
    }

    onSetsChange(nextSets);
    onUnmatchedChange(nextUnmatched);
    onNotify('success', `Đã gắn ảnh "${img.name}" vào ${target.title}.`);

    if (batchAutoEraseCode) {
      const updatedSet = nextSets.find((s) => s.id === setId);
      if (updatedSet) {
        void runBatchOcrOnSets([updatedSet], false);
      }
    }
  };

  const removeUnmatchedImage = (id: string) => {
    const img = unmatchedImages.find((u) => u.id === id);
    if (img) {
      clearProcessedCacheForUrl(img.url);
      URL.revokeObjectURL(img.url);
    }
    onUnmatchedChange(unmatchedImages.filter((u) => u.id !== id));
  };

  const handleReplaceRowImage = (file: File) => {
    if (!replacingSetId) return;
    if (!file.type.startsWith('image/')) {
      onNotify('warning', 'Vui lòng chọn tệp ảnh PNG, JPG hoặc WEBP.');
      return;
    }
    const target = sets.find((s) => s.id === replacingSetId);
    if (!target) return;

    revokeSetUrls(target);

    const url = URL.createObjectURL(file);
    const nextSets = sets.map((s) =>
      s.id === replacingSetId
        ? {
            ...s,
            imageUrl: url,
            cutoutUrl: null,
            imageName: file.name,
            transform: {
              ...s.transform,
              crop: null,
              zoom: 1,
              offsetX: 0,
              offsetY: 0,
            },
          }
        : s
    );
    onSetsChange(nextSets);
    setReplacingSetId(null);
    onNotify('success', `Đã đổi ảnh cho ${target.title}.`);

    if (batchAutoEraseCode) {
      const updatedSet = nextSets.find((s) => s.id === replacingSetId);
      if (updatedSet) {
        void runBatchOcrOnSets([updatedSet], false);
      }
    }
  };

  const handleDeleteSet = (id: string) => {
    const target = sets.find((s) => s.id === id);
    revokeSetUrls(target);
    onSetsChange(sets.filter((s) => s.id !== id));
    if (target) {
      onNotify('info', `Đã xóa "${target.title}" khỏi danh sách.`);
    }
  };

  const handleApplyBatchBgToAll = (removeBg: boolean, tolerance: number) => {
    setBatchRemoveBg(removeBg);
    setBatchTolerance(tolerance);
    if (sets.length > 0) {
      onSetsChange(
        sets.map((s) => ({
          ...s,
          transform: {
            ...s.transform,
            removeBg,
            bgTolerance: tolerance,
          },
        }))
      );
    }
  };

  const handleExportZip = async () => {
    const targets = onlyWithImage ? sets.filter((s) => Boolean(s.imageUrl)) : sets;
    if (targets.length === 0) {
      onNotify(
        'warning',
        sets.length === 0
          ? 'Chưa có Set quà nào để xuất.'
          : 'Chưa có Set nào được gắn ảnh. Hãy tải ảnh hoặc bỏ chọn "Chỉ xuất Set đã có ảnh".'
      );
      return;
    }

    setExporting(true);
    setExportProgress({ current: 0, total: targets.length, label: 'Đang chuẩn bị...' });

    try {
      const zip = new JSZip();
      const usedNames = new Map<string, number>();

      for (let i = 0; i < targets.length; i++) {
        const setItem = targets[i];
        setExportProgress({
          current: i + 1,
          total: targets.length,
          label: `Đang tạo ${i + 1}/${targets.length} ảnh (${setItem.title || setItem.code})...`,
        });

        const blob = await renderGiftSetToBlob(setItem, brand);
        let filename = buildExportFilename(setItem);

        const count = usedNames.get(filename) || 0;
        usedNames.set(filename, count + 1);
        if (count > 0) {
          filename = filename.replace(/\.png$/i, `-${count + 1}.png`);
        }

        zip.file(filename, blob);
        await new Promise((resolve) => window.setTimeout(resolve, 65));
      }

      setExportProgress({
        current: targets.length,
        total: targets.length,
        label: 'Đang nén file ZIP...',
      });

      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 5 },
      });
      const zipFilename = 'bo-anh-qua-tet-2027-goc-tet-nha-ngoc.zip';
      triggerBlobDownload(zipBlob, zipFilename);

      onNotify('success', `Xuất thành công ${targets.length} ảnh vào file "${zipFilename}".`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Có lỗi khi tạo file ZIP.');
    } finally {
      setExporting(false);
    }
  };

  const handleRowDrop = (e: React.DragEvent, setId: string) => {
    e.preventDefault();
    setDragOverSetId(null);

    const unmatchedId = e.dataTransfer.getData('text/unmatched-id') || draggedUnmatchedId;
    if (unmatchedId) {
      assignUnmatchedToSet(unmatchedId, setId);
      setDraggedUnmatchedId(null);
      return;
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (!file.type.startsWith('image/')) return;
      const target = sets.find((s) => s.id === setId);
      if (!target) return;
      revokeSetUrls(target);
      const url = URL.createObjectURL(file);
      const nextSets = sets.map((s) =>
        s.id === setId
          ? {
              ...s,
              imageUrl: url,
              cutoutUrl: null,
              imageName: file.name,
              transform: { ...s.transform, crop: null, zoom: 1, offsetX: 0, offsetY: 0 },
            }
          : s
      );
      onSetsChange(nextSets);
      onNotify('success', `Đã gắn ảnh "${file.name}" vào ${target.title}.`);

      if (batchAutoEraseCode) {
        const updatedSet = nextSets.find((s) => s.id === setId);
        if (updatedSet) {
          void runBatchOcrOnSets([updatedSet], false);
        }
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="bg-white border border-[#E5DDD5] rounded-2xl p-5 shadow-sm flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <h2 className="text-base font-semibold text-[#241614]">1. Dán danh sách nhiều Set</h2>
            <button
              type="button"
              onClick={handleLoadSample}
              className="text-xs font-semibold text-[#5A0B10] hover:underline whitespace-nowrap"
            >
              Nạp mẫu thử (3 Set)
            </button>
          </div>
          <p className="text-xs text-[#6B5750] mb-3">
            Ngăn cách các Set bằng dòng trống hoặc dòng ---
          </p>

          <textarea
            value={rawText}
            onChange={(e) => onRawTextChange(e.target.value)}
            rows={8}
            placeholder={`Set G52 gồm:\n• Vang đỏ Pháp 750ml\n• Hạt mắc ca Úc 250g\n---\nSet G62 gồm:\n- Trà ô long hộp thiếc\n- Bánh quy bơ cao cấp`}
            className="w-full flex-1 min-h-[190px] p-3.5 text-sm leading-relaxed bg-[#FAF7F4] border border-[#DDD3C9] rounded-xl text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] focus:bg-white transition-colors resize-y"
          />

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => handleParseText()}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-[#5A0B10] hover:bg-[#43070B] rounded-xl transition-colors whitespace-nowrap"
            >
              <FileText className="w-4 h-4" />
              Tách danh sách Set
            </button>
            {sets.length > 0 && (
              <span className="text-xs text-[#78655E] tabular-nums">
                Đang có {sets.length} Set trong danh sách
              </span>
            )}
          </div>
        </section>

        <section className="bg-white border border-[#E5DDD5] rounded-2xl p-5 shadow-sm flex flex-col">
          <div className="mb-1.5">
            <h2 className="text-base font-semibold text-[#241614]">2. Tải ảnh hàng loạt &amp; tự khớp</h2>
          </div>
          <p className="text-xs text-[#6B5750] mb-3">
            Tự động dò mã Set (như G52, G59, G60, G62) trong tên file ảnh không phân biệt hoa/thường
          </p>

          <input
            ref={bulkFileInputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              handleBulkImages(e.target.files);
              e.target.value = '';
            }}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDraggingBulk(true);
            }}
            onDragLeave={() => setDraggingBulk(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDraggingBulk(false);
              handleBulkImages(e.dataTransfer.files);
            }}
            onClick={() => bulkFileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                bulkFileInputRef.current?.click();
              }
            }}
            className={`flex-1 min-h-[160px] flex flex-col items-center justify-center text-center p-5 rounded-xl border-2 border-dashed transition-colors ${
              draggingBulk
                ? 'border-[#5A0B10] bg-[#5A0B10]/5'
                : 'border-[#CFC2B6] bg-[#FAF7F4] hover:border-[#5A0B10]/60'
            }`}
          >
            <div className="w-11 h-11 rounded-2xl bg-white border border-[#E5DDD5] flex items-center justify-center text-[#5A0B10] mb-2.5 shadow-xs">
              <ImagePlus className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-[#241614] mb-1">
              Chọn hoặc kéo thả 10–20 ảnh cùng lúc
            </p>
            <p className="text-xs text-[#78655E]">
              Hỗ trợ PNG, JPG, WEBP · Ví dụ: G52.jpg, set-g62.png
            </p>
          </div>

          {/* Batch Code/Text Eraser & White Background Controls */}
          <div className="mt-3.5 space-y-2.5 pt-3 border-t border-[#EFE8E1]">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#241614] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={batchAutoEraseCode}
                onChange={(e) => setBatchAutoEraseCode(e.target.checked)}
                className="w-4 h-4 rounded accent-[#5A0B10]"
              />
              <span>Tự động quét &amp; xóa mã quà trên ảnh (VD: G62)</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={batchCustomEraseText}
                onChange={(e) => setBatchCustomEraseText(e.target.value)}
                placeholder="Chữ cần xóa chung (tùy chọn, cách dấu phẩy)"
                className="flex-1 min-w-[180px] h-9 px-3 text-xs bg-[#FAF7F4] border border-[#DDD3C9] rounded-lg text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] focus:bg-white"
              />
              <button
                type="button"
                onClick={() => void runBatchOcrOnSets(sets, false)}
                disabled={batchOcrRunning || exporting || setsWithImage === 0}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-white bg-[#5A0B10] hover:bg-[#43070B] disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {batchOcrRunning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Đang quét...
                  </>
                ) : (
                  <>
                    <ScanText className="w-3.5 h-3.5" />
                    Quét &amp; xóa mã tất cả
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-[#78655E]">
              Tự động áp dụng khi tải ảnh, kéo thả hoặc đổi ảnh từng Set · Hoặc bấm <strong>Xóa mã</strong> trên từng dòng bên dưới để chọn/khoanh xóa tay.
            </p>

            {batchOcrRunning && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#5A0B10] tabular-nums">
                  <span className="truncate pr-2">{batchOcrProgress.label}</span>
                  <span>{batchOcrProgress.percent}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#E5D7C6] overflow-hidden">
                  <div
                    className="h-full bg-[#5A0B10] transition-all duration-200"
                    style={{ width: `${batchOcrProgress.percent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#3D2E29] cursor-pointer select-none min-h-[32px]">
                <input
                  type="checkbox"
                  checked={batchRemoveBg}
                  onChange={(e) => handleApplyBatchBgToAll(e.target.checked, batchTolerance)}
                  className="w-4 h-4 rounded accent-[#5A0B10]"
                />
                <span>Làm trắng nền xám/ngà</span>
              </label>

              {batchRemoveBg && (
                <div className="flex items-center gap-2 text-xs text-[#6B5750]">
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <input
                    type="range"
                    min={5}
                    max={80}
                    value={batchTolerance}
                    onChange={(e) => handleApplyBatchBgToAll(true, Number(e.target.value))}
                    className="w-24 studio-slider"
                  />
                  <span className="font-semibold text-[#5A0B10] tabular-nums w-6 text-right">
                    {batchTolerance}
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {unmatchedImages.length > 0 && (
        <section className="bg-white border border-[#E6C47A] rounded-2xl p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-[#4E3508]">
                Ảnh chưa gắn ({unmatchedImages.length})
              </h3>
              <p className="text-xs text-[#78655E]">
                Kéo ảnh thả vào dòng Set tương ứng bên dưới, hoặc chọn nhanh mã Set ngay trên ảnh
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                unmatchedImages.forEach((u) => {
                  clearProcessedCacheForUrl(u.url);
                  URL.revokeObjectURL(u.url);
                });
                onUnmatchedChange([]);
              }}
              className="text-xs font-medium text-[#78655E] hover:text-[#5A0B10] whitespace-nowrap"
            >
              Xóa hết khay
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {unmatchedImages.map((img) => (
              <div
                key={img.id}
                draggable
                onDragStart={(e) => {
                  setDraggedUnmatchedId(img.id);
                  e.dataTransfer.setData('text/unmatched-id', img.id);
                }}
                onDragEnd={() => setDraggedUnmatchedId(null)}
                className="group relative bg-[#FAF7F4] border border-[#E5DDD5] rounded-xl p-2 flex flex-col gap-2 cursor-grab active:cursor-grabbing"
              >
                <button
                  type="button"
                  onClick={() => removeUnmatchedImage(img.id)}
                  className="absolute top-1.5 right-1.5 p-1 rounded-full bg-white/95 text-[#6B5750] hover:text-[#5A0B10] shadow-xs"
                  aria-label={`Bỏ ảnh ${img.name}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <div className="aspect-square bg-white rounded-lg overflow-hidden border border-[#EFE8E1] flex items-center justify-center p-1">
                  <img
                    src={img.url}
                    alt={img.name}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                </div>
                <p className="text-[11px] font-medium text-[#241614] truncate" title={img.name}>
                  {img.name}
                </p>
                {sets.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        assignUnmatchedToSet(img.id, e.target.value);
                      }
                    }}
                    className="w-full h-8 px-2 text-[11px] font-medium bg-white border border-[#DDD3C9] rounded-lg text-[#473732] focus:outline-none focus:border-[#5A0B10]"
                    aria-label={`Gắn ảnh ${img.name} vào Set`}
                  >
                    <option value="" disabled>
                      Gắn vào Set...
                    </option>
                    {sets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} {s.imageUrl ? '(đổi ảnh)' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <input
        ref={rowFileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleReplaceRowImage(file);
          e.target.value = '';
        }}
      />

      <section className="bg-white border border-[#E5DDD5] rounded-2xl shadow-sm overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4 border-b border-[#EFE8E1]">
          <div>
            <h2 className="text-base font-semibold text-[#241614]">
              3. Danh sách Set chuẩn bị xuất
            </h2>
            <p className="text-xs text-[#78655E] tabular-nums mt-0.5">
              {sets.length === 0
                ? 'Chưa có Set nào trong danh sách'
                : `${sets.length} Set · ${setsWithImage} đã có ảnh · ${setsMissingImage} thiếu ảnh`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {setsMissingImage > 0 && sets.length > 0 && (
              <label className="inline-flex items-center gap-2 text-xs text-[#5C4943] cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={onlyWithImage}
                  onChange={(e) => setOnlyWithImage(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#5A0B10]"
                />
                Chỉ xuất Set đã có ảnh
              </label>
            )}

            <button
              type="button"
              onClick={handleExportZip}
              disabled={exporting || batchOcrRunning || sets.length === 0}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 text-sm font-semibold text-white bg-[#5A0B10] hover:bg-[#43070B] disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              {exporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Đang nén ZIP...
                </>
              ) : (
                <>
                  <Archive className="w-4 h-4" />
                  Xuất ZIP ({onlyWithImage ? setsWithImage : sets.length} ảnh)
                </>
              )}
            </button>
          </div>
        </div>

        {exporting && (
          <div className="px-5 py-3.5 bg-[#FAF4EC] border-b border-[#EFE2D2]">
            <div className="flex items-center justify-between text-xs font-semibold text-[#5A0B10] mb-2 tabular-nums">
              <span>{exportProgress.label}</span>
              <span>
                {exportProgress.total > 0
                  ? Math.round((exportProgress.current / exportProgress.total) * 100)
                  : 0}
                %
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[#E8DDD0] overflow-hidden">
              <div
                className="h-full bg-[#5A0B10] transition-all duration-200"
                style={{
                  width: `${
                    exportProgress.total > 0
                      ? (exportProgress.current / exportProgress.total) * 100
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {sets.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#473732] mb-1">Danh sách Set đang trống</p>
            <p className="text-xs text-[#78655E] mb-4">
              Dán danh sách các Set ở bước 1 rồi bấm &ldquo;Tách danh sách Set&rdquo; để bắt đầu.
            </p>
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#5A0B10] bg-[#5A0B10]/8 hover:bg-[#5A0B10]/14 rounded-lg transition-colors min-h-[38px]"
            >
              Thử nhanh với 3 Set mẫu
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#EFE8E1]">
            {sets.map((s) => {
              const count = parseItemsLines(s.itemsText).length;
              const isDragTarget = dragOverSetId === s.id;
              const thumbUrl = s.cutoutUrl || s.imageUrl;

              return (
                <div
                  key={s.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverSetId(s.id);
                  }}
                  onDragLeave={() => setDragOverSetId(null)}
                  onDrop={(e) => handleRowDrop(e, s.id)}
                  className={`flex flex-col sm:flex-row sm:items-center gap-3.5 px-5 py-3.5 transition-colors ${
                    isDragTarget
                      ? 'bg-[#5A0B10]/6 ring-1 ring-inset ring-[#5A0B10]'
                      : 'hover:bg-[#FCF9F6]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 flex-1 min-w-0">
                    <div className="w-14 h-14 rounded-xl bg-white border border-[#E5DDD5] overflow-hidden shrink-0 flex items-center justify-center p-1">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={s.title}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Upload className="w-5 h-5 text-[#B5A49A]" aria-hidden="true" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-[15px] text-[#241614] truncate">
                          {s.title || 'Set Quà Tết'}
                        </span>
                        <span className="text-xs text-[#78655E] tabular-nums">· {count} món</span>
                        {s.code && (
                          <span className="text-xs font-mono text-[#78655E]">· Mã {s.code}</span>
                        )}
                      </div>

                      <div className="mt-1 flex items-center gap-1.5 text-xs flex-wrap">
                        {s.imageUrl ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[#1F6A42]">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            {s.cutoutUrl ? 'Đã có ảnh · Đã xóa mã chữ' : 'Đã có ảnh'}
                            {s.imageName && (
                              <span className="text-[#78655E] font-normal truncate max-w-[160px] hidden sm:inline">
                                ({s.imageName})
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-medium text-[#9B5A0A]">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            Thiếu ảnh — kéo ảnh thả vào dòng này
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap sm:flex-nowrap">
                    <button
                      type="button"
                      onClick={() => setPreviewItem(s)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#241614] bg-[#F4EFEA] hover:bg-[#EAE2DA] rounded-lg transition-colors min-h-[40px] whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Xem trước
                    </button>

                    {s.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setErasingItem(s)}
                        disabled={batchOcrRunning}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#5A0B10] bg-[#E6C47A]/35 hover:bg-[#E6C47A]/55 disabled:opacity-50 rounded-lg transition-colors min-h-[40px] whitespace-nowrap"
                        title="Quét OCR hoặc khoanh xóa mã quà trên ảnh"
                      >
                        <SquareDashedMousePointer className="w-3.5 h-3.5" />
                        Xóa mã
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setEditingItem(s)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#5A0B10] bg-[#5A0B10]/8 hover:bg-[#5A0B10]/14 rounded-lg transition-colors min-h-[40px] whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Chỉnh sửa
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setReplacingSetId(s.id);
                        rowFileInputRef.current?.click();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#473732] bg-white border border-[#DDD3C9] hover:bg-[#FAF7F4] rounded-lg transition-colors min-h-[40px] whitespace-nowrap"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      {s.imageUrl ? 'Đổi ảnh' : 'Gắn ảnh'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteSet(s.id)}
                      className="p-2 text-[#78655E] hover:text-[#5A0B10] hover:bg-[#5A0B10]/8 rounded-lg transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
                      aria-label={`Xóa ${s.title}`}
                      title="Xóa Set"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {previewItem && (
        <PreviewModal
          item={previewItem}
          brand={brand}
          onClose={() => setPreviewItem(null)}
          onNotify={onNotify}
        />
      )}

      {editingItem && (
        <BatchEditModal
          initialItem={editingItem}
          brand={brand}
          onClose={() => setEditingItem(null)}
          onNotify={onNotify}
          onSave={(updated, urlsToRevoke) => {
            urlsToRevoke.forEach((url) => {
              clearProcessedCacheForUrl(url);
              URL.revokeObjectURL(url);
            });
            onSetsChange(sets.map((s) => (s.id === updated.id ? updated : s)));
            setEditingItem(null);
            onNotify('success', `Đã lưu chỉnh sửa cho "${updated.title}".`);
          }}
        />
      )}

      {erasingItem && erasingItem.imageUrl && (
        <EraserModal
          activeUrl={erasingItem.cutoutUrl || erasingItem.imageUrl}
          originalUrl={erasingItem.imageUrl}
          itemCode={erasingItem.code}
          onClose={() => setErasingItem(null)}
          onNotify={onNotify}
          onApply={(newCleanedUrl) => {
            if (erasingItem.cutoutUrl) {
              clearProcessedCacheForUrl(erasingItem.cutoutUrl);
              URL.revokeObjectURL(erasingItem.cutoutUrl);
            }
            onSetsChange(
              sets.map((s) =>
                s.id === erasingItem.id
                  ? {
                      ...s,
                      cutoutUrl: newCleanedUrl,
                      transform: { ...s.transform, crop: null },
                    }
                  : s
              )
            );
            setErasingItem(null);
            onNotify('success', `Đã lưu ảnh sau khi xóa mã cho "${erasingItem.title}".`);
          }}
        />
      )}
    </div>
  );
}
