import React, { useCallback, useEffect, useState } from 'react';
import { EyeOff, FileSearch, RefreshCw, Wrench } from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const REASON_LABELS: Record<string, string> = {
  param_missing: '参数缺失',
  negative_stock: '库存为负',
  duplicate: '重复物料',
  no_flow: '长期无流动',
  alt_unconfirmed: '替代料待确认',
};

export const PendingPage: React.FC = () => {
  const { hasPerm } = useAuth();
  const { toast } = useToast();

  const [byReason, setByReason] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sum, list] = await Promise.all([
        apiGet<{ by_reason: Record<string, number> }>('pending.summary'),
        apiGet<{ items: Array<Record<string, unknown>> }>('pending.list', { reason: reason || undefined, page: 1, per_page: 50 }),
      ]);
      setByReason(sum.by_reason || {});
      setItems(list.items || []);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [reason, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleScan = async () => {
    try {
      await apiPost('pending.scan', {});
      toast('异常物料扫描完成', 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleBatch = async (action: 'fix' | 'ignore', ids = selectedIds) => {
    if (ids.length === 0) return;
    try {
      await apiPost(`pending.${action}`, { ids: JSON.stringify(ids) });
      toast(action === 'fix' ? '已修正' : '已忽略', 'success');
      setSelectedIds([]);
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="stat-grid">
        {Object.entries(REASON_LABELS).map(([k, label]) => (
          <div key={k} className={`stat-card clickable ${reason === k ? 'active' : ''}`} onClick={() => setReason((prev) => (prev === k ? '' : k))}>
            <span className="stat-label">{label}</span>
            <span className="stat-value" style={{ color: 'var(--accent)' }}>{byReason[k] ?? 0}</span>
          </div>
        ))}
      </div>

      <div className="card card-pad">
        <div className="toolbar">
          <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
            <FileSearch size={16} /> 待处理异常物料
          </div>
          <button className="btn btn-primary btn-sm" onClick={handleScan}><RefreshCw size={13} /> 扫描异常物料</button>
          <select className="select select-sm" style={{ width: 150 }} value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">全部类型</option>
            {Object.entries(REASON_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {selectedIds.length > 0 && hasPerm('can_edit') && (
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
              <button className="btn btn-success btn-sm" onClick={() => handleBatch('fix')}><Wrench size={13} /> 批量修正</button>
              <button className="btn btn-ghost btn-sm" onClick={() => handleBatch('ignore')}><EyeOff size={13} /> 批量忽略</button>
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
                <th>物料型号</th>
                <th>品牌 / 封装</th>
                <th>库存</th>
                <th>异常类型</th>
                <th>详情</th>
                <th>发现时间</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20 }}>加载中...</td></tr>
              ) : items.length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text2)' }}>暂无待处理物料</td></tr>
              ) : (
                items.map((it) => (
                  <tr key={String(it.id)}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(Number(it.id))}
                        onChange={() => setSelectedIds((prev) => prev.includes(Number(it.id)) ? prev.filter((x) => x !== Number(it.id)) : [...prev, Number(it.id)])}
                      />
                    </td>
                    <td style={{ fontWeight: 600 }}>{String(it.model || '-')}</td>
                    <td>{String(it.brand || '-')} / {String(it.package || '-')}</td>
                    <td className="mono">{String(it.stock ?? 0)}</td>
                    <td><span className="badge badge-yellow">{REASON_LABELS[String(it.reason)] || String(it.reason)}</span></td>
                    <td style={{ fontSize: 12, color: 'var(--text2)' }}>{String(it.detail || '-')}</td>
                    <td style={{ fontSize: 12 }}>{String(it.created_at || '')}</td>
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
