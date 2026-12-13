import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, CloudDownload, Copy, Download, Edit2, Eye, Plus, Printer, ReceiptText, Search, Trash2 } from 'lucide-react';
import { apiDownload, apiGet, apiPost, apiThumbUrl } from '../api/client';
import { LabelPrintModal } from '../components/LabelPrintModal';
import { PartDetailDrawer } from '../components/PartDetailDrawer';
import { ReceiptPrintModal } from '../components/ReceiptPrintModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { LabelDataItem } from '../sdk/labelTemplates';
import type { ReceiptOrderData } from '../sdk/receiptTemplates';
import { formatPartCode } from '../utils/scanDecoder';

interface PartRow {
  id: number;
  internal_id?: number;
  platform_id: number;
  platform_name?: string;
  platform_part_no: string;
  customer_part_no: string;
  model: string;
  product_name: string;
  product_type: string;
  package: string;
  brand: string;
  stock: number;
  damaged: number;
  location: string;
  location_id?: number;
  low_stock_threshold: number;
  remark: string;
  avg_cost?: number;
  status: string;
  thumb_path?: string;
}

interface BootstrapMeta {
  stats: { total: number; total_stock: number; low_count: number; zero_count: number; total_damaged: number; negative_count?: number };
  allCats: Array<{ id: number; name: string; parent_id?: number; cnt?: number }>;
  allPlats: Array<{ id: number; name: string; code: string }>;
  allLocs: Array<string>;
  globalThr: number;
  showImages: boolean;
}

