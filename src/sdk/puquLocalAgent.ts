// 普趣（PUQU）本机打印代理 SDK（官方 pc_printing_drivers / puquprintservice）
// USB 代理端口：http://127.0.0.1:6780, http://127.0.0.1:36780
// 蓝牙代理端口：http://127.0.0.1:6781, http://127.0.0.1:36781

import type { PuquPaperType } from './puquWebBluetooth';

export type PuquConnectMode = 'usb' | 'bt_agent' | 'ble';

export const PUQU_DRIVER_DOWNLOAD_URL = 'https://appsres.puqulabel.com/softs/pc_printing_drivers.zip';

const USB_AGENT_URLS = ['http://127.0.0.1:6780', 'http://127.0.0.1:36780'];
const BT_AGENT_URLS = ['http://127.0.0.1:6781', 'http://127.0.0.1:36781'];

export interface PuquUsbPrinterOption {
  name: string;
  label?: string;
  status?: string;
}

export interface PuquBtAgentDevice {
  id: string;
  name: string;
  type: string;
  connected?: boolean;
}

type UsbProtocol = 'health' | 'legacy';

let cachedUsbService: { url: string; protocol: UsbProtocol } | null = null;
let cachedBtServiceUrl: string | null = null;

function isSuccessStatus(payload: Record<string, unknown> | null | undefined): boolean {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.ok === true) return true;
  const code = String(payload.statusCode ?? payload.returnCode ?? payload.code ?? '').trim().toLowerCase();
  return code === '10001' || code === '200' || code === 'ok' || code === '0';
}

function extractPrinters(payload: unknown): PuquUsbPrinterOption[] {
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as Record<string, unknown>;
  const ri = obj.resultInfo && typeof obj.resultInfo === 'object' ? (obj.resultInfo as Record<string, unknown>) : null;
  const rawList = Array.isArray(ri?.printers) ? ri.printers : Array.isArray(obj.printers) ? obj.printers : [];
  return rawList
    .map((p): PuquUsbPrinterOption | null => {
      if (typeof p === 'string') return p ? { name: p, label: p } : null;
      if (p && typeof p === 'object') {
        const rec = p as Record<string, unknown>;
        const name = String(rec.name || rec.printerName || '').trim();
        if (!name) return null;
        return {
          name,
          label: String(rec.displayName || rec.friendlyName || name),
          status: rec.status ? String(rec.status) : undefined,
        };
      }
      return null;
    })
    .filter((x): x is PuquUsbPrinterOption => x !== null);
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { ok: res.ok, status: res.status, data };
  } finally {
    window.clearTimeout(timer);
  }
}

async function probeHealth(baseUrl: string, target: 'printer' | 'bluetooth', timeoutMs = 2500): Promise<boolean> {
  try {
    const res = await fetchJsonWithTimeout(`${baseUrl}/health`, { method: 'GET' }, timeoutMs);
    if (!res.ok || !res.data || res.data.ok !== true) return false;
    if (String(res.data.service || '').toLowerCase() !== 'puquprintservice') return false;
    const mod = String(res.data.module || '').toLowerCase();
    const svcs = res.data.services as Record<string, unknown> | undefined;
    if (target === 'printer') {
      return mod === 'usb' || mod === 'printer' || svcs?.printer === true;
    }
    return mod === 'bluetooth' || svcs?.bluetooth === true;
  } catch {
    return false;
  }
}

async function resolveUsbService(): Promise<{ url: string; protocol: UsbProtocol }> {
  if (cachedUsbService) return cachedUsbService;
  for (const url of USB_AGENT_URLS) {
    if (await probeHealth(url, 'printer', 2200)) {
      cachedUsbService = { url, protocol: 'health' };
      return cachedUsbService;
    }
    // 兼容旧版未带 /health 的普趣本地打印服务
    try {
      const legacyUrl = `${url}/pqapi/GetPrinters?onlyLocal=true&onlyOnline=true&onlySupported=true`;
      const res = await fetchJsonWithTimeout(
        legacyUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        },
        2200,
      );
      if (res.ok && isSuccessStatus(res.data)) {
        cachedUsbService = { url, protocol: 'legacy' };
        return cachedUsbService;
      }
    } catch {
      // ignore probe failure
    }
  }
  throw new Error(
    '未检测到普趣本机 USB 打印代理（127.0.0.1:6780/36780），请先安装并启动普趣官方电脑打印驱动服务',
  );
}

export function resetPuquUsbServiceCache(): void {
  cachedUsbService = null;
}

