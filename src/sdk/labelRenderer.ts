import QRCode from 'qrcode';
import {
  buildLabelQrPayload,
  resolveFieldText,
  type LabelDataItem,
  type LabelDpi,
  type LabelTemplate,
  type QtySource,
} from './labelTemplates';

export function getDotsPerMm(dpi: LabelDpi): number {
  return dpi >= 300 ? 12 : 8;
}

/**
 * 整数倍像素点阵绘制二维码（禁用抗锯齿缩放，保证 203/300 DPI 热敏头清晰锐利可扫描）
 */
export function drawSharpQrOnCanvas(
  ctx: CanvasRenderingContext2D,
  payload: string,
  xPx: number,
  yPx: number,
  boxWidthPx: number,
  boxHeightPx: number,
): void {
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'L' });
  const moduleCount = qr.modules.size;
  const quiet = 2;
  const totalModules = moduleCount + quiet * 2;
  const boxSize = Math.max(24, Math.min(boxWidthPx, boxHeightPx));
  const modulePx = Math.max(1, Math.floor(boxSize / totalModules));
  const drawSize = modulePx * totalModules;
  const startX = xPx + Math.floor((boxWidthPx - drawSize) / 2);
  const startY = yPx + Math.floor((boxHeightPx - drawSize) / 2);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(startX, startY, drawSize, drawSize);
  ctx.fillStyle = '#000000';
  for (let r = 0; r < moduleCount; r++) {
    for (let c = 0; c < moduleCount; c++) {
      if (qr.modules.get(r, c)) {
        ctx.fillRect(
          startX + (c + quiet) * modulePx,
          startY + (r + quiet) * modulePx,
          modulePx,
          modulePx,
        );
      }
    }
  }
  ctx.restore();
}

function fitEllipsis(ctx: CanvasRenderingContext2D, text: string, maxWidthPx: number): string {
  if (maxWidthPx <= 4 || ctx.measureText(text).width <= maxWidthPx) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(text.slice(0, end) + '…').width > maxWidthPx) {
    end--;
  }
  return text.slice(0, Math.max(1, end)) + '…';
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidthPx: number,
  maxLines: number,
): string[] {
  if (maxLines <= 1 || ctx.measureText(text).width <= maxWidthPx) {
    return [fitEllipsis(ctx, text, maxWidthPx)];
  }
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidthPx && current.length > 0) {
      lines.push(current);
      if (lines.length >= maxLines) {
        const rest = ch + text.slice(i + 1);
        const last = lines[lines.length - 1];
        // 若仍有剩余字符，把最后一行截断并补省略号
        lines[lines.length - 1] = fitEllipsis(ctx, last + rest, maxWidthPx);
        return lines;
      }
      current = ch;
    } else {
      current = next;
    }
  }
  if (current) lines.push(fitEllipsis(ctx, current, maxWidthPx));
  return lines;
}

