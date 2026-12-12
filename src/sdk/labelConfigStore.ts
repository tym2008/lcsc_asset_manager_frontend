import { apiGet, apiPost } from '../api/client';
import {
  DEFAULT_PRINTER_SETTINGS,
  createBuiltinTemplates,
  mergeWithBuiltinTemplates,
  type LabelTemplate,
  type PrinterSettings,
} from './labelTemplates';

const LS_TEMPLATES_KEY = 'lcsc_label_templates_v1';
const LS_PRINTER_KEY = 'lcsc_label_printer_v1';

export interface StoredLabelConfig {
  templates: LabelTemplate[];
  printer: PrinterSettings;
}

function readLocalTemplates(): LabelTemplate[] {
  try {
    const raw = localStorage.getItem(LS_TEMPLATES_KEY);
    if (!raw) return createBuiltinTemplates();
    return mergeWithBuiltinTemplates(JSON.parse(raw) as LabelTemplate[]);
  } catch {
    return createBuiltinTemplates();
  }
}

function readLocalPrinter(): PrinterSettings {
  try {
    const raw = localStorage.getItem(LS_PRINTER_KEY);
    if (!raw) return { ...DEFAULT_PRINTER_SETTINGS };
    return { ...DEFAULT_PRINTER_SETTINGS, ...(JSON.parse(raw) as Partial<PrinterSettings>) };
  } catch {
    return { ...DEFAULT_PRINTER_SETTINGS };
  }
}

export function writeLocalLabelConfig(templates: LabelTemplate[], printer: PrinterSettings): void {
  try {
    localStorage.setItem(LS_TEMPLATES_KEY, JSON.stringify(templates));
    localStorage.setItem(LS_PRINTER_KEY, JSON.stringify(printer));
  } catch {
    // ignore storage errors
  }
}

export async function loadLabelConfig(): Promise<StoredLabelConfig> {
  const localTpls = readLocalTemplates();
  const localPrt = readLocalPrinter();
  try {
    const res = await apiGet<{
      templates?: LabelTemplate[] | null;
      printer?: Partial<PrinterSettings> | null;
    }>('system.label_config_get');
    const templates = res.templates ? mergeWithBuiltinTemplates(res.templates) : localTpls;
    const printer = res.printer ? { ...DEFAULT_PRINTER_SETTINGS, ...res.printer } : localPrt;
    writeLocalLabelConfig(templates, printer);
    return { templates, printer };
  } catch {
    return { templates: localTpls, printer: localPrt };
  }
}

export async function saveLabelConfig(
  templates: LabelTemplate[],
  printer: PrinterSettings,
): Promise<StoredLabelConfig> {
  writeLocalLabelConfig(templates, printer);
  try {
    await apiPost('system.label_config_save', {
      templates: JSON.stringify(templates),
      printer: JSON.stringify(printer),
    });
  } catch {
    // 若无编辑权限或离线，已保存在本地缓存
  }
  return { templates, printer };
}
