import React, { useEffect, useMemo, useState } from 'react';
import { apiGet } from '../api/client';
import { ChartCanvas } from '../components/ChartCanvas';
import { useToast } from '../context/ToastContext';

export const AssetsPage: React.FC = () => {
  const { toast } = useToast();
  const [stats, setStats] = useState<Record<string, number>>({});
  const [valueInfo, setValueInfo] = useState<{ total_asset_value: number; total_stock_qty: number }>({ total_asset_value: 0, total_stock_qty: 0 });
  const [charts, setCharts] = useState<{ line: { labels: string[]; values: number[] }; bar: { labels: string[]; in_values: number[]; out_values: number[] } } | null>(null);
  const [catDist, setCatDist] = useState<Array<Record<string, unknown>>>([]);
  const [topHigh, setTopHigh] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiGet<Record<string, number>>('asset.stats'),
      apiGet<{ total_asset_value: number; total_stock_qty: number }>('asset.value'),
      apiGet<{ line: { labels: string[]; values: number[] }; bar: { labels: string[]; in_values: number[]; out_values: number[] } }>('asset.charts'),
      apiGet<Array<Record<string, unknown>>>('asset.category_dist'),
      apiGet<Array<Record<string, unknown>>>('asset.top_high', { limit: 10 }),
    ])
      .then(([st, val, ch, cd, th]) => {
        setStats(st);
        setValueInfo(val);
        setCharts(ch);
        setCatDist(Array.isArray(cd) ? cd : []);
        setTopHigh(Array.isArray(th) ? th : []);
      })
      .catch((e) => toast((e as Error).message, 'error'))
      .finally(() => setLoading(false));
  }, [toast]);

  const lineConfig = useMemo(() => ({
    type: 'line' as const,
    data: {
      labels: charts?.line.labels || [],
      datasets: [{
        label: '资产估值趋势 (¥)',
        data: charts?.line.values || [],
        borderColor: '#4f8ef7',
        backgroundColor: 'rgba(79, 142, 247, 0.15)',
        fill: true,
        tension: 0.3,
      }],
    },
    options: { responsive: true, maintainAspectRatio: false },
  }), [charts]);

  const barConfig = useMemo(() => ({
    type: 'bar' as const,
    data: {
      labels: charts?.bar.labels || [],
      datasets: [
        { label: '入库金额', data: charts?.bar.in_values || [], backgroundColor: 'rgba(34, 197, 94, 0.72)' },
        { label: '出库金额', data: charts?.bar.out_values || [], backgroundColor: 'rgba(239, 68, 68, 0.72)' },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false },
  }), [charts]);

  if (loading) return <div className="card card-pad">正在加载资产统计...</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="stat-grid">
        <div className="stat-card">
          <span className="stat-label">在库总资产估值</span>
          <span className="stat-value" style={{ color: 'var(--accent)' }}>¥{Number(valueInfo.total_asset_value || 0).toFixed(2)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">累计采购成本</span>
          <span className="stat-value" style={{ color: 'var(--green)' }}>¥{Number(stats.total_stock_cost || 0).toFixed(2)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">本月采购金额</span>
          <span className="stat-value" style={{ color: 'var(--purple)' }}>¥{Number(stats.month_in_amount || 0).toFixed(2)}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">在库种类 / 样品数</span>
          <span className="stat-value">{stats.in_stock_types ?? 0} / {stats.sample_count ?? 0}</span>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        <div className="card card-pad">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>库存资产估值走势</div>
          <ChartCanvas config={lineConfig} height={230} />
        </div>
        <div className="card card-pad">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>月度出入库金额对比</div>
          <ChartCanvas config={barConfig} height={230} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        <div className="card card-pad">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>分类资产分布</div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>分类</th><th>种类数</th><th>资产总值</th></tr></thead>
              <tbody>
                {catDist.map((c, i) => (
                  <tr key={i}>
                    <td>{String(c.name || '未分类')}</td>
                    <td className="mono">{String(c.part_count ?? c.cnt ?? 0)}</td>
                    <td className="mono">¥{Number(c.total_value ?? 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card card-pad">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>高价值物料 TOP 10</div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>型号</th><th>库存</th><th>均价</th><th>总价值</th></tr></thead>
              <tbody>
                {topHigh.map((p, i) => (
                  <tr key={i}>
                    <td style={{ fontWeight: 600 }}>{String(p.model || '-')}</td>
                    <td className="mono">{String(p.stock ?? 0)}</td>
                    <td className="mono">¥{Number(p.avg_cost || 0).toFixed(4)}</td>
                    <td className="mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>¥{Number(p.total_value || 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