export async function renderLabelToCanvas(
  canvas: HTMLCanvasElement,
  item: LabelDataItem,
  template: LabelTemplate,
  dpi: LabelDpi,
  qtySource: QtySource,
  offsetX = 0,
): Promise<void> {
  const pxPerMm = getDotsPerMm(dpi);
  const widthPx = Math.max(64, Math.round(template.widthMm * pxPerMm));
  const heightPx = Math.max(48, Math.round(template.heightMm * pxPerMm));

  canvas.width = widthPx;
  canvas.height = heightPx;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const offsetPx = Math.round((Number(offsetX) || 0) * pxPerMm);
  ctx.save();
  ctx.translate(offsetPx, 0);

  const lineThick = Math.max(1, Math.round(0.28 * pxPerMm));
  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#000000';

  if (template.showBorder) {
    const pad = Math.max(2, Math.round(0.4 * pxPerMm));
    ctx.lineWidth = lineThick;
    ctx.strokeRect(pad, pad, widthPx - pad * 2, heightPx - pad * 2);
  }

  if (template.showDivider && template.dividerY > 0 && template.dividerY < template.heightMm) {
    const dy = Math.round(template.dividerY * pxPerMm);
    const visibleXs = template.elements.filter((el) => el.visible).map((el) => el.x);
    const minElX = visibleXs.length > 0 ? Math.min(...visibleXs) : 0.8;
    const padXMm = !template.showBorder ? minElX : minElX >= 3 ? minElX : 0.8;
    const padX = Math.max(2, Math.round(padXMm * pxPerMm));
    ctx.lineWidth = lineThick;
    ctx.beginPath();
    ctx.moveTo(padX, dy);
    ctx.lineTo(widthPx - padX, dy);
    ctx.stroke();
  }

  for (const el of template.elements) {
    if (!el.visible) continue;
    const xPx = Math.round(el.x * pxPerMm);
    const yPx = Math.round(el.y * pxPerMm);
    const wPx = Math.max(8, Math.round(el.width * pxPerMm));
    const hPx = Math.max(8, Math.round(el.height * pxPerMm));

    if (el.key === 'qr') {
      const qrSize = Math.max(24, Math.min(wPx, hPx));
      const qrCanvas = document.createElement('canvas');
      const payload = buildLabelQrPayload(item, qtySource);
      try {
        await QRCode.toCanvas(qrCanvas, payload, {
          width: qrSize,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: { dark: '#000000', light: '#FFFFFF' },
        });
        ctx.imageSmoothingEnabled = false;
        const drawX = xPx + Math.floor((wPx - qrCanvas.width) / 2);
        const drawY = yPx + Math.floor((hPx - qrCanvas.height) / 2);
        ctx.drawImage(qrCanvas, drawX, drawY);
      } catch {
        // ignore QR render errors
      }
      continue;
    }

    const rawText = resolveFieldText(el, item, qtySource);
    if (!rawText) continue;

    // 使用系统清晰的黑体/无衬线字体，热敏头在 203dpi/300dpi 下更锐利
    const fontPx = Math.max(10, Math.round(el.fontSizeMm * pxPerMm * 1.05));
    const fontWeight = el.bold ? '700' : '500';
    ctx.font = `${fontWeight} ${fontPx}px "Noto Sans SC", "Microsoft YaHei", "PingFang SC", "Helvetica Neue", Arial, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#000000';

    if (el.key === 'statusTag') {
      ctx.lineWidth = Math.max(1, Math.round(0.3 * pxPerMm));
      ctx.strokeRect(xPx, yPx, wPx, hPx);
      const badgeText = fitEllipsis(ctx, rawText, Math.max(6, wPx - 4));
      const drawY = yPx + Math.max(1, Math.round((hPx - fontPx) / 2));
      if (el.align === 'right') {
        ctx.textAlign = 'right';
        ctx.fillText(badgeText, xPx + wPx - 2, drawY);
      } else if (el.align === 'left') {
        ctx.textAlign = 'left';
        ctx.fillText(badgeText, xPx + 2, drawY);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(badgeText, xPx + wPx / 2, drawY);
      }
      continue;
    }

    const lineStepPx = Math.max(fontPx + 1, Math.round(fontPx * 1.15));
    const maxLines = Math.max(1, Math.floor((hPx + 1) / lineStepPx));
    const lines = wrapTextLines(ctx, rawText, wPx, maxLines);

    lines.forEach((lineText, idx) => {
      const drawY = yPx + idx * lineStepPx;
      if (el.align === 'right') {
        ctx.textAlign = 'right';
        ctx.fillText(lineText, xPx + wPx, drawY);
      } else if (el.align === 'center') {
        ctx.textAlign = 'center';
        ctx.fillText(lineText, xPx + wPx / 2, drawY);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(lineText, xPx, drawY);
      }
    });
  }

  ctx.restore();
}

export async function renderLabelBitmapData(
  item: LabelDataItem,
  template: LabelTemplate,
  dpi: LabelDpi,
  qtySource: QtySource,
  offsetX = 0,
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number; dataUrl: string }> {
  const canvas = document.createElement('canvas');
  await renderLabelToCanvas(canvas, item, template, dpi, qtySource, offsetX);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('无法创建标签画布上下文');
  }
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return {
    rgba: imgData.data,
    width: canvas.width,
    height: canvas.height,
    dataUrl: canvas.toDataURL('image/png'),
  };
}
