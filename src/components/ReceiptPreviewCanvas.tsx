import React, { useEffect, useRef, useState } from 'react';
import type { LabelDpi } from '../sdk/labelTemplates';
import { renderReceiptToCanvas } from '../sdk/receiptRenderer';
import type { ReceiptOrderData, ReceiptTemplate } from '../sdk/receiptTemplates';

interface ReceiptPreviewCanvasProps {
  order: ReceiptOrderData;
  template: ReceiptTemplate;
  dpi: LabelDpi;
  maxDisplayWidth?: number;
  maxContainerHeight?: number;
}

export const ReceiptPreviewCanvas: React.FC<ReceiptPreviewCanvasProps> = ({
  order,
  template,
  dpi,
  maxDisplayWidth = 280,
  maxContainerHeight = 440,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dims, setDims] = useState<{ widthMm: number; heightMm: number; widthPx: number; heightPx: number }>({
    widthMm: template.widthMm,
    heightMm: 60,
    widthPx: template.widthMm * (dpi >= 300 ? 12 : 8),
    heightPx: 60 * (dpi >= 300 ? 12 : 8),
  });

  useEffect(() => {
    let cancelled = false;
    const el = canvasRef.current;
    if (!el) return;
    renderReceiptToCanvas(el, order, template, dpi)
      .then((res) => {
        if (!cancelled) {
          setDims({
            widthMm: res.widthMm,
            heightMm: res.heightMm,
            widthPx: res.widthPx,
            heightPx: res.heightPx,
          });
        }
      })
      .catch(() => {
        if (!cancelled && el) {
          const ctx = el.getContext('2d');
          if (ctx) ctx.clearRect(0, 0, el.width, el.height);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [order, template, dpi]);

  const aspect = dims.heightMm / Math.max(1, dims.widthMm);
  const displayWidth = Math.min(maxDisplayWidth, Math.max(200, template.widthMm * 5.2));
  const displayHeight = Math.round(displayWidth * aspect);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: '100%' }}>
      <div
        style={{
          width: '100%',
          maxHeight: maxContainerHeight,
          overflowY: 'auto',
          padding: 12,
          borderRadius: 10,
          background: '#f3f4f6',
          border: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-start',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            width: displayWidth,
            height: displayHeight,
            maxWidth: '100%',
            background: '#fff',
            borderRadius: 2,
            boxShadow: '0 2px 10px rgba(0,0,0,0.14)',
            imageRendering: 'pixelated',
            flexShrink: 0,
          }}
        />
      </div>
      <div className="mono" style={{ fontSize: 11, color: 'var(--text2)', textAlign: 'center' }}>
        {dims.widthMm}mm × {dims.heightMm}mm（长度自适应）· {dpi} DPI（{dims.widthPx} × {dims.heightPx} px）
      </div>
    </div>
  );
};
