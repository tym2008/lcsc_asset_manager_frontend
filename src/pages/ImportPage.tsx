import React, { useCallback, useEffect, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { apiDownload, apiGet, apiPost, apiUpload } from '../api/client';
import { useToast } from '../context/ToastContext';

interface ImportOverview {
  platforms: Array<{ id: number; name: string; code: string }>;
  defaultPlat: number;
  importedFiles: Array<Record<string, unknown>>;
  recentErrors: Array<Record<string, unknown>>;
  tplStatus: Record<number, { configured?: boolean; source?: string }>;
}

export const ImportPage: React.FC = () => {
  const { toast, confirm } = useToast();

  const [overview, setOverview] = useState<ImportOverview | null>(null);
  const [platformId, setPlatformId] = useState<number>(0);
  const [batches, setBatches] = useState<Array<Record<string, unknown>>>([]);
  const [stageState, setStageState] = useState<{ batchId?: number; totalRows?: number; progress?: number; running?: boolean }>({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, bl] = await Promise.all([
        apiGet<ImportOverview>('import.overview'),
        apiGet<{ batches?: Array<Record<string, unknown>> }>('import.batch_list'),
      ]);
      setOverview(ov);
      setBatches(bl.batches || ov.importedFiles || []);
      if (!platformId && ov.defaultPlat) {
        setPlatformId(ov.defaultPlat);
      } else if (!platformId && ov.platforms?.length) {
        setPlatformId(ov.platforms[0].id);
      }
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [platformId, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUploadAndImport = async (file: File) => {
    if (!platformId) {
      toast('请先选择平台', 'warning');
      return;
    }
    const fd = new FormData();
    fd.append('file', file);
    fd.append('platform_id', String(platformId));
    setStageState({ running: true, progress: 5 });
    try {
      const staged = await apiUpload<{ batch_id: number; total_rows: number }>('import.stage', fd);
      const batchId = staged.batch_id;
      const total = staged.total_rows || 0;
      setStageState({ batchId, totalRows: total, progress: 15, running: true });

      let done = false;
      let loops = 0;
      while (!done && loops < 200) {
        loops++;
        const chunk = await apiPost<{ done: boolean; processed: number; total: number }>('import.chunk', {
          batch_id: batchId,
          limit: 100,
        });
        const pct = chunk.total > 0 ? Math.min(100, Math.round((chunk.processed / chunk.total) * 100)) : 100;
        setStageState({ batchId, totalRows: chunk.total, progress: pct, running: !chunk.done });
        done = chunk.done;
      }
      toast('数据导入处理完成！', 'success');
      load();
    } catch (e) {
      setStageState({ running: false });
      toast((e as Error).message, 'error');
    }
  };

  const handleRollback = async (batchId: number) => {
    if (!(await confirm({ title: '回退导入批次', message: `确认一键回退批次 #${batchId} 产生的库存与物料变更？` }))) return;
    try {
      await apiPost('import.rollback', { batch_id: batchId });
      toast('批次已回退', 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card card-pad">
        <div className="page-head">
          <div>
            <div className="page-title">订单与对账单导入中心</div>
            <div className="page-sub">支持 CSV / TSV / XLSX / XLS，平台模板自动映射并支持分批导入与一键回退</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <div className="form-field" style={{ minWidth: 220 }}>
            <label className="form-label">采购平台</label>
            <select className="select" value={platformId} onChange={(e) => setPlatformId(Number(e.target.value))}>
              {overview?.platforms.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.code})</option>
              ))}
            </select>
          </div>
          <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
            <Upload size={15} /> 选择文件并开始导入
            <input type="file" accept=".csv,.tsv,.xlsx,.xls" hidden onChange={(e) => e.target.files?.[0] && handleUploadAndImport(e.target.files[0])} />
          </label>
        </div>

        {stageState.running && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 12, marginBottom: 4 }}>正在分批写入库存... ({stageState.progress ?? 0}%)</div>
            <div style={{ height: 8, background: 'var(--surface2)', borderRadius: 4, overflow: 'hidden' }}>
              <div style={{ width: `${stageState.progress ?? 0}%`, height: '100%', background: 'var(--accent)', transition: 'width .2s' }} />
            </div>
          </div>
        )}
      </div>

      <div className="card card-pad">
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>最近导入批次</div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>批次 ID</th>
                <th>文件名</th>
                <th>状态</th>
                <th>成功 / 失败</th>
                <th>时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20 }}>加载中...</td></tr>
              ) : batches.length === 0 ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--text2)' }}>暂无导入记录</td></tr>
              ) : (
                batches.map((b, idx) => {
                  const bid = Number(b.id || b.batch_id || 0);
                  return (
                    <tr key={idx}>
                      <td className="mono">#{bid || '-'}</td>
                      <td style={{ fontWeight: 600 }}>{String(b.filename || b.file_name || '-')}</td>
                      <td><span className="badge badge-blue">{String(b.status || '-')}</span></td>
                      <td className="mono">{String(b.success_rows ?? b.imported_count ?? 0)} / {String(b.error_rows ?? b.failed_count ?? 0)}</td>
                      <td style={{ fontSize: 12 }}>{String(b.created_at || b.import_time || '')}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {bid > 0 && (
                            <>
                              <button
                                className="btn btn-ghost btn-sm"
                                onClick={() => apiDownload('import.errors_export', { params: { batch_id: bid }, fallbackFilename: `import_errors_${bid}.csv` }).catch((e) => toast((e as Error).message, 'error'))}
                              >
                                <Download size={12} /> 失败明细
                              </button>
                              <button className="btn btn-danger btn-sm" onClick={() => handleRollback(bid)}>
                                <RotateCcw size={12} /> 回退
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
