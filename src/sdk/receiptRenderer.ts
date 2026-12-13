import QRCode from 'qrcode';
import { getDotsPerMm } from './labelRenderer';
import type { LabelDpi } from './labelTemplates';
import {
  buildReceiptQrPayload,
  type ReceiptItemEntry,
  type ReceiptOrderData,
  type ReceiptTemplate,
} from './receiptTemplates';

export interface ReceiptRenderOptions {
  offsetX?: number;
  feedBottomMm?: number;
}

export interface ReceiptRenderDimensions {
  widthMm: number;
  heightMm: number;
  widthPx: number;
  heightPx: number;
  pxPerMm: number;
}

function wrapTextUnbounded(ctx: CanvasRenderingContext2D, text: string, maxWidthPx: number): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [];
  if (maxWidthPx <= 8 || ctx.measureText(clean).width <= maxWidthPx) {
    return [clean];
  }
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '\n') {
      if (current) lines.push(current);
      current = '';
      continue;
    }
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidthPx && current.length > 0) {
      lines.push(current);
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function buildFont(px: number, bold: boolean): string {
  return `${bold ? '700' : '500'} ${Math.max(8, Math.round(px))}px "Noto Sans CJK SC","Microsoft YaHei","PingFang SC",Arial,sans-serif`;
}

type DrawOp =
  | { type: 'text'; text: string; xPx: number; yPx: number; fontPx: number; bold: boolean; align: 'left' | 'center' | 'right' }
  | { type: 'dashed'; x1Px: number; x2Px: number; yPx: number; light?: boolean }
  | { type: 'qr'; xPx: number; yPx: number; sizePx: number; payload: string };

function buildItemDetailLines(
  it: ReceiptItemEntry,
  template: ReceiptTemplate,
): string[] {
  const f = template.itemFields;
  const details: string[] = [];
  if (f.productName && it.productName && it.productName !== it.model) {
    details.push(`名称: ${it.productName}`);
  }
  const chips: string[] = [];
  if (f.partNo && it.partNo) chips.push(`编号:${it.partNo}`);
  if (f.packageName && it.packageName) chips.push(`封装:${it.packageName}`);
  if (f.brand && it.brand) chips.push(`品牌:${it.brand}`);
  if (f.location && it.location) chips.push(`库位:${it.location}`);
  if (f.stockAfter && typeof it.stockAfter === 'number' && !Number.isNaN(it.stockAfter)) {
    chips.push(`余:${it.stockAfter}`);
  }
  if (chips.length > 0) {
    details.push(chips.join('  '));
  }
  if (it.remark) {
    details.push(`备注: ${it.remark}`);
  }
  return details;
}

/** 根据小票内容动态排版并计算实际毫米高度（长度不限制） */
function planReceiptDrawOps(
  measureCtx: CanvasRenderingContext2D,
  order: ReceiptOrderData,
  template: ReceiptTemplate,
  dpi: LabelDpi,
  feedBottomMm: number,
): { ops: DrawOp[]; dims: ReceiptRenderDimensions } {
  const pxPerMm = getDotsPerMm(dpi);
  const widthMm = Math.max(30, Math.min(120, Number(template.widthMm) || 50));
  const marginXMm = Math.max(0, Math.min(widthMm / 4, Number(template.marginXMm) || 1.5));
  const widthPx = Math.max(120, Math.round(widthMm * pxPerMm));
  const marginXPx = Math.round(marginXMm * pxPerMm);
  const innerWidthPx = Math.max(40, widthPx - marginXPx * 2);
  const centerPx = Math.round(widthPx / 2);
  const rightPx = widthPx - marginXPx;

  const titlePx = Math.max(12, Math.round((template.titleFontMm || 3.4) * pxPerMm));
  const bodyPx = Math.max(10, Math.round((template.bodyFontMm || 2.2) * pxPerMm));
  const metaPx = Math.max(9, Math.round((template.metaFontMm || 1.9) * pxPerMm));
  const spacing = Math.max(1.05, Math.min(2.0, Number(template.lineSpacing) || 1.25));

  const ops: DrawOp[] = [];
  let y = Math.round((Number(template.paddingTopMm) || 2) * pxPerMm);

  const pushWrapped = (
    text: string,
    fontPx: number,
    bold: boolean,
    align: 'left' | 'center' | 'right',
    xPx: number,
    maxW: number,
    extraGap = 0,
  ) => {
    measureCtx.font = buildFont(fontPx, bold);
    const lines = wrapTextUnbounded(measureCtx, text, maxW);
    const lh = Math.round(fontPx * spacing);
    lines.forEach((line) => {
      ops.push({ type: 'text', text: line, xPx, yPx: y, fontPx, bold, align });
      y += lh;
    });
    y += extraGap;
  };

  const pushDivider = (gapBefore = 2, gapAfter = 4, light = false) => {
    y += Math.round(gapBefore * (pxPerMm / 8));
    ops.push({ type: 'dashed', x1Px: marginXPx, x2Px: rightPx, yPx: y, light });
    y += Math.round(gapAfter * (pxPerMm / 8));
  };

  // 1. Header
  if (template.title.trim()) {
    pushWrapped(template.title.trim(), titlePx, true, 'center', centerPx, innerWidthPx, Math.round(pxPerMm * 0.5));
  }
  if (template.subtitle.trim()) {
    pushWrapped(template.subtitle.trim(), metaPx, false, 'center', centerPx, innerWidthPx, Math.round(pxPerMm * 0.6));
  }
  pushDivider(2, 5);

  // 2. Order Meta
  if (template.showOrderMeta) {
    if (order.orderNo) pushWrapped(`单号: ${order.orderNo}`, metaPx, false, 'left', marginXPx, innerWidthPx);
    if (order.sourceLabel) pushWrapped(`类型: ${order.sourceLabel}`, metaPx, false, 'left', marginXPx, innerWidthPx);
    if (order.createdTime) pushWrapped(`时间: ${order.createdTime}`, metaPx, false, 'left', marginXPx, innerWidthPx);
  }
  if (template.showOperator && order.operator) {
    pushWrapped(`操作人: ${order.operator}`, metaPx, false, 'left', marginXPx, innerWidthPx);
  }
  if (template.showRemark && order.remark) {
    pushWrapped(`备注: ${order.remark}`, metaPx, false, 'left', marginXPx, innerWidthPx);
  }
  if (template.showOrderMeta || (template.showOperator && order.operator) || (template.showRemark && order.remark)) {
    pushDivider(3, 5);
  }

  // 3. Column Header
  measureCtx.font = buildFont(metaPx, true);
  ops.push({ type: 'text', text: '物料明细', xPx: marginXPx, yPx: y, fontPx: metaPx, bold: true, align: 'left' });
  if (template.itemFields.qty) {
    ops.push({ type: 'text', text: '出库数量', xPx: rightPx, yPx: y, fontPx: metaPx, bold: true, align: 'right' });
  }
  y += Math.round(metaPx * spacing);
  pushDivider(2, 5);

  // 4. Items List (shopping-receipt flow, unlimited height)
  const qtyColReserve = template.itemFields.qty ? Math.max(Math.round(innerWidthPx * 0.24), bodyPx * 3.5) : 0;
  const titleMaxW = Math.max(40, innerWidthPx - qtyColReserve);
  const indentPx = Math.round(pxPerMm * 1.4);
  const detailMaxW = Math.max(40, innerWidthPx - indentPx);

  order.items.forEach((it, idx) => {
    const qtyStr = `-${Math.max(0, Number(it.qty || 0))}`;
    const primaryTitle = template.itemFields.model
      ? it.model || it.productName || '-'
      : it.productName || it.model || '-';
    const headline = `${idx + 1}. ${primaryTitle}`;

    measureCtx.font = buildFont(bodyPx, true);
    const headLines = wrapTextUnbounded(measureCtx, headline, titleMaxW);
    const bodyLh = Math.round(bodyPx * spacing);

    if (template.itemFields.qty) {
      ops.push({ type: 'text', text: qtyStr, xPx: rightPx, yPx: y, fontPx: bodyPx, bold: true, align: 'right' });
    }
    headLines.forEach((line) => {
      ops.push({ type: 'text', text: line, xPx: marginXPx, yPx: y, fontPx: bodyPx, bold: true, align: 'left' });
      y += bodyLh;
    });

    const detailTexts = buildItemDetailLines(it, template);
    detailTexts.forEach((dt) => {
      pushWrapped(dt, metaPx, false, 'left', marginXPx + indentPx, detailMaxW);
    });

    if (idx < order.items.length - 1) {
      pushDivider(2, 4, true);
    } else {
      y += Math.round(pxPerMm * 0.8);
    }
  });

  // 5. Summary
  if (template.showSummary) {
    pushDivider(2, 5);
    const totalQty = order.items.reduce((sum, it) => sum + Math.max(0, Number(it.qty || 0)), 0);
    ops.push({
      type: 'text',
      text: `合计品种: ${order.items.length} 项`,
      xPx: marginXPx,
      yPx: y,
      fontPx: bodyPx,
      bold: true,
      align: 'left',
    });
    ops.push({
      type: 'text',
      text: `总量: ${totalQty}`,
      xPx: rightPx,
      yPx: y,
      fontPx: bodyPx,
      bold: true,
      align: 'right',
    });
    y += Math.round(bodyPx * spacing);
  }

  // 6. QR Code
  if (template.showQr) {
    pushDivider(3, 6);
    const qrSizePx = Math.min(innerWidthPx, Math.round((template.qrSizeMm || 18) * pxPerMm));
    const qrXPx = Math.round((widthPx - qrSizePx) / 2);
    ops.push({
      type: 'qr',
      xPx: qrXPx,
      yPx: y,
      sizePx: qrSizePx,
      payload: buildReceiptQrPayload(order),
    });
    y += qrSizePx + Math.round(pxPerMm * 1.4);
    pushWrapped('扫码核对出库单据', metaPx, false, 'center', centerPx, innerWidthPx);
  }

  // 7. Footer
  if (template.footerText.trim()) {
    pushDivider(3, 5);
    pushWrapped(template.footerText.trim(), metaPx, false, 'center', centerPx, innerWidthPx);
  }

  y += Math.round(pxPerMm * 2.0);
  const feedPx = Math.max(0, Math.round(Math.max(0, feedBottomMm) * pxPerMm));
  const totalHeightPx = Math.max(80, y + feedPx);
  const heightMm = Number((totalHeightPx / pxPerMm).toFixed(2));

  return {
    ops,
    dims: {
      widthMm,
      heightMm,
      widthPx,
      heightPx: totalHeightPx,
      pxPerMm,
    },
  };
}

export async function renderReceiptToCanvas(
  canvas: HTMLCanvasElement,
  order: ReceiptOrderData,
  template: ReceiptTemplate,
  dpi: LabelDpi,
  options?: ReceiptRenderOptions,
): Promise<ReceiptRenderDimensions> {
  const probeCtx = canvas.getContext('2d', { willReadFrequently: true });
  if (!probeCtx) {
    throw new Error('无法初始化小票画布');
  }

  const feedBottomMm = Math.max(0, Number(options?.feedBottomMm ?? 0));
  const offsetX = Number(options?.offsetX ?? 0);
  const { ops, dims } = planReceiptDrawOps(probeCtx, order, template, dpi, feedBottomMm);

  canvas.width = dims.widthPx;
  canvas.height = dims.heightPx;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return dims;

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, dims.widthPx, dims.heightPx);

  const offsetPx = Math.round(offsetX * dims.pxPerMm);
  ctx.save();
  ctx.translate(offsetPx, 0);

  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#000000';

  for (const op of ops) {
    if (op.type === 'text') {
      ctx.font = buildFont(op.fontPx, op.bold);
      ctx.textBaseline = 'top';
      ctx.textAlign = op.align;
      ctx.fillText(op.text, op.xPx, op.yPx);
    } else if (op.type === 'dashed') {
      ctx.save();
      ctx.lineWidth = Math.max(1, Math.round(0.22 * dims.pxPerMm));
      const dash = Math.max(3, Math.round(dims.pxPerMm * (op.light ? 0.8 : 1.3)));
      const gap = Math.max(2, Math.round(dims.pxPerMm * (op.light ? 1.1 : 0.9)));
      ctx.setLineDash([dash, gap]);
      ctx.beginPath();
      ctx.moveTo(op.x1Px, op.yPx);
      ctx.lineTo(op.x2Px, op.yPx);
      ctx.stroke();
      ctx.restore();
    } else if (op.type === 'qr') {
      try {
        const qrCanvas = document.createElement('canvas');
        await QRCode.toCanvas(qrCanvas, op.payload, {
          width: op.sizePx,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#000000', light: '#FFFFFF' },
        });
        ctx.drawImage(qrCanvas, op.xPx, op.yPx, op.sizePx, op.sizePx);
      } catch {
        // ignore QR failure
      }
    }
  }

  ctx.restore();
  return dims;
}

export async function renderReceiptBitmapData(
  order: ReceiptOrderData,
  template: ReceiptTemplate,
  dpi: LabelDpi,
  options?: ReceiptRenderOptions,
): Promise<{
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  widthMm: number;
  heightMm: number;
  dataUrl: string;
}> {
  const canvas = document.createElement('canvas');
  const dims = await renderReceiptToCanvas(canvas, order, template, dpi, options);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('无法生成小票图像上下文');
  }
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return {
    rgba: imgData.data,
    width: canvas.width,
    height: canvas.height,
    widthMm: dims.widthMm,
    heightMm: dims.heightMm,
    dataUrl: canvas.toDataURL('image/png'),
  };
}
