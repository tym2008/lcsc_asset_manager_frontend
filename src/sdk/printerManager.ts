import { DTPWeb, LPA_ItemAlignment } from './dtpweb/dtpweb.esm';
import type { LPA_DeviceInfo } from './dtpweb/LPAUtils';
import {
  buildLabelQrPayload,
  resolveFieldText,
  type LabelDataItem,
  type LabelTemplate,
  type PrinterSettings,
} from './labelTemplates';
import { renderLabelBitmapData } from './labelRenderer';
import {
  detectPuquUsbPrinters,
  getPuquUsbResolution,
  printPuquUsbImage,
  puquBtAgentClient,
} from './puquLocalAgent';
import { isWebBluetoothSupported, mapGapTypeToPuquPaperType, mapPaperTypeToDtpGapType, puquBleClient } from './puquWebBluetooth';

export interface DtpWebPrinterOption {
  name: string;
  label?: string;
  ip?: string;
  type?: number;
}

export function getDtpInstance(): DTPWeb {
  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  return DTPWeb.getInstance({
    https: isHttps,
    fontName: '黑体',
    checkFontName: false,
  });
}

export async function detectDtpWebPrinters(): Promise<{
  available: boolean;
  printers: DtpWebPrinterOption[];
  error?: string;
}> {
  const api = getDtpInstance();
  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';

  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: { available: boolean; printers: DtpWebPrinterOption[]; error?: string }) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const timer = window.setTimeout(() => {
      finish({ available: false, printers: [], error: '检测德佟 DTPWeb 打印助手超时（请确认已安装并启动 DTPWeb 打印助手）' });
    }, 3500);

    try {
      api.checkPlugin({
        https: isHttps,
        recheck: true,
        callback: (resp) => {
          window.clearTimeout(timer);
          if (resp?.statusCode !== 0) {
            finish({
              available: false,
              printers: [],
              error: '未检测到德佟 DTPWeb 打印助手，请安装并启动打印助手后重试',
            });
            return;
          }

          try {
            const raw = api.getPrinters({ onlyLocal: false }) as LPA_DeviceInfo[] | undefined;
            const list: DtpWebPrinterOption[] = Array.isArray(raw)
              ? raw
                  .filter((d) => d && d.name)
                  .map((d) => ({
                    name: String(d.name),
                    label: String(d.deviceName || d.name) + (d.ip && !api.isLocalPrinter(d) ? `@${d.ip}` : ''),
                    ip: d.ip,
                    type: d.type,
                  }))
              : [];
            finish({ available: true, printers: list });
          } catch (e) {
            finish({ available: true, printers: [], error: (e as Error).message });
          }
        },
      });
    } catch (e) {
      window.clearTimeout(timer);
      finish({ available: false, printers: [], error: (e as Error).message });
    }
  });
}

export function openDtpPrinterAsync(api: DTPWeb, opt: DtpWebPrinterOption | string): Promise<boolean> {
  return new Promise((resolve) => {
    const target = typeof opt === 'string' ? { name: opt } : opt;
    let done = false;
    const ok = api.openPrinter({
      ...target,
      callback: (success: boolean) => {
        if (done) return;
        done = true;
        resolve(Boolean(success));
      },
    });
    if (!ok) {
      done = true;
      resolve(false);
    }
    window.setTimeout(() => {
      if (!done) {
        done = true;
        resolve(true);
      }
    }, 1500);
  });
}

export function commitDtpJobAsync(api: DTPWeb): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => resolve(), 8000);
    try {
      api.commitJob({}, (res) => {
        window.clearTimeout(timer);
        if (res && typeof (res as { statusCode?: number }).statusCode === 'number' && (res as { statusCode?: number }).statusCode !== 0) {
          reject(new Error('德佟打印任务提交失败'));
        } else {
          resolve();
        }
      });
    } catch (e) {
      window.clearTimeout(timer);
      reject(e);
    }
  });
}

function mapAlign(align: 'left' | 'center' | 'right'): number {
  if (align === 'center') return LPA_ItemAlignment.Center;
  if (align === 'right') return LPA_ItemAlignment.End;
  return LPA_ItemAlignment.Start;
}

