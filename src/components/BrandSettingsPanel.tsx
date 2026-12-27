import { ChevronDown, ChevronUp, RotateCcw, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { DEFAULT_BRAND_SETTINGS, type BrandSettings } from '../types';

interface BrandSettingsPanelProps {
  settings: BrandSettings;
  onChange: (next: BrandSettings) => void;
  onReset: () => void;
}

export function BrandSettingsPanel({ settings, onChange, onReset }: BrandSettingsPanelProps) {
  const [open, setOpen] = useState(false);

  const update = (key: keyof BrandSettings, value: string) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <section className="bg-white border border-[#E5DDD5] rounded-2xl shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-[#FCF9F6] transition-colors min-h-[48px]"
        aria-expanded={open}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Settings2 className="w-4.5 h-4.5 text-[#5A0B10] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <span className="font-semibold text-[15px] text-[#241614]">Thông tin chung</span>
            <span className="hidden sm:inline text-xs text-[#78655E] ml-2">
              {settings.topLeftLabel || 'GÓC TẾT NHÀ NGỌC'}
              {settings.zaloFooter ? ` · Zalo liên hệ: ${settings.zaloFooter}` : ''}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 text-xs font-medium text-[#6B5750]">
          <span className="whitespace-nowrap">{open ? 'Thu gọn' : 'Chỉnh sửa'}</span>
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </div>
      </button>

      {open && (
        <div className="px-5 pb-5 pt-2 border-t border-[#EFE8E1]">
          <p className="text-xs text-[#78655E] mb-4">
            Tự động lưu trên trình duyệt và áp dụng đồng bộ cho cả tab Tạo lẻ lẫn Hàng loạt (ZIP).
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block">
              <span className="block text-xs font-semibold text-[#473732] mb-1.5">
                Số Zalo liên hệ (canh giữa đáy)
              </span>
              <input
                type="text"
                value={settings.zaloFooter}
                onChange={(e) => update('zaloFooter', e.target.value)}
                placeholder="VD: 0867 656 913"
                className="w-full h-11 px-3.5 text-sm bg-[#FAF7F4] border border-[#DDD3C9] rounded-xl text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] focus:bg-white transition-colors tabular-nums"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-semibold text-[#473732] mb-1.5">
                Nhãn góc trên bên trái
              </span>
              <input
                type="text"
                value={settings.topLeftLabel}
                onChange={(e) => update('topLeftLabel', e.target.value)}
                placeholder={DEFAULT_BRAND_SETTINGS.topLeftLabel}
                className="w-full h-11 px-3.5 text-sm bg-[#FAF7F4] border border-[#DDD3C9] rounded-xl text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] focus:bg-white transition-colors"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-semibold text-[#473732] mb-1.5">
                Chữ phụ góc trên bên phải
              </span>
              <input
                type="text"
                value={settings.topRightLabel}
                onChange={(e) => update('topRightLabel', e.target.value)}
                placeholder="VD: SẴN HÀNG GIAO NGAY"
                className="w-full h-11 px-3.5 text-sm bg-[#FAF7F4] border border-[#DDD3C9] rounded-xl text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] focus:bg-white transition-colors"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-semibold text-[#473732] mb-1.5">
                Chữ trong nút vàng đồng CTA
              </span>
              <input
                type="text"
                value={settings.ctaLabel}
                onChange={(e) => update('ctaLabel', e.target.value)}
                placeholder={DEFAULT_BRAND_SETTINGS.ctaLabel}
                className="w-full h-11 px-3.5 text-sm bg-[#FAF7F4] border border-[#DDD3C9] rounded-xl text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] focus:bg-white transition-colors"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-semibold text-[#473732] mb-1.5">
                Phụ đề mặc định khi tạo Set mới
              </span>
              <input
                type="text"
                value={settings.defaultSubtitle}
                onChange={(e) => update('defaultSubtitle', e.target.value)}
                placeholder={DEFAULT_BRAND_SETTINGS.defaultSubtitle}
                className="w-full h-11 px-3.5 text-sm bg-[#FAF7F4] border border-[#DDD3C9] rounded-xl text-[#241614] placeholder:text-[#9E8C85] focus:outline-none focus:border-[#5A0B10] focus:bg-white transition-colors"
              />
            </label>
          </div>

          <div className="mt-4 flex items-center justify-end">
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#5C4943] hover:text-[#241614] bg-[#F4EFEA] hover:bg-[#EAE2DA] rounded-lg transition-colors min-h-[38px] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Khôi phục mặc định
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
