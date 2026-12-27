export interface BrandSettings {
  brandFooter: string;
  zaloFooter: string;
  topLeftLabel: string;
  topRightLabel: string;
  ctaLabel: string;
  defaultSubtitle: string;
}

export interface CropRect {
  /** Normalized coordinates between 0 and 1 */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageTransform {
  zoom: number; // 0.5 to 2.5
  offsetX: number; // -150 to 150
  offsetY: number; // -150 to 150
  removeBg: boolean;
  bgTolerance: number; // 5 to 80
  crop: CropRect | null;
}

export interface GiftSetItem {
  id: string;
  title: string;
  code: string; // extracted set code e.g. "G62"
  subtitle: string;
  showSubtitle: boolean;
  itemsText: string; // newline-separated item list
  fontScale: number; // 70 to 130 (%)
  transform: ImageTransform;
  // Text/code eraser settings (persisted)
  eraseTextQuery?: string; // e.g. "G62, Zalo"
  autoEraseCode?: boolean;
  // Runtime-only image fields (never persisted to localStorage)
  imageUrl: string | null;
  cutoutUrl?: string | null;
  imageName: string | null;
}

export interface UnmatchedImage {
  id: string;
  url: string;
  name: string;
  detectedCode: string | null;
}

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

export const DEFAULT_BRAND_SETTINGS: BrandSettings = {
  brandFooter: '',
  zaloFooter: '0867 656 913',
  topLeftLabel: 'GÓC TẾT NHÀ NGỌC',
  topRightLabel: '',
  ctaLabel: 'Inbox mã hộp đặt ngay',
  defaultSubtitle: 'Thành phần set quà gồm:',
};

export const DEFAULT_IMAGE_TRANSFORM: ImageTransform = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  removeBg: false,
  bgTolerance: 24,
  crop: null,
};

export const SAMPLE_SINGLE_ITEMS = [
  'Vang đỏ Chile nhập khẩu 750ml',
  'Hộp trà ô long thượng hạng 100g',
  'Bánh quy bơ Đan Mạch hộp thiếc',
  'Hạt điều rang muối Bình Phước 250g',
  'Mứt gừng Huế thủ công 200g',
  'Socola truffle Bỉ hộp quà cao cấp',
  'Hộp gỗ sơn mài khắc họa tiết Tết',
].join('\n');

export const SAMPLE_BATCH_TEXT = `🎁 Set G52 gồm:
• Vang đỏ Pháp 750ml
• Hạt mắc ca Úc tách vỏ 250g
• Trà sen Tây Hồ hộp thiếc
• Bánh quy bơ cao cấp
• Nho khô nguyên cành 200g
---
Set G59 gồm:
- Hộp yến sào chưng sẵn (6 hũ)
- Đông trùng hạ thảo sấy thăng hoa
- Hạt óc chó Mỹ 200g
- Táo đỏ Tân Cương thượng hạng
- Mật ong hoa nhãn rừng 250ml
- Túi quà lụa ép kim sang trọng

Set G62 gồm:
* Vang Ý nổ ngọt 750ml
* Trà hoa cúc vàng sấy lạnh
* Hạnh nhân rang bơ 250g
* Hạt dẻ cười Mỹ 200g
* Bánh hạnh nhân mật ong
* Kẹo trái cây nhập khẩu Đức
* Socola đen nguyên chất 72%
* Hộp da đỏ rượu vang cao cấp`;