export const PartsPage: React.FC = () => {
  const { hasPerm, hasFeature, canViewCost } = useAuth();
  const { toast, confirm } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [meta, setMeta] = useState<BootstrapMeta | null>(null);
  const [rows, setRows] = useState<PartRow[]>([]);
  const [catMap, setCatMap] = useState<Record<number, string[]>>({});
  const [total, setTotal] = useState(0);
  const [totalPage, setTotalPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState(searchParams.get('q') || '');
  const [filter, setFilter] = useState(searchParams.get('filter') || '');
  const [catId, setCatId] = useState(searchParams.get('cat') || '');
  const [platId, setPlatId] = useState(searchParams.get('plat') || '');
  const [page, setPage] = useState(Number(searchParams.get('page') || '1') || 1);
  const [perPage, setPerPage] = useState(25);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [detailId, setDetailId] = useState<number | null>(null);

  // Create/Edit Modal
  const [editModal, setEditModal] = useState<{ open: boolean; data: Record<string, string | number> }>({
    open: false,
    data: {},
  });
  const [lcscLooking, setLcscLooking] = useState(false);

  // Stock Change Modal
  const [stockModal, setStockModal] = useState<{
    open: boolean;
    part?: PartRow;
    type: string;
    qty: string;
    unit_cost: string;
    is_sample: boolean;
    remark: string;
  }>({ open: false, type: 'manual_in', qty: '1', unit_cost: '', is_sample: false, remark: '' });

  // Batch Modal
  const [batchModal, setBatchModal] = useState<{ open: boolean; mode: 'in' | 'cat' | 'loc' | 'remark' | 'threshold'; value: string; qty: string; cost: string }>({
    open: false,
    mode: 'in',
    value: '',
    qty: '1',
    cost: '0',
  });

  // Pre-checkout Label Print Modal for manual_out
  const [manualOutPrint, setManualOutPrint] = useState<{
    open: boolean;
    items: LabelDataItem[];
    payload: Record<string, string | number> | null;
  }>({ open: false, items: [], payload: null });

  // Pre-checkout Receipt Print Modal for manual_out
  const [manualOutReceipt, setManualOutReceipt] = useState<{
    open: boolean;
    order: ReceiptOrderData | null;
    payload: Record<string, string | number> | null;
  }>({ open: false, order: null, payload: null });

  const loadBootstrap = useCallback(async () => {
    try {
      const b = await apiGet<BootstrapMeta>('parts.bootstrap');
      setMeta(b);
    } catch {
      // fallback handled by loadList
    }
  }, []);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<{
        list: PartRow[];
        total: number;
        page: number;
        total_page: number;
        cat_map: Record<number, string[]>;
      }>('parts.list', {
        q: q.trim(),
        filter,
        cat: catId,
        plat: platId,
        page,
        per_page: perPage,
      });
      setRows(res.list || []);
      setTotal(res.total || 0);
      setTotalPage(res.total_page || 1);
      setCatMap(res.cat_map || {});
      const st = await apiGet<BootstrapMeta['stats']>('parts.stats');
      setMeta((prev) => (prev ? { ...prev, stats: st } : prev));
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [q, filter, catId, platId, page, perPage, toast]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const applyFilter = (f: string) => {
    setFilter(f);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (f) next.set('filter', f);
    else next.delete('filter');
    setSearchParams(next);
  };

  const toggleSelectAll = (checked: boolean) => {
    setSelectedIds(checked ? rows.map((r) => r.id) : []);
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openCreateModal = () => {
    setEditModal({
      open: true,
      data: {
        id: 0,
        platform_id: meta?.allPlats[0]?.id || 1,
        platform_part_no: '',
        customer_part_no: '',
        model: '',
        product_name: '',
        product_type: '',
        package: '',
        brand: '',
        stock: 0,
        location: '',
        low_stock_threshold: 0,
        remark: '',
      },
    });
  };

  const openEditModal = async (id: number) => {
    try {
      const d = await apiGet<Record<string, unknown>>('parts.edit_detail', { part_id: id });
      const p = (d.part as Record<string, unknown>) || d;
      setEditModal({
        open: true,
        data: {
          id,
          platform_id: Number(p.platform_id || 1),
          platform_part_no: String(p.platform_part_no || ''),
          customer_part_no: String(p.customer_part_no || ''),
          model: String(p.model || ''),
          product_name: String(p.product_name || ''),
          product_type: String(p.product_type || ''),
          package: String(p.package || ''),
          brand: String(p.brand || ''),
          location: String(p.location || ''),
          low_stock_threshold: Number(p.low_stock_threshold || 0),
          remark: String(p.remark || ''),
        },
      });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleLookupLcsc = async (rawCode?: string) => {
    const query = (rawCode ?? String(editModal.data.platform_part_no || editModal.data.model || '')).trim();
    if (!query) {
      toast('请先输入立创 C 编号（如 C2927280）或型号', 'warning');
      return;
    }
    setLcscLooking(true);
    try {
      const info = await apiGet<{
        found: boolean;
        platform_part_no?: string;
        model?: string;
        product_name?: string;
        package?: string;
        brand?: string;
        product_type?: string;
        datasheet?: string;
        parameters?: string;
        reason?: string;
      }>('parts.lcsc_lookup', { code: query });
      if (!info.found) {
        toast(info.reason || '未查询到该立创物料参数', 'warning');
        return;
      }
      setEditModal((prev) => ({
        ...prev,
        data: {
          ...prev.data,
          platform_part_no: info.platform_part_no || prev.data.platform_part_no || '',
          model: info.model || prev.data.model || '',
          product_name: info.product_name || prev.data.product_name || '',
          package: info.package || prev.data.package || '',
          brand: info.brand || prev.data.brand || '',
          product_type: info.product_type || prev.data.product_type || '',
          datasheet: info.datasheet || prev.data.datasheet || '',
          parameters: info.parameters || prev.data.parameters || '',
        },
      }));
      toast(`已自动填充立创参数：${info.model || info.platform_part_no}`, 'success');
    } catch (e) {
      toast((e as Error).message, 'warning');
    } finally {
      setLcscLooking(false);
    }
  };

  const handleSavePart = async (e: React.FormEvent) => {
    e.preventDefault();
    const isEdit = Number(editModal.data.id || 0) > 0;
    try {
      await apiPost(isEdit ? 'parts.update' : 'parts.create', editModal.data);
      toast(isEdit ? '物料更新成功' : '物料添加成功', 'success');
      setEditModal({ open: false, data: {} });
      loadList();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleDeletePart = async (r: PartRow) => {
    if (!(await confirm({ title: '删除物料', message: `确认软删除物料「${r.model}」？` }))) return;
    try {
      await apiPost('parts.delete', { id: r.id });
      toast('删除成功', 'success');
      loadList();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModal.part) return;
    const part = stockModal.part;
    const outQty = Number(stockModal.qty || 0);
    const payload = {
      id: part.id,
      part_id: part.id,
      change_type: stockModal.type,
      qty: stockModal.qty,
      unit_cost: stockModal.unit_cost || '0',
      is_sample: stockModal.is_sample ? '1' : '0',
      remark: stockModal.remark,
    };

    // 手动出库先弹出标签打印窗口，打印后下一步再确认出库
    if (stockModal.type === 'manual_out') {
      if (outQty <= 0) {
        toast('出库数量必须大于 0', 'warning');
        return;
      }
      const cats = catMap[part.id] || [];
      const catText = part.product_type || cats.join(' / ');
      const labelItem: LabelDataItem = {
        id: part.id,
        internalId: part.internal_id,
        partCode: formatPartCode(part.internal_id),
        model: part.model,
        productName: part.product_name || part.model,
        partNo: part.platform_part_no || part.customer_part_no || '',
        category: catText,
        packageName: part.package || '',
        brand: part.brand || '',
        qty: outQty,
        stock: part.stock,
        location: part.location || '',
        remark: stockModal.remark || '',
        mode: 'out',
        copies: 1,
      };
      setStockModal({ ...stockModal, open: false });
      setManualOutPrint({ open: true, items: [labelItem], payload });
      return;
    }

    try {
      await apiPost('stock.change', payload);
      toast('库存操作成功', 'success');
      setStockModal({ ...stockModal, open: false });
      loadList();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const confirmManualOutCheckout = async () => {
    if (!manualOutPrint.payload) return;
    await apiPost('stock.change', manualOutPrint.payload);
    toast('手动出库成功', 'success');
    setManualOutPrint({ open: false, items: [], payload: null });
    loadList();
  };

  const openManualOutReceiptModal = () => {
    if (!stockModal.part) return;
    const part = stockModal.part;
    const outQty = Number(stockModal.qty || 0);
    if (outQty <= 0) {
      toast('出库数量必须大于 0', 'warning');
      return;
    }
    const payload = {
      id: part.id,
      part_id: part.id,
      change_type: stockModal.type,
      qty: stockModal.qty,
      unit_cost: stockModal.unit_cost || '0',
      is_sample: stockModal.is_sample ? '1' : '0',
      remark: stockModal.remark,
    };
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const order: ReceiptOrderData = {
      orderNo: `MAN-${nowStr.replace(/[-: ]/g, '').slice(0, 14)}`,
      sourceLabel: '手动出库',
      createdTime: nowStr,
      remark: stockModal.remark || '',
      items: [
        {
          partId: part.id,
          model: part.model,
          productName: part.product_name || part.model,
          partNo: part.platform_part_no || part.customer_part_no || '',
          packageName: part.package || '',
          brand: part.brand || '',
          location: part.location || '',
          qty: outQty,
          stockAfter: Math.max(0, Number(part.stock || 0) - outQty),
          remark: stockModal.remark || '',
        },
      ],
    };
    setStockModal({ ...stockModal, open: false });
    setManualOutReceipt({ open: true, order, payload });
  };

  const confirmManualOutReceiptCheckout = async () => {
    if (!manualOutReceipt.payload) return;
    await apiPost('stock.change', manualOutReceipt.payload);
    toast('手动出库成功', 'success');
    setManualOutReceipt({ open: false, order: null, payload: null });
    loadList();
  };

  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;
    try {
      if (batchModal.mode === 'in') {
        await apiPost('stock.batch_in', { ids: selectedIds, qty: batchModal.qty, unit_cost: batchModal.cost });
      } else if (batchModal.mode === 'cat') {
        await apiPost('parts.batch_set_category', { ids: selectedIds, new_category: batchModal.value });
      } else if (batchModal.mode === 'loc') {
        await apiPost('parts.batch_set_location', { ids: selectedIds, location: batchModal.value });
      } else if (batchModal.mode === 'remark') {
        await apiPost('parts.batch_set_remark', { ids: selectedIds, remark: batchModal.value });
      } else if (batchModal.mode === 'threshold') {
        await apiPost('stock.batch_set_threshold', { ids: selectedIds, threshold: batchModal.value });
      }
      toast('批量操作成功', 'success');
      setBatchModal({ ...batchModal, open: false });
      setSelectedIds([]);
      loadList();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!(await confirm({ title: '批量删除', message: `确认删除选中的 ${selectedIds.length} 个物料？` }))) return;
    try {
      await apiPost('parts.batch_delete', { ids: selectedIds });
      toast('批量删除成功', 'success');
      setSelectedIds([]);
      loadList();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleExportSelected = async () => {
    try {
      await apiDownload('system.export_download', {
        method: 'POST',
        params: { type: canViewCost() ? 'csv' : 'csv_simple' },
        body: { ids: selectedIds },
        fallbackFilename: 'inventory.csv',
      });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const canEdit = hasPerm('can_edit');
  const canDelete = hasPerm('can_delete');
  const canBatch = hasPerm('can_batch');
  const canPrint = hasFeature('print_label') && hasPerm('can_print');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Stats filter bar */}
      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
        {[
          { key: '', label: '全部物料', val: meta?.stats.total ?? total, color: 'var(--accent)' },
          { key: 'low', label: '库存不足', val: meta?.stats.low_count ?? 0, color: 'var(--yellow)' },
          { key: 'zero', label: '零库存', val: meta?.stats.zero_count ?? 0, color: 'var(--red)' },
          { key: 'damaged', label: '不良品', val: meta?.stats.total_damaged ?? 0, color: 'var(--purple)' },
          { key: 'negative', label: '负库存', val: meta?.stats.negative_count ?? 0, color: 'var(--text2)' },
        ].map((s) => (
          <div key={s.key} className={`stat-card clickable ${filter === s.key ? 'active' : ''}`} onClick={() => applyFilter(s.key)}>
            <span className="stat-label">{s.label}</span>
            <span className="stat-value" style={{ color: s.color }}>{s.val}</span>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="card card-pad" style={{ padding: '12px 14px' }}>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text3)' }} />
            <input
              className="input"
              style={{ paddingLeft: 32 }}
              placeholder="搜索型号 / 编号 / 封装 / 参数..."
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
            />
          </div>
          <select className="select" style={{ width: 150 }} value={catId} onChange={(e) => { setCatId(e.target.value); setPage(1); }}>
            <option value="">全部分类</option>
            <option value="-1">未分类</option>
            {meta?.allCats.map((c) => (
              <option key={c.id} value={String(c.id)}>{c.name} ({c.cnt ?? 0})</option>
            ))}
          </select>
          <select className="select" style={{ width: 130 }} value={platId} onChange={(e) => { setPlatId(e.target.value); setPage(1); }}>
            <option value="">全部平台</option>
            {meta?.allPlats.map((pl) => (
              <option key={pl.id} value={String(pl.id)}>{pl.name}</option>
            ))}
          </select>
          {canEdit && (
            <button className="btn btn-primary" onClick={openCreateModal}>
              <Plus size={15} /> 添加物料
            </button>
          )}
          {hasPerm('can_export') && (
            <button className="btn btn-ghost" onClick={handleExportSelected}>
              <Download size={15} /> 导出 CSV
            </button>
          )}
        </div>

        {/* Batch action bar */}
        {selectedIds.length > 0 && canBatch && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <span className="badge badge-blue">已选 {selectedIds.length} 项</span>
            {canEdit && (
              <>
                <button className="btn btn-ghost btn-sm" onClick={() => setBatchModal({ open: true, mode: 'in', value: '', qty: '1', cost: '0' })}>批量入库</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setBatchModal({ open: true, mode: 'cat', value: '', qty: '1', cost: '0' })}>设分类</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setBatchModal({ open: true, mode: 'loc', value: '', qty: '1', cost: '0' })}>设库位</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setBatchModal({ open: true, mode: 'threshold', value: '10', qty: '1', cost: '0' })}>设阈值</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setBatchModal({ open: true, mode: 'remark', value: '', qty: '1', cost: '0' })}>设备注</button>
              </>
            )}
            {canPrint && (
              <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/print?ids=${selectedIds.join(',')}`)}>
                <Printer size={13} /> 打印标签
              </button>
            )}
            {canDelete && (
              <button className="btn btn-danger btn-sm" onClick={handleBatchDelete}>批量删除</button>
            )}
          </div>
        )}
      </div>

      {/* Data Table */}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: 34 }}>
                <input type="checkbox" checked={rows.length > 0 && selectedIds.length === rows.length} onChange={(e) => toggleSelectAll(e.target.checked)} />
              </th>
              {meta?.showImages && <th>图片</th>}
              <th>内部码 / 编号</th>
              <th>型号 / 名称</th>
              <th>封装</th>
              <th>分类</th>
              <th>品牌</th>
              <th>库存</th>
              <th>库位</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={10} style={{ textAlign: 'center', padding: 24 }}>加载中...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={10} style={{ textAlign: 'center', padding: 24, color: 'var(--text2)' }}>暂无符合条件的物料</td></tr>
            ) : (
              rows.map((r) => {
                const thr = r.low_stock_threshold > 0 ? r.low_stock_threshold : (meta?.globalThr || 10);
                const stockColor = r.stock <= 0 ? 'var(--red)' : r.stock < thr ? 'var(--yellow)' : 'var(--green)';
                const cats = catMap[r.id] || [];
                return (
                  <tr key={r.id} className={selectedIds.includes(r.id) ? 'selected' : ''}>
                    <td>
                      <input type="checkbox" checked={selectedIds.includes(r.id)} onChange={() => toggleSelect(r.id)} />
                    </td>
                    {meta?.showImages && (
                      <td>
                        {r.thumb_path ? (
                          <img src={apiThumbUrl(r.thumb_path, 80)} alt="" style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 4 }} />
                        ) : (
                          <span style={{ color: 'var(--text3)', fontSize: 11 }}>-</span>
                        )}
                      </td>
                    )}
                    <td>
                      <div className="mono" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>
                        {formatPartCode(r.internal_id)}
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text2)' }}>
                        {r.platform_part_no || r.customer_part_no || '-'}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, cursor: 'pointer', color: 'var(--text)' }} onClick={() => setDetailId(r.id)}>
                        {r.model}
                      </div>
                      {r.product_name && <div style={{ fontSize: 11, color: 'var(--text2)' }}>{r.product_name}</div>}
                    </td>
                    <td>{r.package || '-'}</td>
                    <td>
                      {cats.length ? cats.map((c, i) => <span key={i} className="badge badge-gray" style={{ marginRight: 4 }}>{c}</span>) : '-'}
                    </td>
                    <td>{r.brand || '-'}</td>
                    <td>
                      <span className="mono" style={{ fontWeight: 700, color: stockColor }}>{r.stock}</span>
                      {r.damaged > 0 && <span style={{ fontSize: 11, color: 'var(--purple)', marginLeft: 4 }}>(损:{r.damaged})</span>}
                    </td>
                    <td>{r.location || '-'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => setDetailId(r.id)} title="详情">
                          <Eye size={13} />
                        </button>
                        {canEdit && (
                          <>
                            <button className="btn btn-ghost btn-sm" style={{ color: 'var(--green)' }} onClick={() => setStockModal({ open: true, part: r, type: 'manual_in', qty: '1', unit_cost: '', is_sample: false, remark: '' })} title="入库">
                              <ArrowDownLeft size={13} />
                            </button>
                            <button className="btn btn-ghost btn-sm" style={{ color: 'var(--red)' }} onClick={() => setStockModal({ open: true, part: r, type: 'manual_out', qty: '1', unit_cost: '', is_sample: false, remark: '' })} title="出库">
                              <ArrowUpRight size={13} />
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => openEditModal(r.id)} title="编辑">
                              <Edit2 size={13} />
                            </button>
                          </>
                        )}
                        {canPrint && (
                          <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/print?ids=${r.id}`)} title="打印标签">
                            <Printer size={13} />
                          </button>
                        )}
                        {canDelete && (
                          <button className="btn btn-danger btn-sm" onClick={() => handleDeletePart(r)} title="删除">
                            <Trash2 size={13} />
                          </button>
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

      {/* Pagination */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text2)' }}>
        <span>共 {total} 条记录 · 第 {page} / {totalPage} 页</span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <select className="select select-sm" style={{ width: 85 }} value={perPage} onChange={(e) => { setPerPage(Number(e.target.value)); setPage(1); }}>
            <option value={15}>15条/页</option>
            <option value={25}>25条/页</option>
            <option value={50}>50条/页</option>
          </select>
          <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
          <button className="btn btn-ghost btn-sm" disabled={page >= totalPage} onClick={() => setPage((p) => p + 1)}>下一页</button>
        </div>
      </div>

      {/* Detail Drawer */}
      <PartDetailDrawer partId={detailId} onClose={() => setDetailId(null)} onChanged={loadList} />

      {/* Create / Edit Modal */}
      {editModal.open && (
        <div className="modal-backdrop" onClick={() => setEditModal({ open: false, data: {} })}>
          <div className="modal-box lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title">{Number(editModal.data.id) > 0 ? '编辑物料' : '添加物料'}</div>
            </div>
            <form onSubmit={handleSavePart} className="form-grid">
              <div className="form-field">
                <label className="form-label">平台</label>
                <select className="select" value={String(editModal.data.platform_id || '')} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, platform_id: Number(e.target.value) } })}>
                  {meta?.allPlats.map((pl) => <option key={pl.id} value={pl.id}>{pl.name}</option>)}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">型号 *</label>
                <input className="input" required value={String(editModal.data.model || '')} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, model: e.target.value } })} />
              </div>
              <div className="form-field">
                <label className="form-label">商品编号（立创 C 编号可自动抓取）</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="input mono"
                    value={String(editModal.data.platform_part_no || '')}
                    onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, platform_part_no: e.target.value } })}
                    onBlur={(e) => {
                      const val = e.target.value.trim();
                      if (/^C\d{4,}$/i.test(val) && !String(editModal.data.model || '').trim()) {
                        void handleLookupLcsc(val);
                      }
                    }}
                    placeholder="如 C2927280"
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ whiteSpace: 'nowrap' }}
                    disabled={lcscLooking}
                    onClick={() => void handleLookupLcsc()}
                  >
                    <CloudDownload size={14} /> {lcscLooking ? '获取中...' : '获取立创参数'}
                  </button>
                </div>
              </div>
              <div className="form-field">
                <label className="form-label">客户料号</label>
                <input className="input" value={String(editModal.data.customer_part_no || '')} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, customer_part_no: e.target.value } })} />
              </div>
              <div className="form-field">
                <label className="form-label">商品名称</label>
                <input className="input" value={String(editModal.data.product_name || '')} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, product_name: e.target.value } })} />
              </div>
              <div className="form-field">
                <label className="form-label">商品类型（分类）</label>
                <input className="input" value={String(editModal.data.product_type || '')} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, product_type: e.target.value } })} />
              </div>
              <div className="form-field">
                <label className="form-label">封装</label>
                <input className="input" value={String(editModal.data.package || '')} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, package: e.target.value } })} />
              </div>
              <div className="form-field">
                <label className="form-label">品牌</label>
                <input className="input" value={String(editModal.data.brand || '')} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, brand: e.target.value } })} />
              </div>
              <div className="form-field">
                <label className="form-label">库位</label>
                <input className="input" value={String(editModal.data.location || '')} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, location: e.target.value } })} />
              </div>
              <div className="form-field">
                <label className="form-label">低库存阈值（0=使用全局）</label>
                <input className="input" type="number" value={String(editModal.data.low_stock_threshold ?? 0)} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, low_stock_threshold: Number(e.target.value) } })} />
              </div>
              {Number(editModal.data.id || 0) === 0 && (
                <div className="form-field">
                  <label className="form-label">初始库存</label>
                  <input className="input" type="number" value={String(editModal.data.stock ?? 0)} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, stock: Number(e.target.value) } })} />
                </div>
              )}
              <div className="form-field full">
                <label className="form-label">关键参数</label>
                <input className="input" value={String(editModal.data.parameters || '')} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, parameters: e.target.value } })} placeholder="自动抓取或手填关键参数" />
              </div>
              <div className="form-field full">
                <label className="form-label">数据手册 PDF 链接</label>
                <input className="input" value={String(editModal.data.datasheet || '')} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, datasheet: e.target.value } })} placeholder="https://..." />
              </div>
              <div className="form-field full">
                <label className="form-label">备注</label>
                <input className="input" value={String(editModal.data.remark || '')} onChange={(e) => setEditModal({ ...editModal, data: { ...editModal.data, remark: e.target.value } })} />
              </div>
              <div className="modal-foot full" style={{ gridColumn: '1 / -1' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setEditModal({ open: false, data: {} })}>取消</button>
                <button type="submit" className="btn btn-primary">保存</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Change Modal */}
      {stockModal.open && stockModal.part && (
        <div className="modal-backdrop" onClick={() => setStockModal({ ...stockModal, open: false })}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title">库存操作 · {stockModal.part.model}</div>
            </div>
            <form onSubmit={handleStockSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-field">
                <label className="form-label">操作类型</label>
                <select className="select" value={stockModal.type} onChange={(e) => setStockModal({ ...stockModal, type: e.target.value })}>
                  <option value="manual_in">手动入库</option>
                  <option value="manual_out">手动出库</option>
                  <option value="adjust">库存调整（设为目标值）</option>
                  <option value="damaged">报损（良品转不良品）</option>
                  <option value="repair">修复（不良品转良品）</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">数量（当前良品 {stockModal.part.stock} / 不良 {stockModal.part.damaged}）</label>
                <input className="input" type="number" min="0" required value={stockModal.qty} onChange={(e) => setStockModal({ ...stockModal, qty: e.target.value })} />
              </div>
              <div className="form-field">
                <label className="form-label">备注</label>
                <input className="input" value={stockModal.remark} onChange={(e) => setStockModal({ ...stockModal, remark: e.target.value })} />
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-ghost" onClick={() => setStockModal({ ...stockModal, open: false })}>取消</button>
                {stockModal.type === 'manual_out' && (
                  <button type="button" className="btn btn-ghost" onClick={openManualOutReceiptModal}>
                    <ReceiptText size={14} /> 出库并打小票
                  </button>
                )}
                <button type="submit" className="btn btn-primary">确认提交</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch Modal */}
      {batchModal.open && (
        <div className="modal-backdrop" onClick={() => setBatchModal({ ...batchModal, open: false })}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title">批量操作（已选 {selectedIds.length} 项）</div>
            </div>
            <form onSubmit={handleBatchSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {batchModal.mode === 'in' ? (
                <div className="form-field">
                  <label className="form-label">入库数量</label>
                  <input className="input" type="number" min="1" required value={batchModal.qty} onChange={(e) => setBatchModal({ ...batchModal, qty: e.target.value })} />
                </div>
              ) : (
                <div className="form-field">
                  <label className="form-label">
                    {batchModal.mode === 'cat' ? '分类名称' : batchModal.mode === 'loc' ? '库位名称' : batchModal.mode === 'threshold' ? '低库存阈值' : '备注内容'}
                  </label>
                  <input className="input" required={batchModal.mode !== 'remark'} value={batchModal.value} onChange={(e) => setBatchModal({ ...batchModal, value: e.target.value })} />
                </div>
              )}
              <div className="modal-foot">
                <button type="button" className="btn btn-ghost" onClick={() => setBatchModal({ ...batchModal, open: false })}>取消</button>
                <button type="submit" className="btn btn-primary">应用</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manual Stock-Out Pre-Print & Confirm Modal */}
      <LabelPrintModal
        open={manualOutPrint.open}
        mode="checkout"
        title="手动出库 · 标签打印与出库确认"
        items={manualOutPrint.items}
        onClose={() => setManualOutPrint({ open: false, items: [], payload: null })}
        onConfirmCheckout={confirmManualOutCheckout}
      />

      {/* Manual Stock-Out Receipt Print & Confirm Modal */}
      <ReceiptPrintModal
        open={manualOutReceipt.open}
        mode="checkout"
        title="手动出库 · 小票打印与出库确认"
        order={manualOutReceipt.order}
        onClose={() => setManualOutReceipt({ open: false, order: null, payload: null })}
        onConfirmCheckout={confirmManualOutReceiptCheckout}
      />
    </div>
  );
};
