import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Box, Layers, QrCode } from 'lucide-react';
import { apiGet } from '../api/client';
import { ChartCanvas } from '../components/ChartCanvas';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface DashboardData {
  stats: {
    total: number;
    total_stock: number;
    zero_count: number;
    total_damaged: number;
    total_value: number;
    stock_kinds: number;
  };
  lowStockCount: number;
  lowStockParts: Array<Record<string, unknown>>;
  recentParts: Array<Record<string, unknown>>;
  bomProjects: Array<Record<string, unknown>>;
  week: { in_qty: number; out_qty: number; in_count: number; out_count: number };
  trend: { labels: string[]; in: number[]; out: number[] };
  todoCount: number;
  modules: Array<{ key: string; title: string; desc: string; tone: string; route: string }>;
  is_intranet: boolean;
}

export const DashboardPage: React.FC = () => {
  const { context } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [wbExtra, setWbExtra] = useState<{ weather?: string; hitokoto?: string }>({});

  useEffect(() => {
    let alive = true;
    apiGet<DashboardData>('dashboard.overview')
      .then((res) => {
        if (!alive) return;
        setData(res);
        if (!res.is_intranet) {
          apiGet<{
            weather?: { city?: string; text?: string; summary?: unknown };
            slogan?: string;
            hitokoto?: { text?: string };
          }>('external.wb')
            .then((ext) => {
              if (!alive) return;
              const weatherText = [ext.weather?.city, ext.weather?.text]
                .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
                .join(' · ');
              const sloganText =
                typeof ext.slogan === 'string' && ext.slogan.trim() !== ''
                  ? ext.slogan
                  : typeof ext.hitokoto?.text === 'string'
                    ? ext.hitokoto.text
                    : undefined;
              setWbExtra({
                weather: weatherText || undefined,
                hitokoto: sloganText,
              });
            })
            .catch(() => {});
        }
      })
      .catch((e) => toast((e as Error).message, 'error'))
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [toast]);

  const hour = new Date().getHours();
  const greet = hour < 6 ? '凌晨好' : hour < 12 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';

  const trendConfig = useMemo(() => {
    const labels = data?.trend?.labels || [];
    const inVals = data?.trend?.in || [];
    const outVals = data?.trend?.out || [];
    return {
      type: 'bar' as const,
      data: {
        labels,
        datasets: [
          {
            label: '入库',
            data: inVals,
            backgroundColor: 'rgba(34, 197, 94, 0.72)',
            borderRadius: 4,
          },
          {
            label: '出库',
            data: outVals,
            backgroundColor: 'rgba(239, 68, 68, 0.72)',
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: 'top' as const } },
        scales: { y: { beginAtZero: true } },
      },
    };
  }, [data]);

  const moduleIcon = (key: string) => {
    switch (key) {
      case 'parts': return <Box size={18} />;
      case 'scan': return <QrCode size={18} />;
      case 'bom': return <Layers size={18} />;
      default: return <Box size={18} />;
    }
  };

  if (loading) {
    return <div className="card card-pad">正在加载工作台数据...</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Hero Banner */}
      <div className="card card-pad" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 700 }}>
            {context?.user.username}，{greet} 👋
          </div>
          <div style={{ fontSize: 12, color: 'var(--text2)', display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
            <span>{new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}</span>
            {data && data.todoCount > 0 && <span style={{ color: 'var(--yellow)', fontWeight: 600 }}>{data.todoCount} 项待处理</span>}
            {typeof wbExtra.weather === 'string' && wbExtra.weather && <span>{wbExtra.weather}</span>}
            {typeof wbExtra.hitokoto === 'string' && wbExtra.hitokoto && <span>「{wbExtra.hitokoto}」</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={() => navigate('/scan')}>出入库管理</button>
          <button className="btn btn-ghost" onClick={() => navigate('/parts')}>当前库存</button>
          <button className="btn btn-ghost" onClick={() => navigate('/bom')}>BOM 匹配</button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="stat-grid">
        <div className="stat-card clickable" onClick={() => navigate('/parts')}>
          <div className="stat-label">物料种类</div>
          <div className="stat-value" style={{ color: 'var(--accent)' }}>{data?.stats.total ?? 0}</div>
          <div style={{ fontSize: 11, color: 'var(--text2)' }}>总库存 {Number(data?.stats.total_stock ?? 0).toLocaleString()} 件</div>
        </div>
        <div className="stat-card clickable" onClick={() => navigate('/parts?filter=low')}>
          <div className="stat-label">低库存预警</div>
          <div className="stat-value" style={{ color: 'var(--yellow)' }}>{data?.lowStockCount ?? 0}</div>
          <div style={{ fontSize: 11, color: 'var(--text2)' }}>零库存 {data?.stats.zero_count ?? 0} 种</div>
        </div>
        <div className="stat-card clickable" onClick={() => navigate('/bom')}>
          <div className="stat-label">BOM 项目</div>
          <div className="stat-value" style={{ color: 'var(--purple)' }}>{data?.bomProjects?.length ?? 0}</div>
          <div style={{ fontSize: 11, color: 'var(--text2)' }}>点击进入 BOM 库存匹配</div>
        </div>
      </div>

      {/* Quick Module Shortcuts */}
      {data?.modules && data.modules.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
          {data.modules.map((m) => (
            <div
              key={m.key}
              className="card card-pad"
              style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px' }}
              onClick={() => navigate(m.route)}
            >
              <div style={{ padding: 9, borderRadius: 8, background: 'var(--accent-dim)', color: 'var(--accent)' }}>
                {moduleIcon(m.key)}
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{m.title}</div>
                <div style={{ fontSize: 11, color: 'var(--text2)' }}>{m.desc}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Charts + Alerts Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        <div className="card card-pad">
          <div className="page-head" style={{ marginBottom: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>近 7 天出入库趋势</div>
          </div>
          <ChartCanvas config={trendConfig} height={220} />
        </div>

        <div className="card card-pad">
          <div className="page-head" style={{ marginBottom: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={15} color="var(--yellow)" /> 低库存物料预览
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/parts?filter=low')}>查看全部</button>
          </div>
          {!data?.lowStockParts?.length ? (
            <div style={{ color: 'var(--text2)', fontSize: 13 }}>当前无低库存预警物料</div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>型号</th>
                    <th>库存</th>
                    <th>阈值</th>
                    <th>库位</th>
                  </tr>
                </thead>
                <tbody>
                  {data.lowStockParts.map((p, idx) => (
                    <tr key={idx}>
                      <td style={{ fontWeight: 600 }}>{String(p.model || '-')}</td>
                      <td className="mono" style={{ color: 'var(--red)', fontWeight: 700 }}>{String(p.stock ?? 0)}</td>
                      <td className="mono">{String(p.eff_threshold ?? p.low_stock_threshold ?? '-')}</td>
                      <td>{String(p.location || '-')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* BOM Projects Preview */}
      <div className="card card-pad">
        <div className="page-head" style={{ marginBottom: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>BOM 项目与库存匹配</div>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/bom')}>进入 BOM 匹配</button>
        </div>
        {!data?.bomProjects?.length ? (
          <div style={{ color: 'var(--text2)', fontSize: 13 }}>暂无 BOM 项目，点击右上角进入 BOM 匹配新建或导入清单</div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {data.bomProjects.map((b, idx) => (
              <button
                key={idx}
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => navigate('/bom')}
              >
                {String(b.name || `BOM #${String(b.id || idx + 1)}`)}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
