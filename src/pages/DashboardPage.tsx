import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, AlertTriangle, ArrowDownLeft, ArrowUpRight, Box, Layers, List, PieChart, Upload } from 'lucide-react';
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
  staleTop5: Array<Record<string, unknown>>;
  staleCount: number;
  recentLogs: Array<Record<string, unknown>>;
  recentParts: Array<Record<string, unknown>>;
  bomProjects: Array<Record<string, unknown>>;
  week: { in_qty: number; out_qty: number; in_count: number; out_count: number };
  trend: { labels: string[]; in: number[]; out: number[] };
  catDist: Array<{ name: string; cnt: number; qty: number }>;
  dqAlerts: Array<{ key: string; label: string; count: number; level: string }>;
  todoCount: number;
  healthRate: number;
  modules: Array<{ key: string; title: string; desc: string; tone: string; route: string }>;
  can_view_cost: boolean;
  is_intranet: boolean;
}

export const DashboardPage: React.FC = () => {
  const { context, canViewCost } = useAuth();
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
          apiGet<{ weather?: { summary?: string }; hitokoto?: { text?: string } }>('external.wb')
            .then((ext) => {
              if (!alive) return;
              setWbExtra({
                weather: ext.weather?.summary,
                hitokoto: ext.hitokoto?.text,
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
      case 'import': return <Upload size={18} />;
      case 'bom': return <Layers size={18} />;
      case 'stock': return <List size={18} />;
      case 'data_health': return <Activity size={18} />;
      case 'assets': return <PieChart size={18} />;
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
            {wbExtra.weather && <span>{wbExtra.weather}</span>}
            {wbExtra.hitokoto && <span>「{wbExtra.hitokoto}」</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-primary" onClick={() => navigate('/scan')}>扫码出入库</button>
          <button className="btn btn-ghost" onClick={() => navigate('/parts')}>物料列表</button>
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
        <div className="stat-card clickable" onClick={() => navigate('/stock')}>
          <div className="stat-label">本周出入库</div>
          <div className="stat-value" style={{ fontSize: 17 }}>
            <span style={{ color: 'var(--green)' }}>+{data?.week.in_qty ?? 0}</span>
            {' / '}
            <span style={{ color: 'var(--red)' }}>-{data?.week.out_qty ?? 0}</span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text2)' }}>
            入 {data?.week.in_count ?? 0} 笔 · 出 {data?.week.out_count ?? 0} 笔
          </div>
        </div>
        <div className="stat-card clickable" onClick={() => navigate('/data-health')}>
          <div className="stat-label">库存健康度</div>
          <div className="stat-value" style={{ color: 'var(--green)' }}>{data?.healthRate ?? 100}%</div>
          <div style={{ fontSize: 11, color: 'var(--text2)' }}>呆滞 {data?.staleCount ?? 0} 种 · 不良品 {data?.stats.total_damaged ?? 0}</div>
        </div>
        {canViewCost() && (
          <div className="stat-card clickable" onClick={() => navigate('/assets')}>
            <div className="stat-label">库存总资产</div>
            <div className="stat-value" style={{ color: 'var(--purple)' }}>
              ¥{Number(data?.stats.total_value ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text2)' }}>在库种类 {data?.stats.stock_kinds ?? 0}</div>
          </div>
        )}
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

      {/* Recent Stock Logs + Category Distribution */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        <div className="card card-pad">
          <div className="page-head" style={{ marginBottom: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>最近库存动态</div>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/stock')}>流水中心</button>
          </div>
          {!data?.recentLogs?.length ? (
            <div style={{ color: 'var(--text2)', fontSize: 13 }}>暂无出入库流水</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {data.recentLogs.map((l, idx) => {
                const chg = Number(l.qty_change || 0);
                return (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {chg >= 0 ? <ArrowDownLeft size={14} color="var(--green)" /> : <ArrowUpRight size={14} color="var(--red)" />}
                      <span style={{ fontWeight: 600 }}>{String(l.model || l.platform_part_no || '-')}</span>
                      <span className="badge badge-gray">{String(l.change_type || '')}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span className="mono" style={{ color: chg >= 0 ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>
                        {chg >= 0 ? `+${chg}` : chg}
                      </span>
                      <span style={{ color: 'var(--text3)' }}>{String(l.create_time || '').slice(5, 16)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card card-pad">
          <div className="page-head" style={{ marginBottom: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>分类库存结构</div>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/categories')}>分类管理</button>
          </div>
          {!data?.catDist?.length ? (
            <div style={{ color: 'var(--text2)', fontSize: 13 }}>暂无分类统计</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {data.catDist.map((c, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
                  <span>{c.name}</span>
                  <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
                    <span className="badge badge-blue">{c.cnt} 种</span>
                    <span className="mono" style={{ color: 'var(--text2)' }}>{Number(c.qty).toLocaleString()} 件</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
