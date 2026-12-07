import React, { useCallback, useEffect, useState } from 'react';
import { Activity, EyeOff, RefreshCw, Wrench } from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface HealthCheck {
  key: string;
  label: string;
  desc?: string;
  count: number;
  level: string;
  group: string;
  fix?: string;
  fix_label?: string;
  ignored?: boolean;
}

interface HealthSummary {
  total: number;
  score: number;
  level: string;
  checks: HealthCheck[];
  issue_total: number;
  can_edit: boolean;
  can_cost_fix: boolean;
}

export const DataHealthPage: React.FC = () => {
  const { hasPerm } = useAuth();
  const { toast } = useToast();

  const [summary, setSummary] = useState<HealthSummary | null>(null);
  const [showIgnored, setShowIgnored] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detailModal, setDetailModal] = useState<{
    key: string;
    label: string;
    columns: string[];
    labels: Record<string, string>;
    rows: Array<Record<string, unknown>>;
  } | null>(null);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const res = await apiGet<HealthSummary>('health.summary', force ? { refresh: '1' } : undefined);
      setSummary(res);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRefresh = async () => {
    try {
      const res = await apiPost<HealthSummary>('health.refresh', {});
      setSummary(res);
      toast('数据体检完成', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleFix = async (fixAction: string) => {
    try {
      await apiPost('health.fix', { fix: fixAction, limit: 200 });
      toast('修复执行成功', 'success');
      load(true);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleIgnore = async (key: string, on: boolean) => {
    try {
      await apiPost('health.ignore', { key, on: on ? '1' : '0' });
      toast(on ? '已忽略该提示' : '已恢复提醒', 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const openDetail = async (chk: HealthCheck) => {
    try {
      const res = await apiGet<{ columns: string[]; labels: Record<string, string>; rows: Array<Record<string, unknown>> }>('health.detail', {
        key: chk.key,
        page: 1,
        per_page: 50,
      });
      setDetailModal({ key: chk.key, label: chk.label, columns: res.columns || [], labels: res.labels || {}, rows: res.rows || [] });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const checks = (summary?.checks || []).filter((c) => showIgnored || !c.ignored);
  const lvColor = summary?.level === 'ok' ? 'var(--green)' : summary?.level === 'warn' ? 'var(--yellow)' : 'var(--red)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card card-pad" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={18} /> 数据质量中心
          </div>
          <div className="page-sub">检测信息缺失、库存异常、引用完整性并支持一键修复</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            <input type="checkbox" checked={showIgnored} onChange={(e) => setShowIgnored(e.target.checked)} />
            显示已忽略
          </label>
          {hasPerm('can_edit') && (
            <button className="btn btn-primary btn-sm" onClick={handleRefresh}>
              <RefreshCw size={13} /> 重新检测
            </button>
          )}
        </div>
      </div>

      {summary && (
        <div className="stat-grid">
          <div className="stat-card">
            <span className="stat-label">数据健康分</span>
            <span className="stat-value" style={{ color: lvColor }}>{summary.score} / 100</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">物料总规模</span>
            <span className="stat-value">{summary.total}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">累计异常数</span>
            <span className="stat-value" style={{ color: summary.issue_total > 0 ? 'var(--yellow)' : 'var(--green)' }}>{summary.issue_total}</span>
          </div>
        </div>
      )}

      <div className="card card-pad">
        {loading ? (
          <p>正在检测...</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>检测项</th>
                  <th>级别</th>
                  <th>异常数</th>
                  <th>说明</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {checks.map((c) => (
                  <tr key={c.key}>
                    <td style={{ fontWeight: 600 }}>{c.label}</td>
                    <td>
                      <span className={`badge ${c.level === 'must' || c.level === 'bad' ? 'badge-red' : c.level === 'warn' ? 'badge-yellow' : 'badge-gray'}`}>
                        {c.level}
                      </span>
                    </td>
                    <td className="mono" style={{ fontWeight: 700, color: c.count > 0 ? 'var(--red)' : 'var(--green)' }}>{c.count}</td>
                    <td style={{ fontSize: 12, color: 'var(--text2)' }}>{c.desc || '-'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {c.count > 0 && (
                          <button className="btn btn-ghost btn-sm" onClick={() => openDetail(c)}>明细</button>
                        )}
                        {c.count > 0 && c.fix && hasPerm('can_edit') && (
                          <button className="btn btn-primary btn-sm" onClick={() => handleFix(c.fix!)}>
                            <Wrench size={12} /> {c.fix_label || '修复'}
                          </button>
                        )}
                        <button className="btn btn-ghost btn-sm" onClick={() => handleIgnore(c.key, !c.ignored)}>
                          <EyeOff size={12} /> {c.ignored ? '恢复' : '忽略'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detailModal && (
        <div className="modal-backdrop" onClick={() => setDetailModal(null)}>
          <div className="modal-box lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title">{detailModal.label} — 异常明细</div>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    {detailModal.columns.map((col) => <th key={col}>{detailModal.labels[col] || col}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {detailModal.rows.map((r, i) => (
                    <tr key={i}>
                      {detailModal.columns.map((col) => <td key={col}>{String(r[col] ?? '-')}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="modal-foot">
              <button className="btn btn-primary" onClick={() => setDetailModal(null)}>关闭</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
