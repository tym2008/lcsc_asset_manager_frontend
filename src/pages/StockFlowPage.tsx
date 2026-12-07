import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiDownload, apiGet } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const StockFlowPage: React.FC = () => {
  const { hasFeature, hasPerm, canViewCost } = useAuth();
  const { toast } = useToast();

  const [view, setView] = useState<'business' | 'finance' | 'log' | 'orders'>('business');
  const [tab, setTab] = useState<'all' | 'in' | 'out' | 'adjust' | 'undo'>('all');
  const [keyword, setKeyword] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [orderDetail, setOrderDetail] = useState<{ order_no: string; items: Array<{ key: string; label: string; value: string }> } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<Record<string, unknown>>('stock.flow_data', {
        view,
        tab,
        model: keyword,
        keyword,
        q: keyword,
        date_from: dateFrom,
        date_to: dateTo,
        page,
      });
      setData(res);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [view, tab, keyword, dateFrom, dateTo, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async () => {
    try {
      await apiDownload('stock.export_flow_csv', {
        params: { view, tab, model: keyword, keyword, date_from: dateFrom, date_to: dateTo },
        fallbackFilename: `stock_${view}.csv`,
      });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const openOrderDetail = async (orderNo: string) => {
    try {
      const res = await apiGet<{ order_no: string; items: Array<{ key: string; label: string; value: string }> }>('stock.order_detail', { order_no: orderNo });
      setOrderDetail(res);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const today = (data?.today as Record<string, number>) || {};
  const result = (data?.result as Record<string, unknown>) || {};
  const finance = (data?.finance as Record<string, unknown>) || {};
  const logData = (data?.log as Record<string, unknown>) || {};
  const ordersData = (data?.orders as Record<string, unknown>) || {};

  const items =
    view === 'business'
      ? ((result.items as Array<Record<string, unknown>>) || [])
      : view === 'finance'
        ? ((finance.logs as Array<Record<string, unknown>>) || [])
        : view === 'log'
          ? ((logData.logs as Array<Record<string, unknown>>) || [])
          : ((ordersData.items as Array<Record<string, unknown>>) || []);

  const totalPage =
    view === 'business'
      ? Number(result.total_page || 1)
      : view === 'finance'
        ? Number(finance.totalPages || 1)
        : view === 'log'
          ? Number(logData.totalPage || 1)
          : Number(ordersData.total_page || 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <div className="stat-card">
          <span className="stat-label">今日入库</span>
          <span className="stat-value" style={{ color: 'var(--green)' }}>+{today.in_qty ?? 0} ({today.in_count ?? 0} 笔)</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">今日出库</span>
          <span className="stat-value" style={{ color: 'var(--red)' }}>-{today.out_qty ?? 0} ({today.out_count ?? 0} 笔)</span>
        </div>
      </div>

      <div className="card card-pad">
        <div className="tabs">
          <button className={`tab-btn ${view === 'business' ? 'active' : ''}`} onClick={() => { setView('business'); setPage(1); }}>业务流水</button>
          {canViewCost() && (
            <button className={`tab-btn ${view === 'finance' ? 'active' : ''}`} onClick={() => { setView('finance'); setPage(1); }}>财务资产流水</button>
          )}
          {hasFeature('feature_log_view') && (
            <button className={`tab-btn ${view === 'log' ? 'active' : ''}`} onClick={() => { setView('log'); setPage(1); }}>操作记录</button>
          )}
          <button className={`tab-btn ${view === 'orders' ? 'active' : ''}`} onClick={() => { setView('orders'); setPage(1); }}>订单扩展信息</button>
        </div>

        <div className="toolbar">
          {view === 'business' && (
            <select className="select" style={{ width: 120 }} value={tab} onChange={(e) => { setTab(e.target.value as typeof tab); setPage(1); }}>
              <option value="all">全部类型</option>
              <option value="in">入库</option>
              <option value="out">出库</option>
              <option value="adjust">调整/损修</option>
              <option value="undo">撤销</option>
            </select>
          )}
          <input className="input" style={{ maxWidth: 220 }} placeholder="搜索型号 / 关键词..." value={keyword} onChange={(e) => { setKeyword(e.target.value); setPage(1); }} />
          <input className="input" type="date" style={{ width: 145 }} value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} />
          <input className="input" type="date" style={{ width: 145 }} value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} />
          {(view === 'business' || view === 'finance') && hasPerm('can_export') && (
            <button className="btn btn-ghost" style={{ marginLeft: 'auto' }} onClick={handleExport}>
              <Download size={14} /> 导出 CSV
            </button>
          )}
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              {view === 'orders' ? (
                <tr>
                  <th>订单号</th>
                  <th>收货人 / 下单人</th>
                  <th>快递信息</th>
                  <th>时间</th>
                  <th>操作</th>
                </tr>
              ) : (
                <tr>
                  <th>时间</th>
                  <th>物料编号</th>
                  <th>型号</th>
                  <th>类型</th>
                  <th>变动</th>
                  {view === 'finance' && <th>单价 / 小计</th>}
                  <th>操作人</th>
                  <th>备注</th>
                </tr>
              )}
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: 20 }}>加载中...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: 20, color: 'var(--text2)' }}>暂无记录</td></tr>
              ) : view === 'orders' ? (
                items.map((o, idx) => (
                  <tr key={idx}>
                    <td className="mono" style={{ fontWeight: 600 }}>{String(o.order_no || '-')}</td>
                    <td>{String(o.buyer || o.consignee || '-')}</td>
                    <td>{String(o.express_company || '')} {String(o.express_no || '')}</td>
                    <td style={{ fontSize: 12 }}>{String(o.order_time || o.created_time || '')}</td>
                    <td>
                      <button className="btn btn-ghost btn-sm" onClick={() => openOrderDetail(String(o.order_no))}>详情</button>
                    </td>
                  </tr>
                ))
              ) : (
                items.map((r, idx) => {
                  const chg = Number(r.qty_change || 0);
                  return (
                    <tr key={idx}>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{String(r.create_time || '').slice(0, 19)}</td>
                      <td className="mono" style={{ fontSize: 12 }}>{String(r.platform_part_no || '-')}</td>
                      <td style={{ fontWeight: 600 }}>{String(r.model || '-')}</td>
                      <td><span className="badge badge-gray">{String(r.change_type || '')}</span></td>
                      <td className="mono" style={{ fontWeight: 700, color: chg >= 0 ? 'var(--green)' : 'var(--red)' }}>
                        {chg >= 0 ? `+${chg}` : chg}
                      </td>
                      {view === 'finance' && (
                        <td className="mono" style={{ fontSize: 12 }}>
                          ¥{Number(r.unit_cost || 0).toFixed(4)} / ¥{Number(r.subtotal || 0).toFixed(2)}
                        </td>
                      )}
                      <td>{String(r.operator || r.op_username || '-')}</td>
                      <td style={{ fontSize: 12, color: 'var(--text2)' }}>{String(r.remark || '-')}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginTop: 12 }}>
          <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
          <span style={{ fontSize: 12, padding: '4px 8px' }}>第 {page} / {totalPage} 页</span>
          <button className="btn btn-ghost btn-sm" disabled={page >= totalPage} onClick={() => setPage((p) => p + 1)}>下一页</button>
        </div>
      </div>

      {orderDetail && (
        <div className="modal-backdrop" onClick={() => setOrderDetail(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title">订单详情 · {orderDetail.order_no}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
              {orderDetail.items.map((it) => (
                <div key={it.key} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 4 }}>
                  <span style={{ color: 'var(--text2)' }}>{it.label}</span>
                  <span>{it.value || '-'}</span>
                </div>
              ))}
            </div>
            <div className="modal-foot">
              <button className="btn btn-primary" onClick={() => setOrderDetail(null)}>关闭</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
