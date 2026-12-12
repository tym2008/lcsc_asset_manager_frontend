export type PrinterBrand = 'dtpweb' | 'puqu' | 'browser';
export type LabelDpi = 203 | 300;
export type QtySource = 'op' | 'stock' | 'both';

export type LabelFieldKey =
  | 'model'
  | 'productName'
  | 'partNo'
  | 'category'
  | 'package'
  | 'brand'
  | 'qty'
  | 'location'
  | 'remark'
  | 'qr';

export interface LabelElementLayout {
  key: LabelFieldKey;
  label: string;
  visible: boolean;
  prefix: string;
  x: number; // mm
  y: number; // mm
  width: number; // mm
  height: number; // mm
  fontSizeMm: number; // 字体高度 mm
  bold: boolean;
  align: 'left' | 'center' | 'right';
}

export interface LabelTemplate {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  showBorder: boolean;
  showDivider: boolean;
  dividerY: number; // mm
  elements: LabelElementLayout[];
}

export interface PrinterSettings {
  brand: PrinterBrand;
  printerName: string; // 德佟打印助手打印机名称
  dpi: LabelDpi;
  darkness: number; // 0..14（德佟 0..14；普趣自动映射 1..11）
  speed: number; // 0..4（德佟 0..4；普趣自动映射 1..5）
  gapType: 0 | 2 | 3; // 2=间隙纸, 0=连续纸, 3=黑标纸
  activeTemplateId: string;
  qtySource: QtySource;
}

export interface LabelDataItem {
  id: number;
  internalId?: number;
  partCode?: string;
  model: string;
  productName: string;
  partNo: string;
  category: string;
  packageName: string;
  brand: string;
  qty: number; // 本次出库 / BOM 需求数量
  stock: number; // 当前库存数量
  location?: string;
  remark?: string;
  mode: 'out' | 'in' | 'bom';
  copies?: number;
}

export const DEFAULT_PRINTER_SETTINGS: PrinterSettings = {
  brand: 'dtpweb',
  printerName: '',
  dpi: 203,
  darkness: 6,
  speed: 2,
  gapType: 2,
  activeTemplateId: 'tpl_40x30',
  qtySource: 'op',
};

