import type { LabelDpi } from './labelTemplates';
import type { PuquConnectMode } from './puquLocalAgent';

export type ReceiptPrinterBrand =
  | 'dtpweb'
  | 'puqu'
  | 'escpos_serial'
  | 'escpos_usb'
  | 'browser';

export interface ReceiptPrinterSettings {
  brand: ReceiptPrinterBrand;
  printerName: string;
  puquMode?: PuquConnectMode;
  puquPrinterName?: string;
  dpi: LabelDpi; // 203 | 300 (普趣/德佟/ESC-POS光栅)
  darkness: number; // 0..14
  speed: number; // 0..4
  gapType: 0 | 1 | 2 | 3 | 4; // 1(或0)=连续纸, 2=间隙纸, 3=黑标纸, 4=黑隙纸
  offsetX: number; // -20..20 mm (仅实际打印补偿物理偏移，预览不变)
  feedBottomMm: number; // 0..50 mm 纸尾留白/走纸长度
  cutPaper: boolean; // ESC/POS 自动切纸
  serialBaudRate: 9600 | 19200 | 38400 | 57600 | 115200;
  activeTemplateId: string;
}

export interface ReceiptItemFieldsConfig {
  model: boolean;
  productName: boolean;
  partNo: boolean;
  packageName: boolean;
  brand: boolean;
  location: boolean;
  qty: boolean;
  stockAfter: boolean;
  remark: boolean;
}

export interface ReceiptTemplate {
  id: string;
  name: string;
  layoutVersion?: number;
  widthMm: number; // 默认 50mm，长度不限制（由内容自适应）
  marginXMm: number;
  paddingTopMm: number;
  title: string;
  subtitle: string;
  footerText: string;
  titleFontMm: number;
  bodyFontMm: number;
  metaFontMm: number;
  lineSpacing: number;
  showOrderMeta: boolean;
  showOperator: boolean;
  showRemark: boolean;
  showSummary: boolean;
  showQr: boolean;
  qrSizeMm: number;
  itemFields: ReceiptItemFieldsConfig;
}

export interface ReceiptItemEntry {
  partId?: number;
  logId?: number;
  model: string;
  productName?: string;
  partNo?: string;
  packageName?: string;
  brand?: string;
  location?: string;
  qty: number;
  stockAfter?: number;
  remark?: string;
  createTime?: string;
  changeTypeLabel?: string;
}

export interface ReceiptOrderData {
  orderNo: string;
  sourceLabel: string;
  createdTime: string;
  operator?: string;
  remark?: string;
  items: ReceiptItemEntry[];
}

export const DEFAULT_RECEIPT_PRINTER_SETTINGS: ReceiptPrinterSettings = {
  brand: 'dtpweb',
  printerName: '',
  puquMode: 'usb',
  puquPrinterName: '',
  dpi: 203,
  darkness: 7,
  speed: 2,
  gapType: 1,
  offsetX: 0,
  feedBottomMm: 6,
  cutPaper: true,
  serialBaudRate: 9600,
  activeTemplateId: 'rcpt_50_std',
};

const DEFAULT_ITEM_FIELDS: ReceiptItemFieldsConfig = {
  model: true,
  productName: true,
  partNo: true,
  packageName: true,
  brand: true,
  location: true,
  qty: true,
  stockAfter: true,
  remark: true,
};

export const CURRENT_RECEIPT_LAYOUT_VERSION = 2;

