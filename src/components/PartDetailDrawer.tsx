import React, { useCallback, useEffect, useState } from 'react';
import { Copy, FileText, Link2, Plus, Trash2, Upload, X } from 'lucide-react';
import { apiAssetUrl, apiGet, apiPost, apiThumbUrl, apiUpload } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatPartCode } from '../utils/scanDecoder';

interface PartDetailPayload {
  id: number;
  part: Record<string, unknown>;
  platType: string;
  altParts: Array<Record<string, unknown>>;
  cats: Array<{ id: number; name: string }>;
  prices: Array<Record<string, unknown>>;
  logs: Array<Record<string, unknown>>;
  totalAsset: number;
  latestCost: number;
  globalThr: number;
  typeLabel: string;
  canViewCost: boolean;
  boms: Array<{ project_id: number; project_name: string; qty: number }>;
  traceLogs: Array<Record<string, unknown>>;
  attachments: Array<Record<string, unknown>>;
}

export const PartDetailDrawer: React.FC<{
  partId: number | null;
  onClose: () => void;
  onChanged: () => void;
}> = ({ partId, onClose, onChanged }) => {
  const auth = useAuth();
  const { toast, confirm } = useToast();

  const [detail, setDetail] = useState<PartDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);

  // Alternative binding search
  const [altQ, setAltQ] = useState('');
  const [altResults, setAltResults] = useState<Array<Record<string, unknown>>>([]);

  // Manual purchase record
  const [purchPrice, setPurchPrice] = useState('');
  const [purchQty, setPurchQty] = useState('');
  const [purchOrder, setPurchOrder] = useState('');

  const load = useCallback(async () => {
    if (!partId) return;
    setLoading(true);
    try {
      const res = await apiGet<PartDetailPayload>('detail.detail', { id: partId });
      setDetail(res);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [partId, toast]);

  useEffect(() => {
    if (partId) load();
    else setDetail(null);
  }, [partId, load]);

  if (!partId) return null;

  const canEdit = auth.hasPerm('can_edit');

  const handleUpload = async (kind: 'image' | 'pdf', file: File) => {
    const fd = new FormData();
    fd.append('part_id', String(partId));
    fd.append('kind', kind);
    fd.append('file', file);
    try {
      await apiUpload('asset.upload_attachment', fd);
      toast(kind === 'pdf' ? '手册上传成功' : '图片上传成功', 'success');
      load();
      onChanged();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleDeleteAtt = async (attId: number) => {
    if (!(await confirm({ message: '确认删除该附件？', okText: '删除' }))) return;
    try {
      await apiPost('asset.delete_attachment', { id: attId });
      toast('附件已删除', 'success');
      load();
      onChanged();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleSearchAlt = async () => {
    if (!altQ.trim()) return;
    try {
      const res = await apiGet<{ items: Array<Record<string, unknown>> }>('parts.search_paged', { q: altQ.trim(), page: 1 });
      setAltResults((res.items || []).filter((r) => Number(r.id) !== partId));
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleBindAlt = async (targetId: number) => {
    try {
      await apiPost('alt.bind', { source_id: partId, target_id: targetId });
      toast('替代料已双向绑定', 'success');
      setAltQ('');
      setAltResults([]);
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleUnbindAlt = async (targetId: number) => {
    try {
      await apiPost('alt.unbind', { source_id: partId, target_id: targetId });
      toast('已解除替代料绑定', 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleDuplicate = async () => {
    try {
      await apiPost('asset.duplicate_part', { part_id: partId });
      toast('物料已复制（初始库存为 0）', 'success');
      onChanged();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleAddPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('asset.add_purchase', {
        part_id: partId,
        unit_price: purchPrice,
        qty: purchQty,
        order_no: purchOrder,
      });
      toast('采购记录已添加', 'success');
      setPurchPrice('');
      setPurchQty('');
      setPurchOrder('');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const p = detail?.part || {};
  const images = (detail?.attachments || []).filter((a) => a.filetype !== 'pdf');
  const pdfs = (detail?.attachments || []).filter((a) => a.filetype === 'pdf');

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 12, borderBottom: '1px solid var(--border)', marginBottom: 16 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 17, fontWeight: 700 }}>{String(p.model || '加载中...')}</span>
              {Boolean(p.internal_id) && (
                <span className="badge badge-blue mono">{formatPartCode(Number(p.internal_id))}</span>
              )}
              {detail?.typeLabel && <span className="badge badge-gray">{detail.typeLabel}</span>}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>{String(p.product_name || '')}</div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {canEdit && detail && (
              <button className="btn btn-ghost btn-sm" onClick={handleDuplicate} title="复制此物料">
                <Copy size={14} /> 复制
              </button>
            )}
            <button className="btn btn-ghost btn-sm" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        {loading || !detail ? (
          <p>正在加载物料详情...</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Key Metrics */}
            <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
              <div className="stat-card">
                <span className="stat-label">良品库存</span>
                <span className="stat-value" style={{ color: 'var(--accent)' }}>{String(p.stock ?? 0)}</span>
              </div>
              <div className="stat-card">
                <span className="stat-label">不良品</span>
                <span className="stat-value" style={{ color: 'var(--purple)' }}>{String(p.damaged ?? 0)}</span>
              </div>
              <div className="stat-card">
                <span className="stat-label">库位</span>
                <span style={{ fontWeight: 600, fontSize: 14 }}>{String(p.location || '未设置')}</span>
              </div>
              {detail.canViewCost && (
                <div className="stat-card">
                  <span className="stat-label">均价 / 总值</span>
                  <span className="mono" style={{ fontWeight: 700, fontSize: 14 }}>
                    ¥{Number(p.avg_cost || 0).toFixed(4)} / ¥{Number(detail.totalAsset || 0).toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            {/* Metadata */}
            <div className="card card-pad" style={{ fontSize: 12, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div><span style={{ color: 'var(--text2)' }}>平台：</span>{String(p.platform_name || '-')}</div>
              <div><span style={{ color: 'var(--text2)' }}>商品编号：</span><span className="mono">{String(p.platform_part_no || '-')}</span></div>
              <div><span style={{ color: 'var(--text2)' }}>客户编号：</span><span className="mono">{String(p.customer_part_no || '-')}</span></div>
              <div><span style={{ color: 'var(--text2)' }}>品牌：</span>{String(p.brand || '-')}</div>
              <div><span style={{ color: 'var(--text2)' }}>封装：</span>{String(p.package || '-')}</div>
              <div><span style={{ color: 'var(--text2)' }}>类型：</span>{String(p.product_type || '-')}</div>
              <div style={{ gridColumn: '1 / -1' }}>
                <span style={{ color: 'var(--text2)' }}>分类：</span>
                {detail.cats.length ? detail.cats.map((c) => c.name).join('、') : '未分类'}
              </div>
              {Boolean(p.parameters_text) && (
                <div style={{ gridColumn: '1 / -1' }}><span style={{ color: 'var(--text2)' }}>参数：</span>{String(p.parameters_text)}</div>
              )}
              {Boolean(p.remark) && (
                <div style={{ gridColumn: '1 / -1' }}><span style={{ color: 'var(--text2)' }}>备注：</span>{String(p.remark)}</div>
              )}
            </div>

            {/* Attachments */}
            <div className="card card-pad">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>图片与数据手册</div>
                {canEdit && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>
                      <Upload size={13} /> 上传图片
                      <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && handleUpload('image', e.target.files[0])} />
                    </label>
                    <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>
                      <FileText size={13} /> 上传 PDF
                      <input type="file" accept=".pdf" hidden onChange={(e) => e.target.files?.[0] && handleUpload('pdf', e.target.files[0])} />
                    </label>
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {images.map((img) => (
                  <div key={String(img.id)} style={{ position: 'relative', border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
                    <a href={apiAssetUrl(String(img.filepath))} target="_blank" rel="noreferrer">
                      <img src={apiThumbUrl(String(img.filepath), 160)} alt={String(img.filename)} style={{ width: 72, height: 72, objectFit: 'cover', display: 'block' }} />
                    </a>
                    {canEdit && (
                      <button
                        onClick={() => handleDeleteAtt(Number(img.id))}
                        style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(0,0,0,.6)', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', padding: 2 }}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                ))}
                {pdfs.map((pdf) => (
                  <div key={String(pdf.id)} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', border: '1px solid var(--border)', borderRadius: 6, fontSize: 12 }}>
                    <FileText size={14} color="var(--red)" />
                    <a href={apiAssetUrl(String(pdf.filepath))} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>
                      {String(pdf.filename)}
                    </a>
                    {canEdit && (
                      <button className="btn btn-ghost btn-sm" style={{ padding: 2 }} onClick={() => handleDeleteAtt(Number(pdf.id))}>
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))}
                {images.length === 0 && pdfs.length === 0 && (
                  <div style={{ fontSize: 12, color: 'var(--text3)' }}>暂无附件</div>
                )}
              </div>
            </div>

            {/* Alternatives */}
            <div className="card card-pad">
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>替代料关联 ({detail.altParts.length})</div>
              {canEdit && (
                <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                  <input className="input input-sm" placeholder="搜索型号/编号绑定替代料..." value={altQ} onChange={(e) => setAltQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSearchAlt()} />
                  <button className="btn btn-ghost btn-sm" onClick={handleSearchAlt}>查找</button>
                </div>
              )}
              {altResults.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 10, padding: 8, background: 'var(--surface2)', borderRadius: 6 }}>
                  {altResults.map((r) => (
                    <div key={String(r.id)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                      <span>{String(r.model)} ({String(r.package || '-')}, 库存:{String(r.stock)})</span>
                      <button className="btn btn-primary btn-sm" onClick={() => handleBindAlt(Number(r.id))}>
                        <Link2 size={12} /> 绑定
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {detail.altParts.map((a) => (
                <div key={String(a.id)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                  <span>{String(a.model)} · {String(a.package || '-')} · 库存 <strong className="mono">{String(a.stock)}</strong></span>
                  {canEdit && (
                    <button className="btn btn-danger btn-sm" onClick={() => handleUnbindAlt(Number(a.id))}>解绑</button>
                  )}
                </div>
              ))}
            </div>

            {/* Price history + manual purchase */}
            {detail.canViewCost && (
              <div className="card card-pad">
                <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>采购价格记录 ({detail.prices.length})</div>
                {canEdit && (
                  <form onSubmit={handleAddPurchase} style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                    <input className="input input-sm" style={{ width: 95 }} type="number" step="0.0001" placeholder="单价" value={purchPrice} onChange={(e) => setPurchPrice(e.target.value)} required />
                    <input className="input input-sm" style={{ width: 80 }} type="number" placeholder="数量" value={purchQty} onChange={(e) => setPurchQty(e.target.value)} required />
                    <input className="input input-sm" style={{ flex: 1, minWidth: 110 }} placeholder="订单号(可选)" value={purchOrder} onChange={(e) => setPurchOrder(e.target.value)} />
                    <button className="btn btn-primary btn-sm" type="submit"><Plus size={13} /> 记一笔</button>
                  </form>
                )}
                {detail.prices.slice(0, 6).map((pr, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                    <span className="mono">¥{Number(pr.unit_price || 0).toFixed(4)} × {String(pr.qty)}</span>
                    <span style={{ color: 'var(--text2)' }}>{String(pr.order_time || pr.import_time || '').slice(0, 10)}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Recent Stock Logs & BOMs */}
            <div className="card card-pad">
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>近期流水 ({detail.logs.length}) · BOM 关联 ({detail.boms.length})</div>
              {detail.boms.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {detail.boms.map((b) => (
                    <span key={b.project_id} className="badge badge-purple">{b.project_name} (×{b.qty})</span>
                  ))}
                </div>
              )}
              {detail.logs.slice(0, 8).map((l, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                  <span>{String(l.change_type)} ({String(l.remark || '-')})</span>
                  <span className="mono" style={{ color: Number(l.qty_change) >= 0 ? 'var(--green)' : 'var(--red)' }}>
                    {Number(l.qty_change) >= 0 ? `+${String(l.qty_change ?? 0)}` : String(l.qty_change ?? 0)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
