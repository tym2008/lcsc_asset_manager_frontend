import { apiGet, apiPost } from '../api/client';
import {
  DEFAULT_RECEIPT_PRINTER_SETTINGS,
  createBuiltinReceiptTemplates,
  mergeWithBuiltinReceiptTemplates,
  type ReceiptPrinterSettings,
  type ReceiptTemplate,
} from './receiptTemplates';

const LS_RECEIPT_TEMPLATES_KEY = 'lcsc_receipt_templates_v1';
const LS_RECEIPT_PRINTER_KEY = 'lcsc_receipt_printer_v1';

export interface StoredReceiptConfig {
  templates: ReceiptTemplate[];
  printer: ReceiptPrinterSettings;
}

function readLocalReceiptTemplates(): ReceiptTemplate[] {
  try {
    const raw = localStorage.getItem(LS_RECEIPT_TEMPLATES_KEY);
    if (!raw) return createBuiltinReceiptTemplates();
    return mergeWithBuiltinReceiptTemplates(JSON.parse(raw) as ReceiptTemplate[]);
  } catch {
    return createBuiltinReceiptTemplates();
  }
}

function readLocalReceiptPrinter(): ReceiptPrinterSettings {
  try {
    const raw = localStorage.getItem(LS_RECEIPT_PRINTER_KEY);
    if (!raw) return { ...DEFAULT_RECEIPT_PRINTER_SETTINGS };
    return { ...DEFAULT_RECEIPT_PRINTER_SETTINGS, ...(JSON.parse(raw) as Partial<ReceiptPrinterSettings>) };
  } catch {
    return { ...DEFAULT_RECEIPT_PRINTER_SETTINGS };
  }
}

export function writeLocalReceiptConfig(
  templates: ReceiptTemplate[],
  printer: ReceiptPrinterSettings,
): void {
  try {
    localStorage.setItem(LS_RECEIPT_TEMPLATES_KEY, JSON.stringify(templates));
    localStorage.setItem(LS_RECEIPT_PRINTER_KEY, JSON.stringify(printer));
  } catch {
    // ignore storage errors
  }
}

export async function loadReceiptConfig(): Promise<StoredReceiptConfig> {
  const localTpls = readLocalReceiptTemplates();
  const localPrt = readLocalReceiptPrinter();
  try {
    const res = await apiGet<{
      templates?: ReceiptTemplate[] | null;
      printer?: Partial<ReceiptPrinterSettings> | null;
    }>('system.receipt_config_get');
    const templates = res.templates ? mergeWithBuiltinReceiptTemplates(res.templates) : localTpls;
    const printer = res.printer ? { ...DEFAULT_RECEIPT_PRINTER_SETTINGS, ...res.printer } : localPrt;
    writeLocalReceiptConfig(templates, printer);
    return { templates, printer };
  } catch {
    return { templates: localTpls, printer: localPrt };
  }
}

export async function saveReceiptConfig(
  templates: ReceiptTemplate[],
  printer: ReceiptPrinterSettings,
): Promise<StoredReceiptConfig> {
  writeLocalReceiptConfig(templates, printer);
  try {
    await apiPost('system.receipt_config_save', {
      templates: JSON.stringify(templates),
      printer: JSON.stringify(printer),
    });
  } catch {
    // 离线或无写权限时保留本地配置
  }
  return { templates, printer };
}
