import React, { useCallback, useEffect, useState } from 'react';
import { Download, Layers, Link2, Pencil, Play, Plus, Printer, ReceiptText, Tag, Trash2, Upload } from 'lucide-react';
import { apiDownload, apiGet, apiPost, apiUpload } from '../api/client';
import { BomBindPartModal, type BomBindTargetItem } from '../components/BomBindPartModal';
import { BomCheckoutModal, type BomCheckoutPlan } from '../components/BomCheckoutModal';
import { LabelPrintModal } from '../components/LabelPrintModal';
import { ReceiptPrintModal } from '../components/ReceiptPrintModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { BOM_TITLE_TEMPLATE_ID, BOM_UNMATCHED_TEMPLATE_ID, type LabelDataItem } from '../sdk/labelTemplates';
import type { ReceiptOrderData } from '../sdk/receiptTemplates';
import { formatPartCode } from '../utils/scanDecoder';

interface BomOverview {
  selId: number;
  projects: Array<Record<string, unknown>>;
  selProject: Record<string, unknown> | null;
  selItems: Array<Record<string, unknown>>;
  summary: { ok: number; insufficient: number; not_found: number; unbound: number };
  totalItems: number;
  bomCost: { total_cost: number; item_count: number; profit_margin: number; quote_price: number };
  platforms: Array<{ id: number; name: string }>;
  shortage: { shortage_count: number; total_items: number; shortage_list: Array<Record<string, unknown>> };
  bomVersions: Array<Record<string, unknown>>;
  bomPage?: number;
  bomTotalPage?: number;
  viewVersionId: number;
  bomReadonly: boolean;
}

