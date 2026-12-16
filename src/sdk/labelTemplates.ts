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
  | 'statusTag'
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
  layoutVersion?: number;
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
  gapType: 0 | 1 | 2 | 3 | 4; // 1(或0)=连续纸, 2=间隙纸, 3=黑标纸, 4=黑隙纸
  offsetX: number; // 水平左右偏移量 mm（负值左移，正值右移）
  bleIntervalMs?: number; // 普趣蓝牙批量打印每张发送间隔 ms (0..10000，默认 1700)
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
  statusTag?: string;
  mode: 'out' | 'in' | 'bom';
  copies?: number;
}

export const DEFAULT_PRINTER_SETTINGS: PrinterSettings = {
  brand: 'puqu',
  printerName: '',
  dpi: 300,
  darkness: 6,
  speed: 2,
  gapType: 3,
  offsetX: 0,
  bleIntervalMs: 1700,
  activeTemplateId: 'tpl_40x30',
  qtySource: 'op',
};

export const CURRENT_BUILTIN_LAYOUT_VERSION = 4;
export const BOM_UNMATCHED_TEMPLATE_ID = 'tpl_bom_unmatched_40x30';
export const BOM_TITLE_TEMPLATE_ID = 'tpl_bom_title_40x30';

export function createBuiltinTemplates(): LabelTemplate[] {
  return [
    {
      id: 'tpl_30x20',
      name: '紧凑标签 30×20mm',
      layoutVersion: CURRENT_BUILTIN_LAYOUT_VERSION,
      widthMm: 30,
      heightMm: 20,
      showBorder: false,
      showDivider: true,
      dividerY: 3.4,
      elements: [
        { key: 'model', label: '型号', visible: true, prefix: '', x: 0.9, y: 0.7, width: 20.6, height: 2.5, fontSizeMm: 2.0, bold: true, align: 'left' },
        { key: 'qty', label: '数量', visible: true, prefix: '数量:', x: 21.6, y: 0.7, width: 7.5, height: 2.5, fontSizeMm: 2.0, bold: true, align: 'right' },
        { key: 'productName', label: '物料名称', visible: true, prefix: '名:', x: 0.9, y: 3.7, width: 28.2, height: 4.1, fontSizeMm: 1.75, bold: false, align: 'left' },
        { key: 'category', label: '商品类别', visible: true, prefix: '类:', x: 0.9, y: 8.0, width: 28.2, height: 2.4, fontSizeMm: 1.7, bold: false, align: 'left' },
        { key: 'partNo', label: '商品编号', visible: true, prefix: '编:', x: 0.9, y: 10.6, width: 19.0, height: 2.4, fontSizeMm: 1.75, bold: true, align: 'left' },
        { key: 'package', label: '封装', visible: true, prefix: '封:', x: 0.9, y: 13.0, width: 19.0, height: 2.3, fontSizeMm: 1.7, bold: false, align: 'left' },
        { key: 'brand', label: '品牌', visible: true, prefix: '牌:', x: 0.9, y: 15.3, width: 19.0, height: 2.3, fontSizeMm: 1.7, bold: false, align: 'left' },
        { key: 'location', label: '库位', visible: true, prefix: '位:', x: 0.9, y: 17.6, width: 19.0, height: 2.1, fontSizeMm: 1.6, bold: false, align: 'left' },
        { key: 'qr', label: '二维码', visible: true, prefix: '', x: 20.3, y: 10.6, width: 8.8, height: 8.8, fontSizeMm: 0, bold: false, align: 'center' },
        { key: 'remark', label: '备注', visible: false, prefix: '注:', x: 0.9, y: 17.6, width: 19.0, height: 2.1, fontSizeMm: 1.6, bold: false, align: 'left' },
      ],
    },
    {
      id: 'tpl_40x30',
      name: '标准标签 40×30mm',
      layoutVersion: CURRENT_BUILTIN_LAYOUT_VERSION,
      widthMm: 40,
      heightMm: 30,
      showBorder: false,
      showDivider: true,
      dividerY: 5.1,
      elements: [
        { key: 'model', label: '型号', visible: true, prefix: '', x: 1.5, y: 1.5, width: 26.2, height: 3.3, fontSizeMm: 2.6, bold: true, align: 'left' },
        { key: 'qty', label: '数量', visible: true, prefix: '数量:', x: 28.0, y: 1.6, width: 10.5, height: 3.1, fontSizeMm: 2.4, bold: true, align: 'right' },
        { key: 'productName', label: '物料名称', visible: true, prefix: '名:', x: 1.5, y: 5.6, width: 37.0, height: 5.4, fontSizeMm: 2.2, bold: false, align: 'left' },
        { key: 'category', label: '商品类别', visible: true, prefix: '类:', x: 1.5, y: 11.2, width: 37.0, height: 4.5, fontSizeMm: 2.05, bold: false, align: 'left' },
        { key: 'partNo', label: '商品编号', visible: true, prefix: '编:', x: 1.5, y: 16.0, width: 24.4, height: 3.1, fontSizeMm: 2.2, bold: true, align: 'left' },
        { key: 'package', label: '封装', visible: true, prefix: '封:', x: 1.5, y: 19.2, width: 24.4, height: 3.0, fontSizeMm: 2.1, bold: false, align: 'left' },
        { key: 'brand', label: '品牌', visible: true, prefix: '牌:', x: 1.5, y: 22.3, width: 24.4, height: 3.0, fontSizeMm: 2.1, bold: false, align: 'left' },
        { key: 'location', label: '库位', visible: true, prefix: '位:', x: 1.5, y: 25.4, width: 24.4, height: 3.0, fontSizeMm: 2.0, bold: false, align: 'left' },
        { key: 'qr', label: '二维码', visible: true, prefix: '', x: 26.5, y: 16.2, width: 12.0, height: 12.0, fontSizeMm: 0, bold: false, align: 'center' },
        { key: 'remark', label: '备注', visible: false, prefix: '注:', x: 1.5, y: 25.4, width: 24.4, height: 3.0, fontSizeMm: 2.0, bold: false, align: 'left' },
      ],
    },
    {
      id: 'tpl_50x40',
      name: '大尺寸标签 50×40mm',
      layoutVersion: CURRENT_BUILTIN_LAYOUT_VERSION,
      widthMm: 50,
      heightMm: 40,
      showBorder: true,
      showDivider: true,
      dividerY: 6.0,
      elements: [
        { key: 'model', label: '型号', visible: true, prefix: '', x: 1.8, y: 1.5, width: 32.8, height: 4.0, fontSizeMm: 3.1, bold: true, align: 'left' },
        { key: 'qty', label: '数量', visible: true, prefix: '数量: ', x: 34.8, y: 1.6, width: 13.4, height: 3.8, fontSizeMm: 2.9, bold: true, align: 'right' },
        { key: 'productName', label: '物料名称', visible: true, prefix: '名称: ', x: 1.8, y: 6.8, width: 46.4, height: 6.5, fontSizeMm: 2.55, bold: false, align: 'left' },
        { key: 'category', label: '商品类别', visible: true, prefix: '类别: ', x: 1.8, y: 13.8, width: 46.4, height: 6.0, fontSizeMm: 2.45, bold: false, align: 'left' },
        { key: 'partNo', label: '商品编号', visible: true, prefix: '编号: ', x: 1.8, y: 20.6, width: 30.8, height: 3.8, fontSizeMm: 2.6, bold: true, align: 'left' },
        { key: 'package', label: '封装', visible: true, prefix: '封装: ', x: 1.8, y: 24.8, width: 30.8, height: 3.8, fontSizeMm: 2.5, bold: false, align: 'left' },
        { key: 'brand', label: '品牌', visible: true, prefix: '品牌: ', x: 1.8, y: 29.0, width: 30.8, height: 3.8, fontSizeMm: 2.5, bold: false, align: 'left' },
        { key: 'location', label: '库位', visible: true, prefix: '库位: ', x: 1.8, y: 33.2, width: 30.8, height: 3.6, fontSizeMm: 2.4, bold: false, align: 'left' },
        { key: 'qr', label: '二维码', visible: true, prefix: '', x: 33.4, y: 20.6, width: 14.8, height: 14.8, fontSizeMm: 0, bold: false, align: 'center' },
        { key: 'remark', label: '备注', visible: true, prefix: '', x: 33.4, y: 35.8, width: 14.8, height: 3.0, fontSizeMm: 2.0, bold: false, align: 'center' },
      ],
    },
    {
      id: BOM_UNMATCHED_TEMPLATE_ID,
      name: 'BOM直打未匹配 40×30mm（无码）',
      layoutVersion: CURRENT_BUILTIN_LAYOUT_VERSION,
      widthMm: 40,
      heightMm: 30,
      showBorder: false,
      showDivider: true,
      dividerY: 5.1,
      elements: [
        { key: 'model', label: '型号', visible: true, prefix: '', x: 1.5, y: 1.5, width: 19.6, height: 3.3, fontSizeMm: 2.4, bold: true, align: 'left' },
        { key: 'statusTag', label: '状态标记', visible: true, prefix: '未匹配', x: 21.5, y: 1.5, width: 8.2, height: 3.1, fontSizeMm: 2.0, bold: true, align: 'center' },
        { key: 'qty', label: '数量', visible: true, prefix: '数量:', x: 30.1, y: 1.6, width: 8.4, height: 3.1, fontSizeMm: 2.2, bold: true, align: 'right' },
        { key: 'productName', label: '物料名称', visible: true, prefix: '名:', x: 1.5, y: 5.6, width: 37.0, height: 5.4, fontSizeMm: 2.2, bold: false, align: 'left' },
        { key: 'category', label: '商品类别', visible: true, prefix: '类:', x: 1.5, y: 11.2, width: 37.0, height: 4.5, fontSizeMm: 2.05, bold: false, align: 'left' },
        { key: 'partNo', label: '商品编号', visible: true, prefix: '编:', x: 1.5, y: 16.0, width: 37.0, height: 3.1, fontSizeMm: 2.2, bold: true, align: 'left' },
        { key: 'package', label: '封装', visible: true, prefix: '封:', x: 1.5, y: 19.2, width: 37.0, height: 3.0, fontSizeMm: 2.1, bold: false, align: 'left' },
        { key: 'brand', label: '品牌', visible: true, prefix: '牌:', x: 1.5, y: 22.3, width: 37.0, height: 3.0, fontSizeMm: 2.1, bold: false, align: 'left' },
        { key: 'location', label: '库位', visible: true, prefix: '位:', x: 1.5, y: 25.4, width: 18.0, height: 3.0, fontSizeMm: 2.0, bold: false, align: 'left' },
        { key: 'remark', label: '备注/位号', visible: true, prefix: '注:', x: 20.0, y: 25.4, width: 18.5, height: 3.0, fontSizeMm: 2.0, bold: false, align: 'right' },
        { key: 'qr', label: '二维码', visible: false, prefix: '', x: 26.5, y: 16.2, width: 12.0, height: 12.0, fontSizeMm: 0, bold: false, align: 'center' },
      ],
    },
    {
      id: BOM_TITLE_TEMPLATE_ID,
      name: 'BOM大袋标题 40×30mm',
      layoutVersion: CURRENT_BUILTIN_LAYOUT_VERSION,
      widthMm: 40,
      heightMm: 30,
      showBorder: true,
      showDivider: true,
      dividerY: 11.0,
      elements: [
        { key: 'model', label: 'BOM标题', visible: true, prefix: '', x: 1.8, y: 1.6, width: 36.4, height: 8.8, fontSizeMm: 3.3, bold: true, align: 'center' },
        { key: 'productName', label: 'BOM描述', visible: true, prefix: '描述: ', x: 1.8, y: 11.8, width: 36.4, height: 12.4, fontSizeMm: 2.35, bold: false, align: 'left' },
        { key: 'qty', label: '套数', visible: true, prefix: '套数: ', x: 1.8, y: 24.8, width: 14.0, height: 3.4, fontSizeMm: 2.1, bold: true, align: 'left' },
        { key: 'remark', label: '明细汇总', visible: true, prefix: '', x: 16.0, y: 24.8, width: 22.2, height: 3.4, fontSizeMm: 1.9, bold: false, align: 'right' },
        { key: 'category', label: '商品类别', visible: false, prefix: '', x: 1.8, y: 11.8, width: 36.4, height: 3.0, fontSizeMm: 2.0, bold: false, align: 'left' },
        { key: 'partNo', label: '商品编号', visible: false, prefix: '', x: 1.8, y: 15.0, width: 36.4, height: 3.0, fontSizeMm: 2.0, bold: false, align: 'left' },
        { key: 'package', label: '封装', visible: false, prefix: '', x: 1.8, y: 18.0, width: 36.4, height: 3.0, fontSizeMm: 2.0, bold: false, align: 'left' },
        { key: 'brand', label: '品牌', visible: false, prefix: '', x: 1.8, y: 21.0, width: 36.4, height: 3.0, fontSizeMm: 2.0, bold: false, align: 'left' },
        { key: 'location', label: '库位', visible: false, prefix: '', x: 1.8, y: 24.0, width: 36.4, height: 3.0, fontSizeMm: 2.0, bold: false, align: 'left' },
        { key: 'statusTag', label: '状态标记', visible: false, prefix: '', x: 30.0, y: 1.6, width: 8.2, height: 3.0, fontSizeMm: 1.8, bold: true, align: 'center' },
        { key: 'qr', label: '二维码', visible: false, prefix: '', x: 26.5, y: 16.2, width: 12.0, height: 12.0, fontSizeMm: 0, bold: false, align: 'center' },
      ],
    },
  ];
}

export function cloneTemplates(list: LabelTemplate[]): LabelTemplate[] {
  return JSON.parse(JSON.stringify(list)) as LabelTemplate[];
}

export function mergeWithBuiltinTemplates(saved: LabelTemplate[] | null | undefined): LabelTemplate[] {
  const defaults = createBuiltinTemplates();
  const builtinIds = new Set(defaults.map((d) => d.id));
  if (!Array.isArray(saved) || saved.length === 0) return defaults;

  const byId = new Map<string, LabelTemplate>();
  defaults.forEach((t) => byId.set(t.id, t));
  saved.forEach((t) => {
    if (t && typeof t.id === 'string' && Array.isArray(t.elements) && t.widthMm > 0 && t.heightMm > 0) {
      // 若是旧版内置默认模板则平滑升级为宽幅名称/类别新版布局
      if (builtinIds.has(t.id) && Number(t.layoutVersion || 1) < CURRENT_BUILTIN_LAYOUT_VERSION) {
        return;
      }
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
    case 'statusTag': {
      const pfx = (el.prefix || '').trim();
      const tag = (item.statusTag || '').trim();
      if (pfx && tag) return pfx;
      return pfx || tag || '未匹配';
    }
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