export async function printLabels(
  items: LabelDataItem[],
  template: LabelTemplate,
  settings: PrinterSettings,
  onProgress?: (printed: number, total: number) => void,
): Promise<void> {
  if (items.length === 0) {
    throw new Error('没有可打印的标签项');
  }

  // Expand copies
  const expanded: LabelDataItem[] = [];
  items.forEach((it) => {
    const c = Math.max(1, Math.min(50, Number(it.copies || 1)));
    for (let i = 0; i < c; i++) expanded.push(it);
  });

  if (settings.brand === 'dtpweb') {
    const detect = await detectDtpWebPrinters();
    if (!detect.available) {
      throw new Error(detect.error || '德佟 DTPWeb 打印助手不可用');
    }
    const targetPrinter =
      detect.printers.find((p) => p.name === settings.printerName) ||
      detect.printers[0];
    if (!targetPrinter) {
      throw new Error('未在德佟打印助手中找到已连接的打印机');
    }

    const api = getDtpInstance();
    const opened = await openDtpPrinterAsync(api, targetPrinter);
    if (!opened) {
      throw new Error(`打开德佟打印机「${targetPrinter.name}」失败`);
    }

    try {
      const darkness = Math.max(0, Math.min(14, Math.round(settings.darkness)));
      const speed = Math.max(0, Math.min(4, Math.round(settings.speed)));

      const offsetX = Number(settings.offsetX || 0);

      for (let i = 0; i < expanded.length; i++) {
        const item = expanded[i];
        const started = api.startJob({
          width: template.widthMm,
          height: template.heightMm,
          action: 0x1000,
          printer: { name: targetPrinter.name, ip: targetPrinter.ip, type: targetPrinter.type },
          printDarkness: darkness,
          printSpeed: speed,
          gapType: mapPaperTypeToDtpGapType(settings.gapType),
          offsetX,
        });
        if (!started) {
          throw new Error('创建德佟打印任务失败，请检查打印机连接');
        }

        if (template.showBorder) {
          api.drawRectangle({
            x: 0.4,
            y: 0.4,
            width: Math.max(2, template.widthMm - 0.8),
            height: Math.max(2, template.heightMm - 0.8),
            lineWidth: 0.25,
          });
        }
        if (template.showDivider && template.dividerY > 0 && template.dividerY < template.heightMm) {
          api.drawLine({
            x1: 0.8,
            y1: template.dividerY,
            x2: Math.max(1, template.widthMm - 0.8),
            y2: template.dividerY,
            lineWidth: 0.25,
          });
        }

        for (const el of template.elements) {
          if (!el.visible) continue;
          if (el.key === 'qr') {
            const payload = buildLabelQrPayload(item, settings.qtySource);
            const size = Math.min(el.width, el.height);
            api.draw2DQRCode({
              text: payload,
              x: el.x,
              y: el.y,
              width: size,
              height: size,
              eccLevel: 1,
              zoomMode: 2,
            });
            continue;
          }
          const txt = resolveFieldText(el, item, settings.qtySource);
          if (!txt) continue;
          api.drawText({
            text: txt,
            x: el.x,
            y: el.y,
            width: el.width,
            height: el.height,
            fontHeight: el.fontSizeMm,
            fontStyle: el.bold ? 1 : 0,
            horizontalAlignment: mapAlign(el.align),
            verticalAlignment: 0,
            autoReturn: 1,
          });
        }

        await commitDtpJobAsync(api);
        onProgress?.(i + 1, expanded.length);
      }
    } finally {
      try {
        api.closePrinter();
      } catch {
        // ignore close errors
      }
    }
    return;
  }

  if (settings.brand === 'puqu') {
    const pqMode = settings.puquMode || 'usb';
    // 映射 0..14 -> 普趣 1..11 浓度，0..4 -> 普趣 1..5 速度；纸张类型：1=连续纸, 2=间隙纸, 3=黑标纸, 4=黑隙纸
    const pqDarkness = Math.max(1, Math.min(11, Math.round((settings.darkness / 14) * 10) + 1));
    const pqSpeed = Math.max(1, Math.min(5, Math.round(settings.speed) + 1));
    const pqPaperType = mapGapTypeToPuquPaperType(settings.gapType);
    const offsetX = Number(settings.offsetX || 0);

    if (pqMode === 'usb') {
      const detect = await detectPuquUsbPrinters();
      if (!detect.available) {
        throw new Error(detect.error || '普趣 USB 本机代理服务不可用');
      }
      const targetName =
        detect.printers.find((p) => p.name === settings.puquPrinterName)?.name ||
        detect.printers[0]?.name ||
        settings.puquPrinterName ||
        '';
      if (!targetName) {
        throw new Error('未在普趣本机驱动中找到在线的 USB 打印机，请确认已插好 USB 线并开启打印机电源');
      }
      const resInfo = await getPuquUsbResolution(targetName);
      const effectiveDpi: 203 | 300 =
        settings.dpi >= 300 || (resInfo && resInfo.printQuality >= 250) ? 300 : 203;
      for (let i = 0; i < expanded.length; i++) {
        const bmp = await renderLabelBitmapData(expanded[i], template, effectiveDpi, settings.qtySource, offsetX);
        await printPuquUsbImage({
          printName: targetName,
          dataUrl: bmp.dataUrl,
          widthMm: template.widthMm,
          heightMm: template.heightMm,
          widthPx: bmp.width,
          heightPx: bmp.height,
          dpi: effectiveDpi,
          paperType: pqPaperType,
          darkness: pqDarkness,
          speed: pqSpeed,
        });
        onProgress?.(i + 1, expanded.length);
      }
      return;
    }

    if (pqMode === 'bt_agent') {
      if (!puquBtAgentClient.isConnected) {
        throw new Error('请先在普趣「蓝牙本机代理」中扫描并连接蓝牙打印机');
      }
      await puquBtAgentClient.setDeviceDetails(pqDarkness, pqSpeed, pqPaperType, 1).catch(() => {});
      const effectiveDpi: 203 | 300 = settings.dpi >= 300 || puquBtAgentClient.point === 300 ? 300 : 203;
      for (let i = 0; i < expanded.length; i++) {
        const bmp = await renderLabelBitmapData(expanded[i], template, effectiveDpi, settings.qtySource, offsetX);
        await puquBtAgentClient.printImage({
          dataUrl: bmp.dataUrl,
          widthMm: template.widthMm,
          heightMm: template.heightMm,
          dpi: effectiveDpi,
          darkness: pqDarkness,
          speed: pqSpeed,
          paperType: pqPaperType,
        });
        onProgress?.(i + 1, expanded.length);
      }
      return;
    }

    if (!isWebBluetoothSupported()) {
      throw new Error('当前浏览器不支持 Web Bluetooth，请切换到 Chrome/Edge 或改用「USB 本机代理」');
    }
    if (!puquBleClient.isGattAlive()) {
      await puquBleClient.ensureConnected();
    }

    await puquBleClient.setDeviceDetails(pqDarkness, pqSpeed, pqPaperType, { paperFeed: 1 });

    const effectiveDpi: 200 | 300 = settings.dpi >= 300 || puquBleClient.point === 300 ? 300 : 200;
    const renderDpi = effectiveDpi === 300 ? 300 : 203;

    for (let i = 0; i < expanded.length; i++) {
      const bmp = await renderLabelBitmapData(expanded[i], template, renderDpi, settings.qtySource, offsetX);
      await puquBleClient.printBitmap(bmp.rgba, bmp.width, bmp.height, effectiveDpi);
      onProgress?.(i + 1, expanded.length);
    }
    return;
  }

  // Browser print fallback (exact mm dimensions)
  const imgs: string[] = [];
  const offsetX = Number(settings.offsetX || 0);
  for (let i = 0; i < expanded.length; i++) {
    const bmp = await renderLabelBitmapData(expanded[i], template, settings.dpi, settings.qtySource, offsetX);
    imgs.push(bmp.dataUrl);
    onProgress?.(i + 1, expanded.length);
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  if (!doc) {
    document.body.removeChild(iframe);
    throw new Error('无法初始化浏览器打印视图');
  }

  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${template.widthMm}mm ${template.heightMm}mm; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #fff; }
    .page { width: ${template.widthMm}mm; height: ${template.heightMm}mm; page-break-after: always; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .page:last-child { page-break-after: auto; }
    img { width: ${template.widthMm}mm; height: ${template.heightMm}mm; display: block; image-rendering: pixelated; }
  </style></head><body>${imgs.map((src) => `<div class="page"><img src="${src}" /></div>`).join('')}</body></html>`);
  doc.close();

  await new Promise((r) => setTimeout(r, 250));
  iframe.contentWindow?.focus();
  iframe.contentWindow?.print();
  window.setTimeout(() => {
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
  }, 5000);
}
