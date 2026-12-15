import { escposClient } from './escposPrinter';
import {
  commitDtpJobAsync,
  detectDtpWebPrinters,
  getDtpInstance,
  openDtpPrinterAsync,
} from './printerManager';
import {
  detectPuquUsbPrinters,
  getPuquUsbResolution,
  printPuquUsbImage,
  puquBtAgentClient,
} from './puquLocalAgent';
import { isWebBluetoothSupported, mapGapTypeToPuquPaperType, mapPaperTypeToDtpGapType, puquBleClient } from './puquWebBluetooth';
import { renderReceiptBitmapData } from './receiptRenderer';
import type {
  ReceiptOrderData,
  ReceiptPrinterSettings,
  ReceiptTemplate,
} from './receiptTemplates';

/**
 * 使用选定小票打印机打印出库小票（支持德佟连续纸、普趣蓝牙连续纸、ESC/POS 串口/USB、浏览器打印）
 */
export async function printReceiptOrder(
  order: ReceiptOrderData,
  template: ReceiptTemplate,
  settings: ReceiptPrinterSettings,
): Promise<void> {
  if (!order.items || order.items.length === 0) {
    throw new Error('没有可打印的出库物料明细');
  }

  const feedBottomMm = Math.max(0, Number(settings.feedBottomMm ?? 6));
  const offsetX = Number(settings.offsetX || 0);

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
      const bmp = await renderReceiptBitmapData(order, template, settings.dpi, {
        offsetX: 0,
        feedBottomMm,
      });
      const darkness = Math.max(0, Math.min(14, Math.round(settings.darkness)));
      const speed = Math.max(0, Math.min(4, Math.round(settings.speed)));
      const started = api.startJob({
        width: bmp.widthMm,
        height: bmp.heightMm,
        action: 0x1000,
        printer: { name: targetPrinter.name, ip: targetPrinter.ip, type: targetPrinter.type },
        printDarkness: darkness,
        printSpeed: speed,
        gapType: mapPaperTypeToDtpGapType(settings.gapType ?? 1),
        offsetX,
      });
      if (!started) {
        throw new Error('创建德佟小票打印任务失败，请检查打印机连接');
      }
      api.drawImage({
        imageFile: bmp.dataUrl,
        x: 0,
        y: 0,
        width: bmp.widthMm,
        height: bmp.heightMm,
      });
      await commitDtpJobAsync(api);
    } finally {
      try {
        api.closePrinter();
      } catch {
        // ignore
      }
    }
    return;
  }

  if (settings.brand === 'puqu') {
    const pqMode = settings.puquMode || 'usb';
    const pqDarkness = Math.max(1, Math.min(11, Math.round((settings.darkness / 14) * 10) + 1));
    const pqSpeed = Math.max(1, Math.min(5, Math.round(settings.speed) + 1));
    const pqPaperType = mapGapTypeToPuquPaperType(settings.gapType ?? 1);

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
        throw new Error('未在普趣本机驱动中找到在线的 USB 打印机');
      }
      const resInfo = await getPuquUsbResolution(targetName);
      const effectiveDpi: 203 | 300 =
        settings.dpi >= 300 || (resInfo && resInfo.printQuality >= 250) ? 300 : 203;
      const bmp = await renderReceiptBitmapData(order, template, effectiveDpi, {
        offsetX,
        feedBottomMm,
      });
      await printPuquUsbImage({
        printName: targetName,
        dataUrl: bmp.dataUrl,
        widthMm: bmp.widthMm,
        heightMm: bmp.heightMm,
        widthPx: bmp.width,
        heightPx: bmp.height,
        dpi: effectiveDpi,
        paperType: pqPaperType,
        darkness: pqDarkness,
        speed: pqSpeed,
      });
      return;
    }

    if (pqMode === 'bt_agent') {
      if (!puquBtAgentClient.isConnected) {
        throw new Error('请先在普趣「蓝牙本机代理」中扫描并连接蓝牙打印机');
      }
      await puquBtAgentClient.setDeviceDetails(pqDarkness, pqSpeed, pqPaperType, 1).catch(() => {});
      const effectiveDpi: 203 | 300 = settings.dpi >= 300 || puquBtAgentClient.point === 300 ? 300 : 203;
      const bmp = await renderReceiptBitmapData(order, template, effectiveDpi, {
        offsetX,
        feedBottomMm,
      });
      await puquBtAgentClient.printImage({
        dataUrl: bmp.dataUrl,
        widthMm: bmp.widthMm,
        heightMm: bmp.heightMm,
        dpi: effectiveDpi,
        darkness: pqDarkness,
        speed: pqSpeed,
        paperType: pqPaperType,
      });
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
    const bmp = await renderReceiptBitmapData(order, template, renderDpi, {
      offsetX,
      feedBottomMm,
    });

    // 超长小票按 1200 px 条带无缝连续发送，中间分段关闭走纸以免断层，最后一段恢复自动走纸
    const maxSliceH = 1200;
    if (bmp.height <= maxSliceH) {
      await puquBleClient.printBitmap(bmp.rgba, bmp.width, bmp.height, effectiveDpi);
    } else {
      const rowBytes = bmp.width * 4;
      for (let y = 0; y < bmp.height; y += maxSliceH) {
        const sliceH = Math.min(maxSliceH, bmp.height - y);
        const isLastSlice = y + sliceH >= bmp.height;
        await puquBleClient.setDeviceDetails(pqDarkness, pqSpeed, pqPaperType, {
          paperFeed: isLastSlice ? 1 : 2,
          temporary: true,
        });
        const sliceRgba = bmp.rgba.slice(y * rowBytes, (y + sliceH) * rowBytes);
        await puquBleClient.printBitmap(sliceRgba, bmp.width, sliceH, effectiveDpi);
      }
    }
    return;
  }

  if (settings.brand === 'escpos_serial' || settings.brand === 'escpos_usb') {
    const bmp = await renderReceiptBitmapData(order, template, settings.dpi, {
      offsetX,
      feedBottomMm,
    });
    const transport = settings.brand === 'escpos_serial' ? 'serial' : 'usb';
    await escposClient.printBitmap(transport, bmp.rgba, bmp.width, bmp.height, {
      baudRate: settings.serialBaudRate,
      feedLines: Math.max(1, Math.round(feedBottomMm / 4)),
      cutPaper: settings.cutPaper,
    });
    return;
  }

  // Browser print fallback (exact width & dynamic length)
  const bmp = await renderReceiptBitmapData(order, template, settings.dpi, {
    offsetX,
    feedBottomMm,
  });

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
    throw new Error('无法初始化浏览器小票打印视图');
  }

  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${bmp.widthMm}mm ${bmp.heightMm}mm; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #fff; }
    .receipt-page { width: ${bmp.widthMm}mm; height: ${bmp.heightMm}mm; overflow: hidden; }
    img { width: ${bmp.widthMm}mm; height: ${bmp.heightMm}mm; display: block; image-rendering: pixelated; }
  </style></head><body><div class="receipt-page"><img src="${bmp.dataUrl}" /></div></body></html>`);
  doc.close();

  await new Promise<void>((resolve) => {
    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1200);
        resolve();
      }
    }, 180);
  });
}
