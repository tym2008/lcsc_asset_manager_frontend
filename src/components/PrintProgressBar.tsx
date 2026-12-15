import React from 'react';

interface PrintProgressBarProps {
  done: number;
  total: number;
  detail?: string;
}

export const PrintProgressBar: React.FC<PrintProgressBarProps> = ({ done, total, detail }) => {
  const safeTotal = Math.max(1, total);
  const clampedDone = Math.max(0, Math.min(safeTotal, done));
  const pct = Math.round((clampedDone / safeTotal) * 100);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 220, flex: 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, gap: 8 }}>
        <span style={{ color: 'var(--text1)', fontWeight: 600 }}>
          {detail || `正在打印 ${clampedDone} / ${safeTotal}`}
        </span>
        <span className="mono" style={{ color: 'var(--accent)', fontWeight: 700, fontSize: 11 }}>
          {clampedDone}/{safeTotal} ({pct}%)
        </span>
      </div>
      <div
        style={{
          width: '100%',
          height: 6,
          borderRadius: 999,
          background: 'var(--border)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: 'var(--accent)',
            borderRadius: 999,
            transition: 'width 0.2s ease',
          }}
        />
      </div>
    </div>
  );
};
