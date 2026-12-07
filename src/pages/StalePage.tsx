import React, { useCallback, useEffect, useState } from 'react';
import { Check, Download, RotateCcw } from 'lucide-react';
import { apiDownload, apiPost } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const StalePage: React.FC = () => {
  const { hasPerm } = useAuth();
  const { toast } = useToast();

  const [days, setDays] = useState(90);
  const [showProcessed, setShowProcessed] = useState(false);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [total, setTotal] = useState(0);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiPost<{ items: Array<Record<string, unknown>>; total: number }>('stock.stale_list', {
        days,
        show_processed: showProcessed ? '1' : '0',
        q,
        page,
        per_page: 25,
      });
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [days, showProcessed, q, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleMark = async (unmark = false) => {
    if (selectedIds.length === 0) return;
    try {
      await apiPost(unmark ? 'stock.stale_unmark' : 'stock.stale_mark', { part_ids: JSON.stringify(selectedIds) });
      toast(unmark ? '已取消标记' : '已标记呆滞已处理', 'success');
      setSelectedIds([]);
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card card-pad">
        <div className="page-head" style={{ marginBottom: 10 }}>
          <div>
            <div className="page-title">呆滞物料专区</div>
            <div className="page-sub">长期无出库流动的在库物料识别与处理（共 {total} 项）</div>
          </div>
          {hasPerm('can_export') && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => apiDownload('stock.stale_export', { params: { days, show_processed: showProcessed ? '1' : '0', q }, fallbackFilename: 'stale_parts.csv' }).catch((e) => toast((e as Error).message, 'error'))}
            >
              <Download size={13} /> 导出 CSV
            </button>
          )}
        </div>

        <div className="toolbar">
          <select className="select" style={{ width: 150 }} value={days} onChange={(e) => { setDays(Number(e.target.value)); setPage(1); }}>
            <option value={30}>超过 30 天无流动</option>
            <option value={60}>超过 60 天无流动</option>
            <option value={90}>超过 90 天无流动</option>
            <option value={180}>超过 180 天无流动</option>
            <option value={365}>超过 365 天无流动</option>
          </select>
          <input className="input" style={{ maxWidth: 240 }} placeholder="搜索型号 / 库位..." value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <input type="checkbox" checked={showProcessed} onChange={(e) => { setShowProcessed(e.target.checked); setPage(1); }} />
            显示已处理
          </label>
          {selectedIds.length > 0 && hasPerm('can_edit') && (
            <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
              <button className="btn btn-primary btn-sm" onClick={() => handleMark(false)}><Check size={13} /> 标记已处理</button>
              <button className="btn btn-ghost btn-sm" onClick={() => handleMark(true)}><RotateCcw size={13} /> 取消标记</button>
            </div>
          )}
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 34 }}>
                  <input type="checkbox" checked={items.length > 0 && selectedIds.length === items.length} onChange={(e) => setSelectedIds(e.target.checked ? items.map((i) => Number(i.id)) : [])} />
                </th>
                <th>型号</th>
                <th>库存</th>
                <th>呆滞天数</th>
                <th>库位</th>
                <th>备注</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20 }}>加载中...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--text2)' }}>暂无呆滞物料</td></tr>
              ) : (
                items.map((r) => (
                  <tr key={String(r.id)}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(Number(r.id))}
                        onChange={() => setSelectedIds((prev) => prev.includes(Number(r.id)) ? prev.filter((x) => x !== Number(r.id)) : [...prev, Number(r.id)])}
                      />
                    </td>
                    <td style={{ fontWeight: 600 }}>{String(r.model)}</td>
                    <td className="mono">{String(r.stock)}</td>
                    <td className="mono" style={{ color: 'var(--yellow)', fontWeight: 700 }}>{String(r.stale_days ?? '-')} 天</td>
                    <td>{String(r.location || '-')}</td>
                    <td style={{ fontSize: 12, color: 'var(--text2)' }}>{String(r.remark || '-')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
