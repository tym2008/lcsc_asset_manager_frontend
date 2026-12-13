import React, { useEffect, useRef } from 'react';
import { renderLabelToCanvas } from '../sdk/labelRenderer';
import type { LabelDataItem, LabelDpi, LabelTemplate, QtySource } from '../sdk/labelTemplates';

interface LabelPreviewCanvasProps {
  item: LabelDataItem;
  template: LabelTemplate;
  dpi: LabelDpi;
  qtySource: QtySource;
  offsetX?: number;
  maxDisplayWidth?: number;
}

export const LabelPreviewCanvas: React.FC<LabelPreviewCanvasProps> = ({
  item,
  template,
  dpi,
  qtySource,
  offsetX = 0,
  maxDisplayWidth = 340,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const el = canvasRef.current;
    if (!el) return;
    renderLabelToCanvas(el, item, template, dpi, qtySource, offsetX).catch(() => {
      if (!cancelled && el) {
        const ctx = el.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, el.width, el.height);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [item, template, dpi, qtySource, offsetX]);

  const aspect = template.heightMm / Math.max(1, template.widthMm);
  const displayWidth = Math.min(maxDisplayWidth, Math.max(210, template.widthMm * 7.2));
  const displayHeight = Math.round(displayWidth * aspect);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <div
        style={{
          padding: 10,
          borderRadius: 10,
          background: '#f3f4f6',
          border: '1px solid var(--border)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          maxWidth: '100%',
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            width: displayWidth,
            height: displayHeight,
            maxWidth: '100%',
            background: '#fff',
            borderRadius: 4,
            boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
            imageRendering: 'pixelated',
          }}
        />
      </div>
      <div className="mono" style={{ fontSize: 11, color: 'var(--text2)' }}>
        {template.widthMm}mm × {template.heightMm}mm · {dpi} DPI（{dpi >= 300 ? template.widthMm * 12 : template.widthMm * 8} × {dpi >= 300 ? template.heightMm * 12 : template.heightMm * 8} px）
        {offsetX !== 0 ? ` · 偏移 ${offsetX > 0 ? '+' : ''}${offsetX}mm` : ''}
      </div>
    </div>
  );
};
