export interface QrAliasProfile {
  label?: string;
  action?: 'in' | 'out';
  match?: string[];
  fields?: {
    order_no?: string[];
    platform_part_no?: string[];
    model?: string[];
    quantity?: string[];
    [key: string]: string[] | undefined;
  };
}

export interface QrAliasPlatform {
  platform_id?: number;
  platform_code: string;
  formats: QrAliasProfile[];
}

export type QrAliasMap = QrAliasPlatform[] | Record<string, QrAliasProfile>;

export interface DecodedScan {
  type: 'empty' | 'internal_qr' | 'platform_qr' | 'url' | 'barcode' | 'text';
  internalId: number;
  platformCode: string;
  partNo: string;
  model: string;
  qty: number;
  orderNo: string;
  scanType: 'in' | 'out' | null;
  fields: Record<string, string> | null;
  raw: string;
}

const URL_PATTERNS: Array<{ regex: RegExp; group: number }> = [
  { regex: /lcsc\.com\/product[\w-]*\/([A-Za-z0-9_-]+)\.html/i, group: 1 },
  { regex: /szlcsc\.com\/product[\w-]*\/([A-Za-z0-9_-]+)\.html/i, group: 1 },
  { regex: /huaqiu\.com\/product[\w-]*\/([A-Za-z0-9_-]+)/i, group: 1 },
  { regex: /yunhan\.com\/product[\w-]*\/([A-Za-z0-9_-]+)/i, group: 1 },
  { regex: /\/product[\w-]*\/([A-Za-z0-9][A-Za-z0-9_-]{2,})/i, group: 1 },
  { regex: /[?&](?:part|partNo|part_no|sku|code)=([A-Za-z0-9_-]+)/i, group: 1 },
];

function kvGet(fields: Record<string, string>, key: string): string {
  const target = key.toLowerCase();
  for (const [k, v] of Object.entries(fields)) {
    if (k.toLowerCase() === target) {
      return String(v ?? '').trim();
    }
  }
  return '';
}

function kvPick(fields: Record<string, string>, keys?: string[]): string {
  if (!keys) return '';
  for (const k of keys) {
    const v = kvGet(fields, k);
    if (v !== '') return v;
  }
  return '';
}

function parseKvFormat(text: string): Record<string, string> | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;

  // 支持标准 JSON 对象格式
  if (trimmed.includes('"')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed)) {
          out[k.trim()] = v === null || v === undefined ? '' : String(v).trim();
        }
        return Object.keys(out).length > 0 ? out : null;
      }
    } catch {
      // ignore non-JSON and fall back to KV parser
    }
  }

  const m = trimmed.match(/^\{([\s\S]+)\}$/);
  if (!m) return null;
  const fields: Record<string, string> = {};
  for (const pair of m[1].split(',')) {
    const idx = pair.indexOf(':');
    if (idx > 0) {
      const key = pair.slice(0, idx).trim();
      const val = pair.slice(idx + 1).trim();
      if (key !== '') {
        fields[key] = val;
      }
    }
  }
  return Object.keys(fields).length > 0 ? fields : null;
}

function iterAliasRules(aliases: QrAliasMap): Array<{ code: string; def: QrAliasProfile }> {
  if (Array.isArray(aliases)) {
    const list: Array<{ code: string; def: QrAliasProfile }> = [];
    for (const plat of aliases) {
      if (!plat || !Array.isArray(plat.formats)) continue;
      for (const fmt of plat.formats) {
        list.push({ code: plat.platform_code || '', def: fmt });
      }
    }
    return list;
  }
  return Object.entries(aliases || {}).map(([code, def]) => ({ code, def }));
}