export const BomPage: React.FC = () => {
  const { hasFeature, canViewCost } = useAuth();
  const { toast, confirm } = useToast();

  const [data, setData] = useState<BomOverview | null>(null);
  const [projectId, setProjectId] = useState<number>(0);
  const [versionId, setVersionId] = useState<number>(0);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);

  // Create / Edit project modal
  const [projModal, setProjModal] = useState(false);
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [editProjModal, setEditProjModal] = useState(false);
  const [editProjName, setEditProjName] = useState('');
  const [editProjDesc, setEditProjDesc] = useState('');

  // Add item modal
  const [itemModal, setItemModal] = useState(false);
  const [itemModel, setItemModel] = useState('');
  const [itemPartNo, setItemPartNo] = useState('');
  const [itemQty, setItemQty] = useState('1');
  const [itemDesig, setItemDesig] = useState('');

  // Checkout & persisted copies / totals
  const [copies, setCopies] = useState('1');
  const [bomPage, setBomPage] = useState(1);
  const [totalOverrides, setTotalOverrides] = useState<Record<number, number | null>>({});
  const [checkoutMode, setCheckoutMode] = useState<'all_or_nothing' | 'partial'>('all_or_nothing');
  const [checkoutModal, setCheckoutModal] = useState<{
    open: boolean;
    focus: 'checkout' | 'receipt' | 'label';
    items: Array<Record<string, unknown>>;
  }>({ open: false, focus: 'checkout', items: [] });
  const [pendingPlan, setPendingPlan] = useState<BomCheckoutPlan | null>(null);

  // Manual bind modal
  const [bindTarget, setBindTarget] = useState<BomBindTargetItem | null>(null);

  // Label Print Modal (for BOM pre-checkout print + standalone print + direct-BOM unmatched print + bag title print)
  const [printModal, setPrintModal] = useState<{
    open: boolean;
    mode: 'checkout' | 'print';
    title: string;
    items: LabelDataItem[];
    directBomMode?: boolean;
    titleBagMode?: boolean;
  }>({ open: false, mode: 'print', title: '', items: [], directBomMode: false, titleBagMode: false });

  // Receipt Print Modal (50mm shopping-receipt style outbound list)
  const [receiptModal, setReceiptModal] = useState<{
    open: boolean;
    mode: 'checkout' | 'print';
    title: string;
    order: ReceiptOrderData | null;
  }>({ open: false, mode: 'print', title: '', order: null });

  const syncPersistedQtyFromOverview = useCallback((overview: BomOverview) => {
    const savedCopies = Math.max(1, Number(overview.selProject?.default_copies || 1));
    setCopies(String(savedCopies));
    const map: Record<number, number | null> = {};
    (overview.selItems || []).forEach((it) => {
      const id = Number(it.id || 0);
      if (id > 0) {
        map[id] =
          it.total_qty_override !== null && it.total_qty_override !== undefined
            ? Math.max(0, Number(it.total_qty_override))
            : null;
      }
    });
    setTotalOverrides(map);
  }, []);

  const load = useCallback(async (pid = projectId, ver = versionId, flt = filter, pageNum = bomPage) => {
    setLoading(true);
    try {
      const res = await apiGet<BomOverview>('bom.overview', {
        id: pid || undefined,
        bom_ver: ver || undefined,
        filter: flt || undefined,
        bom_page: pageNum,
      });
      setData(res);
      if (!pid && res.projects?.length > 0) {
        const firstId = Number(res.projects[0].id);
        setProjectId(firstId);
        const full = await apiGet<BomOverview>('bom.overview', { id: firstId, bom_page: 1 });
        setData(full);
        setVersionId(full.viewVersionId || 0);
        syncPersistedQtyFromOverview(full);
      } else {
        syncPersistedQtyFromOverview(res);
      }
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [projectId, versionId, filter, bomPage, toast, syncPersistedQtyFromOverview]);

  useEffect(() => {
    load(projectId, versionId, filter, bomPage);
  }, [projectId, versionId, filter, bomPage, load]);

  const fetchAllBomRows = async (): Promise<Array<Record<string, unknown>>> => {
    if (!projectId) return [];
    const res = await apiGet<{ items?: Array<Record<string, unknown>> }>('bom.items', {
      id: projectId,
      version_id: versionId || undefined,
      all: 1,
    });
    return res.items || [];
  };

  const getRowTotalQty = (it: Record<string, unknown>, mult: number): number => {
    const id = Number(it.id || 0);
    if (id > 0 && Object.prototype.hasOwnProperty.call(totalOverrides, id)) {
      const ov = totalOverrides[id];
      if (ov !== null && ov !== undefined) return Math.max(0, ov);
    }
    if (it.total_qty_override !== null && it.total_qty_override !== undefined) {
      return Math.max(0, Number(it.total_qty_override));
    }
    const unitQty = Math.max(1, Number(it.qty || 1));
    return unitQty * mult;
  };

  const saveCopiesToServer = async (nextCopies: number, resetOverrides = true) => {
    if (!projectId) return;
    const clamped = Math.max(1, Math.min(9999, Math.round(nextCopies) || 1));
    try {
      await apiPost('bom.save_print_qty', {
        project_id: projectId,
        copies: clamped,
        reset_overrides: resetOverrides ? 1 : 0,
      });
      if (resetOverrides) {
        setTotalOverrides({});
      }
    } catch (e) {
      toast((e as Error).message || '保存套数失败', 'error');
    }
  };

  const saveRowTotalToServer = async (itemId: number, totalQty: number | null) => {
    if (!projectId || itemId <= 0) return;
    try {
      await apiPost('bom.save_print_qty', {
        project_id: projectId,
        copies: Math.max(1, Number(copies) || 1),
        item_id: itemId,
        total_qty: totalQty === null ? '' : Math.max(0, Math.round(totalQty)),
      });
    } catch (e) {
      toast((e as Error).message || '保存总数失败', 'error');
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiPost<{ project_id: number }>('bom.create_project', {
        name: projName.trim(),
        description: projDesc.trim(),
      });
      toast('BOM 项目创建成功', 'success');
      setProjModal(false);
      setProjName('');
      setProjDesc('');
      setProjectId(res.project_id);
      setVersionId(0);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleUpdateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) return;
    try {
      await apiPost('bom.update_project', {
        project_id: projectId,
        name: editProjName.trim(),
        description: editProjDesc.trim(),
      });
      toast('BOM 标题与描述已更新', 'success');
      setEditProjModal(false);
      load(projectId, versionId, filter, bomPage);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleDeleteProject = async (pid: number) => {
    if (!(await confirm({ title: '删除 BOM 项目', message: '确认删除该 BOM 项目及其全部明细？' }))) return;
    try {
      await apiPost('bom.delete_project', { project_id: pid });
      toast('项目已删除', 'success');
      setProjectId(0);
      setVersionId(0);
      load(0, 0, '');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('bom.add_item', {
        project_id: projectId,
        version_id: versionId,
        model: itemModel.trim(),
        platform_part_no: itemPartNo.trim(),
        qty: Number(itemQty) || 1,
        designator: itemDesig.trim(),
      });
      toast('物料已添加到 BOM', 'success');
      setItemModal(false);
      setItemModel('');
      setItemPartNo('');
      setItemQty('1');
      setItemDesig('');
      load(projectId, versionId, filter);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleDeleteItem = async (itemId: number) => {
    try {
      await apiPost('bom.delete_item', { item_id: itemId, project_id: projectId });
      toast('已移除', 'success');
      load(projectId, versionId, filter);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleImportBom = async (file: File) => {
    if (!projectId) return;
    const fd = new FormData();
    fd.append('project_id', String(projectId));
    fd.append('version_id', String(versionId));
    fd.append('bom_file', file);
    try {
      await apiUpload('bom.import_bom', fd);
      toast('BOM 导入完成', 'success');
      load(projectId, versionId, filter);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const buildBomLabelItems = (rows: Array<Record<string, unknown>>, mult = 1): LabelDataItem[] => {
    return rows
      .filter((it) => {
        const partObj = (it.part && typeof it.part === 'object' ? it.part : null) as Record<string, unknown> | null;
        return Number(partObj?.id || 0) > 0 && String(it.status || '') !== 'unbound';
      })
      .map((it) => {
        const partObj = (it.part && typeof it.part === 'object' ? it.part : {}) as Record<string, unknown>;
        const partId = Number(partObj.id || 0);
        const internalId = Number(partObj.internal_id || 0);
        const bomQty = Math.max(1, Number(it.qty || 1));
        return {
          id: partId,
          internalId,
          partCode: internalId > 0 ? formatPartCode(internalId) : undefined,
          model: String(partObj.model || it.model || ''),
          productName: String(partObj.product_name || partObj.model || it.model || ''),
          partNo: String(partObj.platform_part_no || it.platform_part_no || ''),
          category: String(partObj.product_type || ''),
          packageName: String(partObj.package || ''),
          brand: String(partObj.brand || ''),
          qty: getRowTotalQty(it, mult),
          stock: Number(partObj.stock ?? it.stock ?? 0),
          location: String(partObj.location || ''),
          remark: String(it.reference || it.remark || ''),
          mode: 'bom' as const,
          copies: 1,
        };
      });
  };

  const executeBomCheckout = async (plan?: BomCheckoutPlan) => {
    if (!projectId) return;
    const activePlan = plan || pendingPlan;
    const res = await apiPost<{ message?: string }>('bom.checkout', {
      project_id: projectId,
      version_id: versionId,
      copies: activePlan ? activePlan.copies : Math.max(1, Number(copies) || 1),
      checkout_mode: activePlan ? activePlan.checkoutMode : checkoutMode,
      loss_mode: activePlan ? activePlan.lossMode : 'none',
      loss_value: activePlan ? activePlan.lossValue : 0,
      item_qtys: activePlan ? JSON.stringify(activePlan.itemQtys) : undefined,
    });
    toast(res?.message || 'BOM 整单出库成功', 'success');
    setCheckoutModal({ open: false, focus: 'checkout', items: [] });
    setPrintModal({ open: false, mode: 'print', title: '', items: [] });
    setReceiptModal({ open: false, mode: 'print', title: '', order: null });
    setPendingPlan(null);
    load(projectId, versionId, filter);
  };

  const openBomCheckoutModal = async (focus: 'checkout' | 'receipt' | 'label') => {
    if (!projectId) return;
    let fullItems: Array<Record<string, unknown>> = [];
    try {
      fullItems = await fetchAllBomRows();
    } catch (e) {
      toast((e as Error).message || '读取 BOM 完整明细失败', 'error');
      return;
    }
    if (fullItems.length === 0) {
      toast('当前 BOM 版本没有可出库明细', 'warning');
      return;
    }
    setCheckoutModal({ open: true, focus, items: fullItems });
  };

  const handleCheckout = async () => {
    await openBomCheckoutModal('checkout');
  };

  const buildBomReceiptOrder = (
    items: ReceiptOrderData['items'],
    mult: number,
    lossDesc = '',
  ): ReceiptOrderData => {
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const projTitle = String(data?.selProject?.name || `BOM-${projectId}`);
    return {
      orderNo: `BOM-${projectId}-${nowStr.replace(/[-: ]/g, '').slice(0, 12)}`,
      sourceLabel: `BOM 出库 (${mult} 套${lossDesc ? ' · ' + lossDesc : ''})`,
      createdTime: nowStr,
      remark: projTitle,
      items,
    };
  };

  const formatPlanLossDesc = (plan: BomCheckoutPlan): string => {
    if (plan.lossMode === 'percent' && plan.lossValue > 0) return `+${plan.lossValue}%备损`;
    if (plan.lossMode === 'fixed' && plan.lossValue > 0) return `+${plan.lossValue}件备损`;
    if (plan.lossMode === 'manual') return '手动调节';
    return '';
  };

  const handleOpenBomPrintReceipt = async (mode: 'print' | 'checkout') => {
    if (mode === 'checkout') {
      void openBomCheckoutModal('receipt');
      return;
    }
    const mult = Math.max(1, Number(copies) || 1);
    let allRows = data?.selItems || [];
    try {
      allRows = await fetchAllBomRows();
    } catch (e) {
      toast((e as Error).message || '读取完整 BOM 明细失败', 'error');
      return;
    }
    const labelItems = buildBomLabelItems(allRows, mult);
    if (labelItems.length === 0) {
      toast('完整 BOM 中没有已匹配的库存物料可供生成小票，可使用「按BOM打印小票」', 'warning');
      return;
    }
    const receiptItems: ReceiptOrderData['items'] = labelItems.map((it) => ({
      partId: it.id,
      model: it.model,
      productName: it.productName,
      partNo: it.partNo,
      packageName: it.packageName,
      brand: it.brand,
      location: it.location,
      qty: it.qty,
      stockAfter: Math.max(0, Number(it.stock || 0) - Number(it.qty || 0)),
      remark: it.remark,
    }));
    setReceiptModal({
      open: true,
      mode: 'print',
      title: `BOM 出库小票打印 (${labelItems.length} 项 · ${mult} 套)`,
      order: buildBomReceiptOrder(receiptItems, mult),
    });
  };

  /** 按照完整上传 BOM 打印小票（忽略筛选与分页、忽略是否绑定库存；已绑定使用库存信息，未绑定使用 BOM 信息） */
  const handleOpenBomDirectReceipt = async () => {
    const mult = Math.max(1, Number(copies) || 1);
    let allRows = data?.selItems || [];
    try {
      allRows = await fetchAllBomRows();
    } catch (e) {
      toast((e as Error).message || '读取完整 BOM 明细失败', 'error');
      return;
    }
    if (allRows.length === 0) {
      toast('当前 BOM 没有可打印的物料条目', 'warning');
      return;
    }
    const directItems = buildBomDirectLabelItems(allRows, mult);
    const receiptItems: ReceiptOrderData['items'] = directItems.map((it, idx) => {
      const row = allRows[idx] || {};
      const partObj = (row.part && typeof row.part === 'object' ? row.part : null) as Record<string, unknown> | null;
      const isBound = Number(partObj?.id || 0) > 0 && String(row.status || '') !== 'unbound';
      const baseRemark = it.remark ? it.remark.trim() : '';
      return {
        partId: isBound ? it.id : undefined,
        model: it.model,
        productName: it.productName,
        partNo: it.partNo,
        packageName: it.packageName,
        brand: it.brand,
        location: it.location,
        qty: it.qty,
        stockAfter: isBound ? Math.max(0, Number(it.stock || 0) - Number(it.qty || 0)) : undefined,
        remark: isBound ? baseRemark : baseRemark ? `[未匹配] ${baseRemark}` : '[未匹配]',
      };
    });
    const order = buildBomReceiptOrder(receiptItems, mult, '完整BOM清单');
    order.sourceLabel = `按BOM打印小票 (${mult} 套 · 共 ${receiptItems.length} 项)`;
    setReceiptModal({
      open: true,
      mode: 'print',
      title: `按 BOM 打印小票 (${receiptItems.length} 项 · ${mult} 套)`,
      order,
    });
  };

  /** 直接根据上传的 BOM 构造打印项：忽略是否绑定库存；已绑定走库存信息，未绑定走 BOM 信息，全部带「未匹配」标记且无二维码 */
  const buildBomDirectLabelItems = (rows: Array<Record<string, unknown>>, mult = 1): LabelDataItem[] => {
    return rows.map((it) => {
      const partObj = (it.part && typeof it.part === 'object' ? it.part : {}) as Record<string, unknown>;
      const pendingObj = (it.pending && typeof it.pending === 'object' ? it.pending : {}) as Record<string, unknown>;
      const partId = Number(partObj.id || 0);
      const isBoundOrMatched = partId > 0 && String(it.status || '') !== 'unbound';
      const internalId = Number(partObj.internal_id || 0);
      const totalQty = getRowTotalQty(it, mult);

      if (isBoundOrMatched) {
        return {
          id: partId,
          internalId,
          partCode: internalId > 0 ? formatPartCode(internalId) : undefined,
          model: String(partObj.model || it.model || ''),
          productName: String(partObj.product_name || partObj.model || it.model || ''),
          partNo: String(partObj.platform_part_no || it.platform_part_no || ''),
          category: String(partObj.product_type || ''),
          packageName: String(partObj.package || ''),
          brand: String(partObj.brand || ''),
          qty: totalQty,
          stock: Number(partObj.stock ?? it.stock ?? 0),
          location: String(partObj.location || ''),
          remark: String(it.reference || it.remark || ''),
          statusTag: '未匹配',
          mode: 'bom' as const,
          copies: 1,
        };
      }

      const bomModel = String(it.model || pendingObj.model || partObj.model || '');
      const bomPartNo = String(it.platform_part_no || partObj.platform_part_no || '');
      return {
        id: Number(it.id || 0),
        model: bomModel,
        productName: String(pendingObj.product_name || partObj.product_name || bomModel),
        partNo: bomPartNo,
        category: String(pendingObj.product_type || partObj.product_type || ''),
        packageName: String(pendingObj.package || partObj.package || ''),
        brand: String(pendingObj.brand || partObj.brand || ''),
        qty: totalQty,
        stock: 0,
        location: String(pendingObj.location || partObj.location || ''),
        remark: String(it.reference || it.remark || ''),
        statusTag: '未匹配',
        mode: 'bom' as const,
        copies: 1,
      };
    });
  };

  const handleOpenBomPrintAll = async () => {
    const mult = Math.max(1, Number(copies) || 1);
    let allRows = data?.selItems || [];
    try {
      allRows = await fetchAllBomRows();
    } catch (e) {
      toast((e as Error).message || '读取完整 BOM 明细失败', 'error');
      return;
    }
    const labelItems = buildBomLabelItems(allRows, mult);
    if (labelItems.length === 0) {
      toast('完整 BOM 中没有已匹配的库存物料可供打印，请先绑定物料或使用「按BOM直打标签」', 'warning');
      return;
    }
    setPrintModal({
      open: true,
      mode: 'print',
      title: `BOM 物料标签打印 (${labelItems.length} 项 · ${mult} 套)`,
      items: labelItems,
      directBomMode: false,
    });
  };

  const handleOpenBomDirectPrint = async () => {
    const mult = Math.max(1, Number(copies) || 1);
    let allRows = data?.selItems || [];
    try {
      allRows = await fetchAllBomRows();
    } catch (e) {
      toast((e as Error).message || '读取完整 BOM 明细失败', 'error');
      return;
    }
    const labelItems = buildBomDirectLabelItems(allRows, mult);
    if (labelItems.length === 0) {
      toast('当前 BOM 没有可打印的物料条目', 'warning');
      return;
    }
    setPrintModal({
      open: true,
      mode: 'print',
      title: `按完整 BOM 直接打印标签 (${labelItems.length} 项 · ${mult} 套 · 未匹配无码模板)`,
      items: labelItems,
      directBomMode: true,
      titleBagMode: false,
    });
  };

  /** 打印 BOM 标题与描述大袋贴纸 */
  const handleOpenBomTitlePrint = () => {
    if (!data?.selProject) return;
    const mult = Math.max(1, Number(copies) || 1);
    const bomTitle = String(data.selProject.name || `BOM-${projectId}`).trim();
    const bomDesc = String(data.selProject.description || '').trim();
    const curVerObj = (data.bomVersions || []).find((v) => Number(v.id) === Number(data.viewVersionId));
    const verLabel = curVerObj ? String(curVerObj.version_name || curVerObj.version || '').trim() : '';
    const summaryText = `共 ${data.totalItems} 项${verLabel ? ' · ' + verLabel : ''}`;

    const item: LabelDataItem = {
      id: Number(data.selProject.id || projectId),
      partCode: `BOM-${projectId}`,
      model: bomTitle,
      productName: bomDesc || '-',
      partNo: `BOM-${projectId}`,
      category: 'BOM 标题贴纸',
      packageName: verLabel || '-',
      brand: `${mult} 套`,
      qty: mult,
      stock: data.totalItems,
      location: '',
      remark: summaryText,
      mode: 'bom',
      copies: 1,
    };

    setPrintModal({
      open: true,
      mode: 'print',
      title: `BOM 大袋标题打印 · ${bomTitle}`,
      items: [item],
      directBomMode: false,
      titleBagMode: true,
    });
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '250px minmax(0, 1fr)', gap: 16 }}>
      {/* Project Sidebar */}
      <div className="card card-pad" style={{ height: 'fit-content' }}>
        <div className="page-head" style={{ marginBottom: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Layers size={15} /> BOM 项目
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => setProjModal(true)}><Plus size={13} /></button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {(data?.projects || []).map((p) => {
            const pid = Number(p.id);
            const active = pid === projectId;
            return (
              <div
                key={pid}
                onClick={() => { setProjectId(pid); setVersionId(0); setFilter(''); setBomPage(1); }}
                style={{
                  padding: '8px 10px',
                  borderRadius: 6,
                  cursor: 'pointer',
                  background: active ? 'var(--accent-dim)' : 'var(--surface2)',
                  border: active ? '1px solid var(--accent)' : '1px solid transparent',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{String(p.name)}</div>
                  <div style={{ fontSize: 11, color: 'var(--text2)' }}>
                    {String(p.status || 'draft')} · {String(p.item_count ?? 0)} 项
                  </div>
                </div>
                <Trash2
                  size={13}
                  color="var(--red)"
                  onClick={(e) => { e.stopPropagation(); handleDeleteProject(pid); }}
                />
              </div>
            );
          })}
          {!loading && (!data?.projects || data.projects.length === 0) && (
            <div style={{ fontSize: 12, color: 'var(--text2)' }}>点击右上角 + 创建第一个 BOM 项目</div>
          )}
        </div>
      </div>

      {/* Main BOM Workspace */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {!data?.selProject ? (
          <div className="card card-pad" style={{ color: 'var(--text2)' }}>请选择或创建一个 BOM 项目</div>
        ) : (
          <>
            <div className="card card-pad">
              <div className="page-head" style={{ marginBottom: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div className="page-title">{String(data.selProject.name)}</div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '2px 7px' }}
                      onClick={() => {
                        setEditProjName(String(data.selProject?.name || ''));
                        setEditProjDesc(String(data.selProject?.description || ''));
                        setEditProjModal(true);
                      }}
                      title="编辑 BOM 标题与描述"
                    >
                      <Pencil size={12} /> 编辑标题/描述
                    </button>
                  </div>
                  {String(data.selProject.description || '').trim() && (
                    <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>
                      描述：{String(data.selProject.description)}
                    </div>
                  )}
                  <div className="page-sub">
                    状态：{String(data.selProject.status || 'draft')}
                    {canViewCost() && ` · BOM 预估成本 ¥${Number(data.bomCost?.total_cost || 0).toFixed(2)}`}
                    {data.bomReadonly && ' · 当前版本已冻结只读'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {!data.bomReadonly && (
                    <>
                      <button className="btn btn-primary btn-sm" onClick={() => setItemModal(true)}>
                        <Plus size={13} /> 添加物料
                      </button>
                      <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>
                        <Upload size={13} /> 导入 BOM
                        <input type="file" accept=".csv,.tsv,.xlsx,.xls" hidden onChange={(e) => e.target.files?.[0] && handleImportBom(e.target.files[0])} />
                      </label>
                    </>
                  )}
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={handleOpenBomTitlePrint}
                    title="打印 BOM 标题、描述与套数标签，用于大袋外包装粘贴"
                  >
                    <Tag size={13} /> 打印标题
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleOpenBomPrintAll()}
                    title="打印完整 BOM 中所有已匹配物料标签（不受当前筛选和分页限制）"
                  >
                    <Printer size={13} /> 打印标签
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleOpenBomDirectPrint()}
                    title="按完整上传 BOM 打印全部物料标签（已绑定用库存信息，未绑定用 BOM 信息，带「未匹配」标记且无二维码）"
                  >
                    <Printer size={13} /> 按BOM直打标签
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleOpenBomPrintReceipt('print')}
                    title="打印完整 BOM 中已匹配物料的出库小票"
                  >
                    <ReceiptText size={13} /> 打印小票
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleOpenBomDirectReceipt()}
                    title="按照完整上传 BOM 打印全部物料小票（已绑定用库存信息，未绑定用 BOM 信息）"
                  >
                    <ReceiptText size={13} /> 按BOM打印小票
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => apiDownload('bom.shortage_csv', { params: { project_id: projectId, version_id: versionId, quantity: copies }, fallbackFilename: `shortage_${projectId}.csv` }).catch((e) => toast((e as Error).message, 'error'))}
                  >
                    <Download size={13} /> 缺料清单 CSV
                  </button>
                </div>
              </div>

              {/* Version selector */}
              {hasFeature('feature_bom_version') && data.bomVersions?.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <span style={{ fontSize: 12, color: 'var(--text2)' }}>版本：</span>
                  <select className="select select-sm" style={{ width: 180 }} value={versionId} onChange={(e) => setVersionId(Number(e.target.value))}>
                    {data.bomVersions.map((v) => (
                      <option key={String(v.id)} value={Number(v.id)}>
                        {String(v.version_name || v.version)} ({String(v.status)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Summary filter chips */}
              <div className="toolbar" style={{ marginBottom: 10 }}>
                {[
                  { k: '', label: `全部 (${data.totalItems})` },
                  { k: 'ok', label: `齐套 (${data.summary.ok})` },
                  { k: 'insufficient', label: `库存不足 (${data.summary.insufficient})` },
                  { k: 'not_found', label: `未匹配 (${data.summary.not_found})` },
                  { k: 'unbound', label: `待绑定 (${data.summary.unbound})` },
                ].map((f) => (
                  <button key={f.k} className={`tab-btn ${filter === f.k ? 'active' : ''}`} onClick={() => { setFilter(f.k); setBomPage(1); }}>
                    {f.label}
                  </button>
                ))}

                <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, color: 'var(--text2)' }}>套数：</span>
                  <input
                    className="input input-sm mono"
                    style={{ width: 68 }}
                    type="number"
                    min="1"
                    max="9999"
                    value={copies}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCopies(val);
                      setTotalOverrides({});
                    }}
                    onBlur={() => {
                      const next = Math.max(1, Math.min(9999, Math.round(Number(copies) || 1)));
                      setCopies(String(next));
                      void saveCopiesToServer(next, true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const next = Math.max(1, Math.min(9999, Math.round(Number(copies) || 1)));
                        setCopies(String(next));
                        void saveCopiesToServer(next, true);
                      }
                    }}
                    title="输入套数后自动计算并保留各物料总数"
                  />
                  <select className="select select-sm" style={{ width: 120 }} value={checkoutMode} onChange={(e) => setCheckoutMode(e.target.value as typeof checkoutMode)}>
                    <option value="all_or_nothing">严格齐套出库</option>
                    <option value="partial">允许部分出库</option>
                  </select>
                  <button className="btn btn-ghost btn-sm" onClick={() => handleOpenBomPrintReceipt('checkout')} title="先打印出库小票再执行出库">
                    <ReceiptText size={13} /> 小票出库
                  </button>
                  <button className="btn btn-success btn-sm" onClick={handleCheckout}><Play size={13} /> 整单出库</button>
                </div>
              </div>

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>型号</th>
                      <th>商品编号</th>
                      <th>位号</th>
                      <th>需求数量</th>
                      <th>总数 ({Math.max(1, Number(copies) || 1)}套)</th>
                      <th>当前库存</th>
                      <th>状态</th>
                      <th style={{ textAlign: 'right' }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan={8} style={{ textAlign: 'center', padding: 20 }}>加载中...</td></tr>
                    ) : data.selItems.length === 0 ? (
                      <tr><td colSpan={8} style={{ textAlign: 'center', padding: 20, color: 'var(--text2)' }}>暂无 BOM 明细</td></tr>
                    ) : (
                      data.selItems.map((it) => {
                        const st = String(it.status || '');
                        const matchType = String(it.match_type || '');
                        const partObj = (it.part && typeof it.part === 'object' ? it.part : null) as Record<string, unknown> | null;
                        const explicitPartId = Number(it.part_id || 0);
                        const matchedPartId = Number(partObj?.id || 0);
                        const boundModel = String(partObj?.model || '');
                        const boundPartNo = String(partObj?.platform_part_no || '');
                        const boundPackage = String(partObj?.package || '');
                        const refText = String(it.reference || it.designator || '-');
                        const badgeCls = st === 'ok' ? 'badge-green' : st === 'insufficient' ? 'badge-yellow' : 'badge-red';
                        const statusLabel =
                          st === 'ok'
                            ? '齐套'
                            : st === 'insufficient'
                              ? '库存不足'
                              : st === 'unbound'
                                ? '待绑定'
                                : '未匹配';
                        const needManualBind = st === 'not_found' || st === 'unbound' || explicitPartId <= 0;
                        const openBind = () =>
                          setBindTarget({
                            id: Number(it.id),
                            part_id: explicitPartId,
                            model: String(it.model || ''),
                            platform_part_no: String(it.platform_part_no || ''),
                            qty: Number(it.qty || 1),
                            reference: refText === '-' ? '' : refText,
                            boundPartModel: boundModel || undefined,
                            boundPartNo: boundPartNo || undefined,
                          });
                        return (
                          <tr key={String(it.id)}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{String(it.model || '-')}</div>
                              {matchedPartId > 0 && (boundModel && boundModel !== String(it.model || '') || explicitPartId > 0) && (
                                <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                                  <span style={{ color: explicitPartId > 0 ? 'var(--accent)' : 'var(--text3)' }}>
                                    {matchType === 'bound' || explicitPartId > 0 ? '已绑定：' : '自动匹配：'}
                                  </span>
                                  <span>{boundModel || boundPartNo}</span>
                                  {boundPackage && <span>· {boundPackage}</span>}
                                </div>
                              )}
                            </td>
                            <td className="mono" style={{ fontSize: 12 }}>
                              <div>{String(it.platform_part_no || '-')}</div>
                              {matchedPartId > 0 && boundPartNo && boundPartNo !== String(it.platform_part_no || '') && (
                                <div style={{ fontSize: 11, color: 'var(--text2)' }}>→ {boundPartNo}</div>
                              )}
                            </td>
                            <td style={{ fontSize: 12, color: 'var(--text2)' }}>{refText}</td>
                            <td className="mono">{String(it.qty)}</td>
                            <td>
                              {(() => {
                                const itemId = Number(it.id || 0);
                                const mult = Math.max(1, Number(copies) || 1);
                                const computedTotal = getRowTotalQty(it, mult);
                                const hasCustom =
                                  (Object.prototype.hasOwnProperty.call(totalOverrides, itemId) && totalOverrides[itemId] !== null) ||
                                  (it.total_qty_override !== null && it.total_qty_override !== undefined);
                                return (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                    <input
                                      type="number"
                                      min="0"
                                      className="input input-sm mono"
                                      style={{
                                        width: 78,
                                        borderColor: hasCustom ? 'var(--accent)' : undefined,
                                        fontWeight: hasCustom ? 700 : undefined,
                                      }}
                                      disabled={data.bomReadonly}
                                      value={computedTotal}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        if (raw === '') {
                                          setTotalOverrides((prev) => ({ ...prev, [itemId]: null }));
                                          return;
                                        }
                                        const num = Math.max(0, Math.round(Number(raw) || 0));
                                        setTotalOverrides((prev) => ({ ...prev, [itemId]: num }));
                                      }}
                                      onBlur={(e) => {
                                        const raw = e.target.value;
                                        const val = raw === '' ? null : Math.max(0, Math.round(Number(raw) || 0));
                                        void saveRowTotalToServer(itemId, val);
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          const raw = (e.target as HTMLInputElement).value;
                                          const val = raw === '' ? null : Math.max(0, Math.round(Number(raw) || 0));
                                          void saveRowTotalToServer(itemId, val);
                                        }
                                      }}
                                      title="单套用量 × 套数（可直接微调并持久保留；打印标签与小票时均按此总数输出）"
                                    />
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="mono">{String(it.stock ?? 0)}</td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                                <span className={`badge ${badgeCls}`}>{statusLabel}</span>
                                {explicitPartId > 0 && (
                                  <span className="badge badge-blue" style={{ fontSize: 10 }}>已绑定</span>
                                )}
                              </div>
                            </td>
                            <td>
                              {!data.bomReadonly && (
                                <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6 }}>
                                  {matchedPartId > 0 && st !== 'unbound' && (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      style={{ padding: '4px 7px' }}
                                      onClick={() => {
                                        const mult = Math.max(1, Number(copies) || 1);
                                        const items = buildBomLabelItems([it], mult);
                                        if (items.length > 0) {
                                          setPrintModal({
                                            open: true,
                                            mode: 'print',
                                            title: `打印 BOM 标签 · ${items[0].model}`,
                                            items,
                                          });
                                        }
                                      }}
                                      title="打印该物料标签"
                                      aria-label="打印该物料标签"
                                    >
                                      <Printer size={13} />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className={`btn btn-sm ${needManualBind ? 'btn-primary' : 'btn-ghost'}`}
                                    onClick={openBind}
                                    title={explicitPartId > 0 ? '更换或解除绑定的库存物料' : '搜索并手动绑定到库存物料'}
                                  >
                                    <Link2 size={13} />
                                    <span>{explicitPartId > 0 ? '改绑' : '绑定物料'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ color: 'var(--red)', padding: '4px 7px' }}
                                    onClick={() => handleDeleteItem(Number(it.id))}
                                    title="删除该行"
                                    aria-label="删除该行"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {(data.bomTotalPage || 1) > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, fontSize: 12 }}>
                  <span style={{ color: 'var(--text2)' }}>
                    当前页显示 {data.selItems.length} 项（按 BOM 打印标签与小票会自动包含完整全部物料）
                  </span>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={bomPage <= 1}
                      onClick={() => setBomPage((p) => Math.max(1, p - 1))}
                    >
                      上一页
                    </button>
                    <span>第 {data.bomPage || bomPage} / {data.bomTotalPage} 页</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={bomPage >= (data.bomTotalPage || 1)}
                      onClick={() => setBomPage((p) => p + 1)}
                    >
                      下一页
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Create Project Modal */}
      {projModal && (
        <div className="modal-backdrop" onClick={() => setProjModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head"><div className="modal-title">新建 BOM 项目</div></div>
            <form onSubmit={handleCreateProject} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-field">
                <label className="form-label">项目名称 *</label>
                <input className="input" required value={projName} onChange={(e) => setProjName(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">项目说明</label>
                <input className="input" value={projDesc} onChange={(e) => setProjDesc(e.target.value)} />
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-ghost" onClick={() => setProjModal(false)}>取消</button>
                <button type="submit" className="btn btn-primary">创建</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Project Title / Description Modal */}
      {editProjModal && (
        <div className="modal-backdrop" onClick={() => setEditProjModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head"><div className="modal-title">编辑 BOM 标题与描述</div></div>
            <form onSubmit={handleUpdateProject} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-field">
                <label className="form-label">BOM 标题 *</label>
                <input className="input" required value={editProjName} onChange={(e) => setEditProjName(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">BOM 描述</label>
                <textarea
                  className="input"
                  rows={3}
                  style={{ resize: 'vertical' }}
                  value={editProjDesc}
                  onChange={(e) => setEditProjDesc(e.target.value)}
                  placeholder="用于大袋贴纸打印的产品说明/备注..."
                />
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-ghost" onClick={() => setEditProjModal(false)}>取消</button>
                <button type="submit" className="btn btn-primary">保存</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Item Modal */}
      {itemModal && (
        <div className="modal-backdrop" onClick={() => setItemModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head"><div className="modal-title">添加 BOM 明细</div></div>
            <form onSubmit={handleAddItem} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-field">
                <label className="form-label">型号 *</label>
                <input className="input" required value={itemModel} onChange={(e) => setItemModel(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">商品编号（可选）</label>
                <input className="input" value={itemPartNo} onChange={(e) => setItemPartNo(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">单套用量</label>
                <input className="input" type="number" min="1" required value={itemQty} onChange={(e) => setItemQty(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="form-label">位号</label>
                <input className="input" value={itemDesig} onChange={(e) => setItemDesig(e.target.value)} placeholder="如 R1, R2" />
              </div>
              <div className="modal-foot">
                <button type="button" className="btn btn-ghost" onClick={() => setItemModal(false)}>取消</button>
                <button type="submit" className="btn btn-primary">添加</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Manual Bind Inventory Part Modal */}
      <BomBindPartModal
        open={Boolean(bindTarget)}
        projectId={projectId}
        item={bindTarget}
        onClose={() => setBindTarget(null)}
        onSuccess={() => load(projectId, versionId, filter)}
      />

      {/* BOM Checkout (Copies + Loss + Per-Item Actual Qty) Modal */}
      <BomCheckoutModal
        open={checkoutModal.open}
        projectName={String(data?.selProject?.name || '')}
        items={checkoutModal.items}
        initialCopies={Math.max(1, Number(copies) || 1)}
        initialMode={checkoutMode}
        initialFocus={checkoutModal.focus}
        onClose={() => setCheckoutModal({ open: false, focus: 'checkout', items: [] })}
        onDirectCheckout={async (plan) => {
          try {
            await executeBomCheckout(plan);
          } catch (e) {
            toast((e as Error).message, 'error');
          }
        }}
        onProceedLabels={(plan) => {
          setPendingPlan(plan);
          setCheckoutModal({ open: false, focus: 'checkout', items: [] });
          const desc = formatPlanLossDesc(plan);
          setPrintModal({
            open: true,
            mode: 'checkout',
            title: `BOM 出库 (${plan.copies} 套${desc ? ' · ' + desc : ''}) · 标签打印与出库确认`,
            items: plan.labelItems,
          });
        }}
        onProceedReceipt={(plan) => {
          setPendingPlan(plan);
          setCheckoutModal({ open: false, focus: 'checkout', items: [] });
          const desc = formatPlanLossDesc(plan);
          setReceiptModal({
            open: true,
            mode: 'checkout',
            title: `BOM 出库 (${plan.copies} 套${desc ? ' · ' + desc : ''}) · 小票打印与出库确认`,
            order: buildBomReceiptOrder(plan.receiptItems, plan.copies, desc),
          });
        }}
      />

      {/* BOM Label Print & Pre-Checkout Modal */}
      <LabelPrintModal
        open={printModal.open}
        mode={printModal.mode}
        title={printModal.title}
        items={printModal.items}
        presetTemplateId={
          printModal.directBomMode
            ? BOM_UNMATCHED_TEMPLATE_ID
            : printModal.titleBagMode
              ? BOM_TITLE_TEMPLATE_ID
              : undefined
        }
        presetQtySource="op"
        forceNoQr={Boolean(printModal.directBomMode)}
        forceStatusTagText={printModal.directBomMode ? '未匹配' : undefined}
        modeNotice={
          printModal.directBomMode
            ? '当前为「按上传 BOM 直接打印」模式：忽略是否绑定库存，已绑定项使用库存信息、未绑定项使用 BOM 信息；所有标签使用无二维码模板并统一标注「未匹配」。'
            : printModal.titleBagMode
              ? '当前为「BOM 大袋标题打印」模式：使用大字标题与描述模板，便于装袋后在外袋表面粘贴识别。'
              : undefined
        }
        onClose={() => setPrintModal({ open: false, mode: 'print', title: '', items: [], directBomMode: false, titleBagMode: false })}
        onConfirmCheckout={printModal.mode === 'checkout' ? () => executeBomCheckout() : undefined}
      />

      {/* BOM Receipt Print & Pre-Checkout Modal */}
      <ReceiptPrintModal
        open={receiptModal.open}
        mode={receiptModal.mode}
        title={receiptModal.title}
        order={receiptModal.order}
        onClose={() => setReceiptModal({ open: false, mode: 'print', title: '', order: null })}
        onConfirmCheckout={receiptModal.mode === 'checkout' ? () => executeBomCheckout() : undefined}
      />
    </div>
  );
};