export async function detectPuquUsbPrinters(): Promise<{
  available: boolean;
  protocol?: UsbProtocol;
  printers: PuquUsbPrinterOption[];
  error?: string;
}> {
  cachedUsbService = null;
  try {
    const svc = await resolveUsbService();
    const u = new URL('/pqapi/GetPrinters', svc.url);
    u.searchParams.set('onlyLocal', 'true');
    u.searchParams.set('onlyOnline', 'true');
    u.searchParams.set('onlySupported', 'true');
    const res = await fetchJsonWithTimeout(
      u.toString(),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      },
      8000,
    );
    if (!res.ok || !isSuccessStatus(res.data)) {
      return {
        available: true,
        protocol: svc.protocol,
        printers: [],
        error: String(res.data?.msg || res.data?.message || '未发现已连接的普趣 USB 打印机'),
      };
    }
    const printers = extractPrinters(res.data);
    return { available: true, protocol: svc.protocol, printers };
  } catch (e) {
    return {
      available: false,
      printers: [],
      error: (e as Error).message,
    };
  }
}

export async function getPuquUsbResolution(printName: string): Promise<{
  xDPI: number;
  yDPI: number;
  printQuality: number;
} | null> {
  try {
    const svc = await resolveUsbService();
    const u = new URL('/pqapi/GetPrinterResolution', svc.url);
    u.searchParams.set('printName', printName);
    const res = await fetchJsonWithTimeout(
      u.toString(),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      },
      6000,
    );
    const ri = (res.data?.resultInfo as Record<string, unknown>) || null;
    if (!res.ok || !ri) return null;
    const xDPI = Number(ri.xDPI || ri.printQuality || 200);
    const yDPI = Number(ri.yDPI || ri.printQuality || xDPI);
    const printQuality = Number(ri.printQuality || xDPI);
    return { xDPI, yDPI, printQuality };
  } catch {
    return null;
  }
}

export async function printPuquUsbImage(params: {
  printName: string;
  dataUrl: string;
  widthMm: number;
  heightMm: number;
  widthPx: number;
  heightPx: number;
  dpi: 203 | 300;
  paperType: PuquPaperType;
  darkness: number; // 1..11
  speed: number; // 1..5
}): Promise<void> {
  const svc = await resolveUsbService();
  const u = new URL('/pqapi/PrintImage', svc.url);
  u.searchParams.set('printName', params.printName);

  if (svc.protocol !== 'legacy') {
    const logicalDpi = params.dpi >= 300 ? 300 : 200;
    const dotsPerMm = logicalDpi === 300 ? 12 : 8;
    const imageDpi = dotsPerMm * 25.4;
    const queryEntries: Record<string, string | number | boolean> = {
      widthMm: params.widthMm,
      heightMm: params.heightMm,
      templateWidthMm: params.widthMm,
      templateHeightMm: params.heightMm,
      paperWidthMm: params.widthMm,
      paperHeightMm: params.heightMm,
      imageWidthPx: params.widthPx,
      imageHeightPx: params.heightPx,
      bitmapWidth: params.widthPx,
      bitmapHeight: params.heightPx,
      resolution: logicalDpi,
      dpi: logicalDpi,
      printDPI: logicalDpi,
      imageDPI: Number(imageDpi.toFixed(2)),
      dotsPerMillimeter: dotsPerMm,
      pointsPerMillimeter: dotsPerMm,
      paperType: params.paperType,
      darkness: Math.max(1, Math.min(11, Math.round(params.darkness))),
      speed: Math.max(1, Math.min(5, Math.round(params.speed))),
      direction: 0,
      scale: 100,
      actualSize: true,
      fitToPage: false,
      autoScale: false,
      center: false,
      horizontalOffsetMm: 0,
      verticalOffsetMm: 0,
      compressedDataHeader: logicalDpi === 300 ? 6 : 5,
      compression: true,
    };
    Object.entries(queryEntries).forEach(([k, v]) => {
      u.searchParams.set(k, String(v));
    });
  }

  try {
    const res = await fetchJsonWithTimeout(
      u.toString(),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.dataUrl,
      },
      20000,
    );
    if (!res.ok || !isSuccessStatus(res.data)) {
      throw new Error(
        String(res.data?.msg || res.data?.message || res.data?.error || '普趣 USB 打印代理返回失败状态'),
      );
    }
  } catch (err) {
    cachedUsbService = null;
    throw err;
  }
}

// ── 普趣 Windows 本机蓝牙代理（端口 6781 / 36781）──

async function resolveBtAgentUrl(): Promise<string> {
  if (cachedBtServiceUrl) return cachedBtServiceUrl;
  for (const url of BT_AGENT_URLS) {
    if (await probeHealth(url, 'bluetooth', 2200)) {
      cachedBtServiceUrl = url;
      return url;
    }
  }
  throw new Error(
    '未检测到普趣本机蓝牙代理（127.0.0.1:6781/36781），请先启动官方驱动助手或切换为「Web蓝牙直连」',
  );
}