export function decodeScanText(rawText: string, aliases: QrAliasMap = []): DecodedScan {
  const text = (rawText || '').trim();
  if (!text) {
    return {
      type: 'empty',
      internalId: 0,
      platformCode: '',
      partNo: '',
      model: '',
      qty: 1,
      orderNo: '',
      scanType: null,
      fields: null,
      raw: rawText,
    };
  }

  const fields = parseKvFormat(text);
  if (fields) {
    // 1. 内部标签二维码
    if (fields.id && (fields.type === 'in' || fields.type === 'out')) {
      const internalId = parseInt(fields.id, 10);
      if (!Number.isNaN(internalId) && internalId > 0) {
        return {
          type: 'internal_qr',
          internalId,
          platformCode: fields.pid || '',
          partNo: '',
          model: fields.model || '',
          qty: parseInt(fields.qty, 10) || 1,
          orderNo: '',
          scanType: fields.type,
          fields,
          raw: text,
        };
      }
    }

    // 2. 平台配置词典 KV 码（兼容后端数组结构与平面字典结构）
    for (const { code, def } of iterAliasRules(aliases)) {
      const need = def.match || [];
      if (need.length > 0 && need.every((k) => kvGet(fields, k) !== '')) {
        const pick = def.fields || {};
        return {
          type: 'platform_qr',
          internalId: 0,
          platformCode: code,
          orderNo: kvPick(fields, pick.order_no),
          partNo: kvPick(fields, pick.platform_part_no),
          model: kvPick(fields, pick.model),
          qty: parseInt(kvPick(fields, pick.quantity), 10) || 1,
          scanType: def.action === 'in' || def.action === 'out' ? def.action : null,
          fields,
          raw: text,
        };
      }
    }

    // 3. 通用 KV 码兜底（如 LCSC/立创 {on:...,pc:...,pm:...,qty:...} 或常见键名）
    const fallbackPartNo = kvPick(fields, ['pc', 'pn', 'part_no', 'platform_part_no', 'code', 'sku']);
    const fallbackModel = kvPick(fields, ['pm', 'model', 'mpn', 'spec']);
    const fallbackOrderNo = kvPick(fields, ['on', 'order_no', 'order']);
    const fallbackQty = parseInt(kvPick(fields, ['qty', 'quantity', 'count', 'num']), 10) || 1;
    if (fallbackPartNo || fallbackModel || fallbackOrderNo) {
      return {
        type: 'platform_qr',
        internalId: 0,
        platformCode: fallbackPartNo && /^C\d+$/i.test(fallbackPartNo) ? 'lcsc' : '',
        orderNo: fallbackOrderNo,
        partNo: fallbackPartNo,
        model: fallbackModel,
        qty: fallbackQty,
        scanType: fallbackOrderNo ? 'in' : null,
        fields,
        raw: text,
      };
    }
  }

  // 4. P00001 内部码前缀
  const pCode = text.match(/^P0*(\d+)$/i);
  if (pCode) {
    return {
      type: 'internal_qr',
      internalId: parseInt(pCode[1], 10),
      platformCode: '',
      partNo: '',
      model: '',
      qty: 1,
      orderNo: '',
      scanType: null,
      fields: null,
      raw: text,
    };
  }

  // 5. URL 模式提取料号
  if (/^https?:\/\//i.test(text)) {
    for (const pat of URL_PATTERNS) {
      const m = text.match(pat.regex);
      if (m && m[pat.group]) {
        return {
          type: 'url',
          internalId: 0,
          platformCode: '',
          partNo: m[pat.group],
          model: '',
          qty: 1,
          orderNo: '',
          scanType: null,
          fields: null,
          raw: text,
        };
      }
    }
  }

  // 6. 条码/料号/型号直传
  return {
    type: /^[A-Za-z0-9._-]+$/.test(text) ? 'barcode' : 'text',
    internalId: 0,
    platformCode: '',
    partNo: text,
    model: text,
    qty: 1,
    orderNo: '',
    scanType: null,
    fields: null,
    raw: text,
  };
}

export function formatPartCode(internalId?: number | string | null): string {
  const n = Number(internalId || 0);
  return n > 0 ? `P${String(n).padStart(5, '0')}` : '';
}