export function createBuiltinTemplates(): LabelTemplate[] {
  return [
    {
      id: 'tpl_30x20',
      name: '紧凑标签 30×20mm',
      widthMm: 30,
      heightMm: 20,
      showBorder: false,
      showDivider: true,
      dividerY: 4.1,
      elements: [
        { key: 'model', label: '型号', visible: true, prefix: '', x: 1.0, y: 0.8, width: 19.5, height: 3.0, fontSizeMm: 2.3, bold: true, align: 'left' },
        { key: 'qty', label: '数量', visible: true, prefix: '数量:', x: 20.6, y: 0.9, width: 8.4, height: 2.8, fontSizeMm: 2.1, bold: true, align: 'right' },
        { key: 'productName', label: '物料名称', visible: true, prefix: '名:', x: 1.0, y: 4.5, width: 17.2, height: 2.6, fontSizeMm: 1.85, bold: false, align: 'left' },
        { key: 'partNo', label: '商品编号', visible: true, prefix: '编:', x: 1.0, y: 7.2, width: 17.2, height: 2.6, fontSizeMm: 1.85, bold: true, align: 'left' },
        { key: 'category', label: '商品类别', visible: true, prefix: '类:', x: 1.0, y: 9.9, width: 17.2, height: 2.5, fontSizeMm: 1.8, bold: false, align: 'left' },
        { key: 'package', label: '封装', visible: true, prefix: '封:', x: 1.0, y: 12.6, width: 17.2, height: 2.5, fontSizeMm: 1.8, bold: false, align: 'left' },
        { key: 'brand', label: '品牌', visible: true, prefix: '牌:', x: 1.0, y: 15.3, width: 17.2, height: 2.5, fontSizeMm: 1.8, bold: false, align: 'left' },
        { key: 'qr', label: '二维码', visible: true, prefix: '', x: 18.6, y: 4.7, width: 10.4, height: 10.4, fontSizeMm: 0, bold: false, align: 'center' },
        { key: 'location', label: '库位', visible: true, prefix: '', x: 18.4, y: 15.6, width: 10.6, height: 2.5, fontSizeMm: 1.75, bold: false, align: 'center' },
        { key: 'remark', label: '备注', visible: false, prefix: '注:', x: 1.0, y: 17.6, width: 28.0, height: 2.0, fontSizeMm: 1.6, bold: false, align: 'left' },
      ],
    },
    {
      id: 'tpl_40x30',
      name: '标准标签 40×30mm',
      widthMm: 40,
      heightMm: 30,
      showBorder: true,
      showDivider: true,
      dividerY: 5.4,
      elements: [
        { key: 'model', label: '型号', visible: true, prefix: '', x: 1.5, y: 1.2, width: 25.0, height: 3.6, fontSizeMm: 2.9, bold: true, align: 'left' },
        { key: 'qty', label: '数量', visible: true, prefix: '数量:', x: 26.8, y: 1.4, width: 11.7, height: 3.4, fontSizeMm: 2.6, bold: true, align: 'right' },
        { key: 'productName', label: '物料名称', visible: true, prefix: '名称: ', x: 1.5, y: 6.2, width: 22.0, height: 3.6, fontSizeMm: 2.3, bold: false, align: 'left' },
        { key: 'partNo', label: '商品编号', visible: true, prefix: '编号: ', x: 1.5, y: 10.0, width: 22.0, height: 3.4, fontSizeMm: 2.3, bold: true, align: 'left' },
        { key: 'category', label: '商品类别', visible: true, prefix: '类别: ', x: 1.5, y: 13.7, width: 22.0, height: 3.4, fontSizeMm: 2.2, bold: false, align: 'left' },
        { key: 'package', label: '封装', visible: true, prefix: '封装: ', x: 1.5, y: 17.4, width: 22.0, height: 3.4, fontSizeMm: 2.2, bold: false, align: 'left' },
        { key: 'brand', label: '品牌', visible: true, prefix: '品牌: ', x: 1.5, y: 21.1, width: 22.0, height: 3.4, fontSizeMm: 2.2, bold: false, align: 'left' },
        { key: 'location', label: '库位', visible: true, prefix: '库位: ', x: 1.5, y: 24.8, width: 22.0, height: 3.4, fontSizeMm: 2.2, bold: false, align: 'left' },
        { key: 'qr', label: '二维码', visible: true, prefix: '', x: 24.3, y: 6.8, width: 14.2, height: 14.2, fontSizeMm: 0, bold: false, align: 'center' },
        { key: 'remark', label: '备注', visible: true, prefix: '', x: 24.3, y: 22.2, width: 14.2, height: 5.8, fontSizeMm: 1.9, bold: false, align: 'center' },
      ],
    },
    {
      id: 'tpl_50x40',
      name: '大尺寸标签 50×40mm',
      widthMm: 50,
      heightMm: 40,
      showBorder: true,
      showDivider: true,
      dividerY: 6.8,
      elements: [
        { key: 'model', label: '型号', visible: true, prefix: '', x: 2.0, y: 1.5, width: 32.0, height: 4.4, fontSizeMm: 3.5, bold: true, align: 'left' },
        { key: 'qty', label: '数量', visible: true, prefix: '数量: ', x: 34.5, y: 1.7, width: 13.5, height: 4.0, fontSizeMm: 3.1, bold: true, align: 'right' },
        { key: 'productName', label: '物料名称', visible: true, prefix: '名称: ', x: 2.0, y: 7.8, width: 27.5, height: 4.8, fontSizeMm: 2.8, bold: false, align: 'left' },
        { key: 'partNo', label: '商品编号', visible: true, prefix: '编号: ', x: 2.0, y: 13.0, width: 27.5, height: 4.2, fontSizeMm: 2.8, bold: true, align: 'left' },
        { key: 'category', label: '商品类别', visible: true, prefix: '类别: ', x: 2.0, y: 17.8, width: 27.5, height: 4.2, fontSizeMm: 2.7, bold: false, align: 'left' },
        { key: 'package', label: '封装', visible: true, prefix: '封装: ', x: 2.0, y: 22.6, width: 27.5, height: 4.2, fontSizeMm: 2.7, bold: false, align: 'left' },
        { key: 'brand', label: '品牌', visible: true, prefix: '品牌: ', x: 2.0, y: 27.4, width: 27.5, height: 4.2, fontSizeMm: 2.7, bold: false, align: 'left' },
        { key: 'location', label: '库位', visible: true, prefix: '库位: ', x: 2.0, y: 32.2, width: 27.5, height: 4.2, fontSizeMm: 2.6, bold: false, align: 'left' },
        { key: 'qr', label: '二维码', visible: true, prefix: '', x: 30.5, y: 8.6, width: 17.5, height: 17.5, fontSizeMm: 0, bold: false, align: 'center' },
        { key: 'remark', label: '备注', visible: true, prefix: '备注: ', x: 30.5, y: 27.6, width: 17.5, height: 8.8, fontSizeMm: 2.2, bold: false, align: 'left' },
      ],
    },
  ];
}