async function postBtAgent<T = Record<string, unknown>>(
  action: string,
  body: Record<string, unknown> = {},
  timeoutMs = 20000,
): Promise<T> {
  const baseUrl = await resolveBtAgentUrl();
  try {
    const res = await fetchJsonWithTimeout(
      `${baseUrl}/${action}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      timeoutMs,
    );
    if (!res.ok || res.data?.ok === false) {
      const errObj = res.data?.error as Record<string, unknown> | undefined;
      throw new Error(String(errObj?.message || res.data?.message || `蓝牙代理 ${action} 调用失败`));
    }
    return ((res.data?.result ?? res.data) || {}) as T;
  } catch (err) {
    cachedBtServiceUrl = null;
    throw err;
  }
}

class PuquBtAgentClient {
  private listeners = new Set<() => void>();
  public isConnected = false;
  public deviceId = '';
  public deviceName = '';
  public deviceType = 'classic';
  public point: 200 | 300 = 200;
  public devices: PuquBtAgentDevice[] = [];

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
  }

  public async checkAvailable(): Promise<boolean> {
    cachedBtServiceUrl = null;
    try {
      await resolveBtAgentUrl();
      return true;
    } catch {
      return false;
    }
  }

  public async scanDevices(): Promise<PuquBtAgentDevice[]> {
    const res = await postBtAgent<{ devices?: Array<Record<string, unknown>> }>(
      'scan',
      { type: 'classic', durationMs: 8000 },
      15000,
    );
    const list = Array.isArray(res.devices) ? res.devices : [];
    this.devices = list
      .map((d) => ({
        id: String(d.id || d.deviceId || d.address || ''),
        name: String(d.name || d.localName || d.id || '普趣蓝牙设备'),
        type: String(d.type || 'classic'),
        connected: Boolean(this.isConnected && this.deviceId === String(d.id || d.deviceId || '')),
      }))
      .filter((d) => d.id !== '');
    this.emit();
    return this.devices;
  }

  public async connect(device: PuquBtAgentDevice): Promise<void> {
    await postBtAgent('connect', { id: device.id, type: device.type || 'classic' }, 15000);
    this.isConnected = true;
    this.deviceId = device.id;
    this.deviceName = device.name;
    this.deviceType = device.type || 'classic';
    try {
      const details = await postBtAgent<Record<string, unknown>>('readDeviceDetails', {}, 5000);
      const pt = Number(details?.point || details?.printPoint || 200);
      this.point = pt >= 300 ? 300 : 200;
    } catch {
      // ignore optional details read
    }
    this.devices = this.devices.map((d) => ({ ...d, connected: d.id === device.id }));
    this.emit();
  }

  public async disconnect(): Promise<void> {
    await postBtAgent('disconnect', {}, 5000).catch(() => {});
    this.isConnected = false;
    this.devices = this.devices.map((d) => ({ ...d, connected: false }));
    this.emit();
  }

  public async setDeviceDetails(darkness: number, speed: number, paperType: PuquPaperType, paperFeed = 1): Promise<void> {
    await postBtAgent(
      'setDeviceDetails',
      {
        darkness: Math.max(1, Math.min(11, Math.round(darkness))),
        speed: Math.max(1, Math.min(5, Math.round(speed))),
        paperType,
        paperFeed,
      },
      6000,
    );
  }

  public async printImage(params: {
    dataUrl: string;
    widthMm: number;
    heightMm: number;
    dpi: 203 | 300;
    darkness: number;
    speed: number;
    paperType: PuquPaperType;
  }): Promise<void> {
    if (!this.isConnected || !this.deviceId) {
      throw new Error('请先扫描并连接普趣蓝牙代理中的打印机');
    }
    const logicalDpi = params.dpi >= 300 ? 300 : 200;
    await postBtAgent(
      'printImage',
      {
        dataUrl: params.dataUrl,
        deviceId: this.deviceId,
        type: this.deviceType,
        resolution: logicalDpi,
        xDPI: logicalDpi,
        yDPI: logicalDpi,
        printQuality: logicalDpi,
        templateWidthMm: params.widthMm,
        templateHeightMm: params.heightMm,
        options: {
          copies: 1,
          direction: 0,
          darkness: Math.max(1, Math.min(11, Math.round(params.darkness))),
          speed: Math.max(1, Math.min(5, Math.round(params.speed))),
          paperType: params.paperType,
          horizontalOffset: 0,
          verticalOffset: 0,
          invert: false,
        },
      },
      35000,
    );
  }
}

export const puquBtAgentClient = new PuquBtAgentClient();
