import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Download, Plus, XCircle } from 'lucide-react';
import { apiDownload, apiPost } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const ChecklistPage: React.FC = () => {
  const { hasPerm } = useAuth();
  const { toast, confirm } = useToast();

  const [sessions, setSessions] = useState<Array<Record<string, unknown>>>([]);
  const [activeId, setActiveId] = useState<number>(0);
  const [detail, setDetail] = useState<{ session?: Record<string, unknown>; items?: Array<Record<string, unknown>> } | null>(null);
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [newName, setNewName] = useState('');
  const [loading, setLoading] = useState(true);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiPost<{ items: Array<Record<string, unknown>> }>('stock.session_list', { page: 1, per_page: 20 });
      setSessions(res.items || []);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadDetail = useCallback(async (sid: number) => {
    setActiveId(sid);
    try {
      const res = await apiPost<{ session: Record<string, unknown>; items: Array<Record<string, unknown>> }>('stock.session_detail', {
        session_id: sid,
        page: 1,
        per_page: 100,
      });
      setDetail(res);
      const map: Record<number, string> = {};
      (res.items || []).forEach((it) => {
        if (it.counted_qty !== null && it.counted_qty !== undefined) {
          map[Number(it.id)] = String(it.counted_qty);
        }
      });
      setCounts(map);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }, [toast]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiPost<{ session_id?: number }>('stock.session_create', { name: newName.trim() || `盘点单 ${new Date().toLocaleDateString()}` });
      toast('盘点单已创建', 'success');
      setNewName('');
      await loadSessions();
      if (res.session_id) loadDetail(res.session_id);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleSaveCounts = async () => {
    const items = Object.entries(counts)
      .filter(([, val]) => val !== '')
      .map(([id, val]) => ({ item_id: Number(id), counted_qty: Number(val) }));
    if (items.length === 0) {
      toast('请先填写实盘数量', 'warning');
      return;
    }
    try {
      await apiPost('stock.session_count', { session_id: activeId, items: JSON.stringify(items) });
      toast('实盘数量已保存', 'success');
      loadDetail(activeId);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleConfirm = async () => {
    if (!(await confirm({ title: '确认盘点差异', message: '确认应用实盘数量并自动生成库存调整流水？', okText: '应用调整', danger: false }))) return;
    try {
      await apiPost('stock.session_confirm', { session_id: activeId });
      toast('盘点确认完成', 'success');
      loadSessions();
      loadDetail(activeId);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleCancel = async (sid: number) => {
    if (!(await confirm({ title: '取消盘点单', message: '确认作废该盘点单？' }))) return;
    try {
      await apiPost('stock.session_cancel', { session_id: sid });
      toast('盘点单已取消', 'success');
      loadSessions();
      if (activeId === sid) setDetail(null);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card card-pad" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><ClipboardCheck size={18} /> 在线库存盘点</div>
          <div className="page-sub">创建盘点单 → 录入实盘数量 → 一键应用差异调整</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {hasPerm('can_export') && (
            <button className="btn btn-ghost btn-sm" onClick={() => apiDownload('stock.export_checklist', { fallbackFilename: 'checklist.csv' }).catch((e) => toast((e as Error).message, 'error'))}>
              <Download size={13} /> 导出盘点表 CSV
            </button>
          )}
          <form onSubmit={handleCreate} style={{ display: 'flex', gap: 6 }}>
            <input className="input input-sm" style={{ width: 170 }} placeholder="盘点单名称..." value={newName} onChange={(e) => setNewName(e.target.value)} />
            <button className="btn btn-primary btn-sm" type="submit"><Plus size={13} /> 发起盘点</button>
          </form>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <div className="card card-pad">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>盘点单列表</div>
          {loading ? <p>加载中...</p> : sessions.length === 0 ? <p style={{ color: 'var(--text2)' }}>暂无盘点单</p> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {sessions.map((s) => (
                <div
                  key={String(s.id)}
                  onClick={() => loadDetail(Number(s.id))}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    background: activeId === Number(s.id) ? 'var(--accent-dim)' : 'var(--surface2)',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{String(s.name || `#${s.id}`)}</div>
                    <div style={{ fontSize: 11, color: 'var(--text2)' }}>{String(s.created_at || '')}</div>
                  </div>
                  <span className="badge badge-blue">{String(s.status || '')}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card card-pad" style={{ gridColumn: 'span 2' }}>
          {!detail ? (
            <div style={{ color: 'var(--text2)' }}>请选择左侧盘点单开始录数</div>
          ) : (
            <>
              <div className="page-head" style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 700 }}>{String(detail.session?.name || '')} ({String(detail.session?.status || '')})</div>
                {detail.session?.status === 'in_progress' && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btn-primary btn-sm" onClick={handleSaveCounts}>保存实盘</button>
                    {hasPerm('can_batch') && (
                      <button className="btn btn-success btn-sm" onClick={handleConfirm}><CheckCircle2 size={13} /> 应用差异</button>
                    )}
                    <button className="btn btn-danger btn-sm" onClick={() => handleCancel(activeId)}><XCircle size={13} /> 作废</button>
                  </div>
                )}
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>型号</th>
                      <th>库位</th>
                      <th>账面库存</th>
                      <th>实盘数量</th>
                      <th>差异</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detail.items || []).map((it) => {
                      const iid = Number(it.id);
                      const sysQty = Number(it.system_qty ?? 0);
                      const valStr = counts[iid] ?? '';
                      const diff = valStr !== '' ? Number(valStr) - sysQty : null;
                      return (
                        <tr key={iid}>
                          <td style={{ fontWeight: 600 }}>{String(it.model || '-')}</td>
                          <td>{String(it.location || '-')}</td>
                          <td className="mono">{sysQty}</td>
                          <td>
                            <input
                              className="input input-sm mono"
                              style={{ width: 90 }}
                              type="number"
                              disabled={detail.session?.status !== 'in_progress'}
                              value={valStr}
                              onChange={(e) => setCounts((prev) => ({ ...prev, [iid]: e.target.value }))}
                            />
                          </td>
                          <td className="mono" style={{ color: diff === null ? 'var(--text3)' : diff === 0 ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>
                            {diff === null ? '-' : diff > 0 ? `+${diff}` : diff}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