export function cloneTemplates(list: LabelTemplate[]): LabelTemplate[] {
  return JSON.parse(JSON.stringify(list)) as LabelTemplate[];
}

export function mergeWithBuiltinTemplates(saved: LabelTemplate[] | null | undefined): LabelTemplate[] {
  const defaults = createBuiltinTemplates();
  if (!Array.isArray(saved) || saved.length === 0) return defaults;

  const byId = new Map<string, LabelTemplate>();
  defaults.forEach((t) => byId.set(t.id, t));
  saved.forEach((t) => {
    if (t && typeof t.id === 'string' && Array.isArray(t.elements) && t.widthMm > 0 && t.heightMm > 0) {
      byId.set(t.id, t);
    }
  });
  return Array.from(byId.values());
}

export function resolveFieldText(
  el: LabelElementLayout,
  item: LabelDataItem,
  qtySource: QtySource,
): string {
  const safeVal = (v: string | number | undefined) => (v === undefined || v === null || String(v).trim() === '' ? '-' : String(v).trim());
  switch (el.key) {
    case 'model':
      return `${el.prefix}${safeVal(item.model || item.productName || item.partNo)}`;
    case 'productName':
      return `${el.prefix}${safeVal(item.productName || item.model)}`;
    case 'partNo':
      return `${el.prefix}${safeVal(item.partNo || item.partCode)}`;
    case 'category':
      return `${el.prefix}${safeVal(item.category)}`;
    case 'package':
      return `${el.prefix}${safeVal(item.packageName)}`;
    case 'brand':
      return `${el.prefix}${safeVal(item.brand)}`;
    case 'qty': {
      const opQty = Math.max(0, Number(item.qty || 0));
      const stockQty = Number(item.stock ?? 0);
      if (qtySource === 'stock') return `${el.prefix}${stockQty}`;
      if (qtySource === 'both') return `${el.prefix}${opQty}/${stockQty}`;
      return `${el.prefix}${opQty}`;
    }
    case 'location':
      return `${el.prefix}${safeVal(item.location)}`;
    case 'remark':
      return `${el.prefix}${item.remark ? item.remark.trim() : item.partCode || ''}`;
    case 'qr':
      return buildLabelQrPayload(item, qtySource);
    default:
      return '';
  }
}

export function buildLabelQrPayload(item: LabelDataItem, qtySource: QtySource): string {
  const safeModel = (item.model || '').replace(/[,{}:]/g, ' ').trim();
  const safePartNo = (item.partNo || '').replace(/[,{}:]/g, ' ').trim();
  const q = qtySource === 'stock' ? Math.max(1, Number(item.stock || 1)) : Math.max(1, Number(item.qty || 1));
  const idVal = item.internalId && item.internalId > 0 ? item.internalId : item.id;
  const typeStr = item.mode === 'in' ? 'in' : 'out';
  return `{id:${idVal},pc:${safePartNo},model:${safeModel},qty:${q},type:${typeStr}}`;
}