export function createBuiltinReceiptTemplates(): ReceiptTemplate[] {
  return [
    {
      id: 'rcpt_50_std',
      name: '50mm 标准出库小票（默认）',
      layoutVersion: CURRENT_RECEIPT_LAYOUT_VERSION,
      widthMm: 50,
      marginXMm: 1.5,
      paddingTopMm: 2,
      title: '物料出库小票',
      subtitle: 'LCSC 智能仓管清单',
      footerText: '请核对实物与数量后签收',
      titleFontMm: 3.4,
      bodyFontMm: 2.2,
      metaFontMm: 1.9,
      lineSpacing: 1.25,
      showOrderMeta: true,
      showOperator: true,
      showRemark: true,
      showSummary: true,
      showQr: true,
      qrSizeMm: 32,
      itemFields: { ...DEFAULT_ITEM_FIELDS },
    },
    {
      id: 'rcpt_50_compact',
      name: '50mm 紧凑出库小票',
      layoutVersion: CURRENT_RECEIPT_LAYOUT_VERSION,
      widthMm: 50,
      marginXMm: 1.0,
      paddingTopMm: 1.5,
      title: '出库清单',
      subtitle: '',
      footerText: '核对无误签收',
      titleFontMm: 3.0,
      bodyFontMm: 1.9,
      metaFontMm: 1.7,
      lineSpacing: 1.15,
      showOrderMeta: true,
      showOperator: true,
      showRemark: false,
      showSummary: true,
      showQr: true,
      qrSizeMm: 28,
      itemFields: {
        ...DEFAULT_ITEM_FIELDS,
        stockAfter: false,
      },
    },
    {
      id: 'rcpt_58_wide',
      name: '58mm 宽幅出库小票',
      layoutVersion: CURRENT_RECEIPT_LAYOUT_VERSION,
      widthMm: 58,
      marginXMm: 2.0,
      paddingTopMm: 2.5,
      title: '物料出库小票',
      subtitle: 'LCSC 智能仓管清单',
      footerText: '请核对实物与数量后签收',
      titleFontMm: 3.8,
      bodyFontMm: 2.4,
      metaFontMm: 2.0,
      lineSpacing: 1.28,
      showOrderMeta: true,
      showOperator: true,
      showRemark: true,
      showSummary: true,
      showQr: true,
      qrSizeMm: 36,
      itemFields: { ...DEFAULT_ITEM_FIELDS },
    },
  ];
}

export function mergeWithBuiltinReceiptTemplates(saved: ReceiptTemplate[] | null | undefined): ReceiptTemplate[] {
  const builtins = createBuiltinReceiptTemplates();
  const builtinIds = new Set(builtins.map((b) => b.id));
  if (!Array.isArray(saved) || saved.length === 0) {
    return builtins;
  }
  const byId = new Map<string, ReceiptTemplate>();
  builtins.forEach((b) => byId.set(b.id, b));
  saved.forEach((t) => {
    if (!t || !t.id) return;
    if (builtinIds.has(t.id) && Number(t.layoutVersion || 1) < CURRENT_RECEIPT_LAYOUT_VERSION) {
      return;
    }
    const base = byId.get(t.id) || builtins[0];
    byId.set(t.id, {
      ...base,
      ...t,
      itemFields: {
        ...base.itemFields,
        ...(t.itemFields || {}),
      },
    });
  });
  return Array.from(byId.values());
}

export function buildReceiptQrPayload(order: ReceiptOrderData): string {
  const totalQty = order.items.reduce((s, it) => s + Math.max(0, Number(it.qty || 0)), 0);
  return JSON.stringify({
    t: 'OUT',
    no: order.orderNo,
    ts: order.createdTime,
    n: order.items.length,
    q: totalQty,
    items: order.items.slice(0, 4).map((it) => `${it.partNo || it.model}:${it.qty}`),
  });
}

export function createDemoReceiptOrder(): ReceiptOrderData {
  return {
    orderNo: 'OUT-20261213-001',
    sourceLabel: 'BOM整单出库',
    createdTime: '2026-12-13 12:30:00',
    operator: 'admin',
    remark: '主控板 V2.1 试产领料',
    items: [
      {
        partId: 101,
        model: 'CC0603KRX7R9BB103',
        productName: 'CAP CER 10nF 50V X7R 0603',
        partNo: 'C1591',
        packageName: '0603',
        brand: 'YAGEO(国巨)',
        location: 'A1-03',
        qty: 120,
        stockAfter: 880,
        remark: '电源退耦',
      },
      {
        partId: 102,
        model: 'STM32F103C8T6',
        productName: 'MCU 32-Bit ARM Cortex-M3 72MHz 64KB Flash',
        partNo: 'C8734',
        packageName: 'LQFP-48',
        brand: 'ST(意法半导体)',
        location: 'B2-01',
        qty: 5,
        stockAfter: 45,
        remark: '主控芯片',
      },
      {
        partId: 103,
        model: '1N5819WS S4',
        productName: '肖特基二极管 40V 1A SOD-323',
        partNo: 'C2927280',
        packageName: 'SOD-323',
        brand: 'ST(先科)',
        location: 'C1-08',
        qty: 50,
        stockAfter: 150,
        remark: '电源防反接',
      },
    ],
  };
}
