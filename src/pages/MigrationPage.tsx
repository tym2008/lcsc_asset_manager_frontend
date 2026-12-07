import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Database, Play, RefreshCw } from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface PreviewData {
  current_version: string;
  target_version: string;
  pending: boolean;
  dry: Record<string, unknown>;
  history: Array<Record<string, unknown>>;
}

export const MigrationPage: React.FC = () => {
  const { refreshContext } = useAuth();
  const { toast, confirm } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<PreviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<PreviewData>('migration.preview');
      setData(res);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExecute = async () => {
    const ok = await confirm({
      title: '执行数据库迁移',
      message: `确认将数据库从 ${data?.current_version} 迁移到 ${data?.target_version}？\n系统将在执行前自动备份数据库。`,
      okText: '立即迁移',
      danger: false,
    });
    if (!ok) return;

    setRunning(true);
    try {
      await apiPost('migration.execute', {});
      toast('数据库迁移完成！', 'success');
      await refreshContext();
      navigate('/');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div style={{ maxWidth: 860, margin: '20px auto' }}>
      <div className="card card-pad">
        <div className="page-head">
          <div>
            <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Database size={18} /> 数据库版本迁移
            </div>
            <div className="page-sub">当前库版本：{data?.current_version || '-'} → 目标版本：{data?.target_version || '-'}</div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading}>
              <RefreshCw size={14} /> 刷新
            </button>
            {data?.pending && (
              <button className="btn btn-primary" onClick={handleExecute} disabled={running}>
                <Play size={14} /> {running ? '正在迁移...' : '执行迁移'}
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <p>正在加载迁移预演结果...</p>
        ) : !data?.pending ? (
          <div className="badge badge-green" style={{ padding: '8px 14px' }}>
            当前数据库已是最新版本，无需迁移
          </div>
        ) : (
          <pre
            style={{
              background: 'var(--surface2)',
              padding: 12,
              borderRadius: 6,
              fontSize: 12,
              overflow: 'auto',
              maxHeight: 360,
            }}
          >
            {JSON.stringify(data.dry, null, 2)}
          </pre>
        )}

        {data?.history && data.history.length > 0 && (
          <div style={{ marginTop: 20 }}>
            <div className="form-label" style={{ marginBottom: 8 }}>最近迁移记录</div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>源版本</th>
                    <th>目标版本</th>
                    <th>状态</th>
                    <th>时间</th>
                  </tr>
                </thead>
                <tbody>
                  {data.history.map((h, i) => (
                    <tr key={i}>
                      <td className="mono">{String(h.from_version || '-')}</td>
                      <td className="mono">{String(h.to_version || '-')}</td>
                      <td>{String(h.status || '-')}</td>
                      <td>{String(h.created_at || h.executed_at || '-')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
