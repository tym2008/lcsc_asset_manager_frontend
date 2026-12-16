import React, { useEffect, useMemo, useState } from 'react';
import { Layers, Play, Printer, ReceiptText, RotateCcw, X } from 'lucide-react';
import type { LabelDataItem } from '../sdk/labelTemplates';
import type { ReceiptItemEntry } from '../sdk/receiptTemplates';
import { formatPartCode } from '../utils/scanDecoder';

export type BomLossMode = 'none' | 'percent' | 'fixed' | 'manual';
export type BomCheckoutMode = 'all_or_nothing' | 'partial';

export interface BomCheckoutLinePlan {
  itemId: number;
  partId: number;
  internalId: number;
  model: string;
  productName: string;
  partNo: string;
  category: string;
  packageName: string;
  brand: string;
  location: string;
  remark: string;
  unitQty: number;
  baseQty: number;
  formulaQty: number;
  actualQty: number;
  stock: number;
  matched: boolean;
  isManualOverride: boolean;
}

export interface BomCheckoutPlan {
  copies: number;
  lossMode: BomLossMode;
  lossValue: number;
  checkoutMode: BomCheckoutMode;
  itemQtys: Record<number, number>;
  lines: BomCheckoutLinePlan[];
  labelItems: LabelDataItem[];
  receiptItems: ReceiptItemEntry[];
}

interface BomCheckoutModalProps {
  open: boolean;
  projectName: string;
  items: Array<Record<string, unknown>>;
  initialCopies: number;
  initialMode: BomCheckoutMode;
  initialFocus?: 'checkout' | 'receipt' | 'label';
  onClose: () => void;
  onDirectCheckout: (plan: BomCheckoutPlan) => Promise<void>;
  onProceedReceipt: (plan: BomCheckoutPlan) => void;
  onProceedLabels: (plan: BomCheckoutPlan) => void;
}

function computeFormulaQty(baseQty: number, lossMode: BomLossMode, lossValue: number): number {
  if (lossMode === 'percent') {
    const pct = Math.max(0, Math.min(500, Number(lossValue) || 0));
    return baseQty + Math.ceil((baseQty * pct) / 100);
  }
  if (lossMode === 'fixed') {
    const extra = Math.max(0, Math.min(100000, Math.round(Number(lossValue) || 0)));
    return baseQty + extra;
  }
  return baseQty;
}

export const BomCheckoutModal: React.FC<BomCheckoutModalProps> = ({
  open,
  projectName,
  items,
  initialCopies,
  initialMode,
  initialFocus = 'checkout',
  onClose,
  onDirectCheckout,
  onProceedReceipt,
  onProceedLabels,
}) => {
  const [copies, setCopies] = useState(Math.max(1, initialCopies || 1));
  const [lossMode, setLossMode] = useState<BomLossMode>('none');
  const [lossValue, setLossValue] = useState<string>('5');
  const [checkoutMode, setCheckoutMode] = useState<BomCheckoutMode>(initialMode || 'all_or_nothing');
  const [manualOverrides, setManualOverrides] = useState<Record<number, number>>({});
  const [searchText, setSearchText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCopies(Math.max(1, Math.min(999, initialCopies || 1)));
    setLossValue('5');
    setCheckoutMode(initialMode || 'all_or_nothing');
    const initOverrides: Record<number, number> = {};
    items.forEach((it) => {
      const id = Number(it.id || 0);
      if (id > 0 && it.total_qty_override !== null && it.total_qty_override !== undefined) {
        initOverrides[id] = Math.max(0, Number(it.total_qty_override));
      }
    });
    setLossMode(Object.keys(initOverrides).length > 0 ? 'manual' : 'none');
    setManualOverrides(initOverrides);
    setSearchText('');
  }, [open, initialCopies, initialMode, items]);

  const numericLossValue = useMemo(() => {
    if (lossMode === 'none' || lossMode === 'manual') return 0;
    return Math.max(0, Number(lossValue) || 0);
  }, [lossMode, lossValue]);

  const lines = useMemo<BomCheckoutLinePlan[]>(() => {
    return items.map((it) => {
      const itemId = Number(it.id || 0);
      const partObj = (it.part && typeof it.part === 'object' ? it.part : null) as Record<string, unknown> | null;
      const matched = Number(partObj?.id || 0) > 0 && String(it.status || '') !== 'unbound';
      const partId = Number(partObj?.id || 0);
      const internalId = Number(partObj?.internal_id || 0);
      const unitQty = Math.max(1, Number(it.qty || 1));
      const baseQty = unitQty * copies;
      const formulaQty = computeFormulaQty(baseQty, lossMode, numericLossValue);
      const hasOverride = Object.prototype.hasOwnProperty.call(manualOverrides, itemId);
      const actualQty = hasOverride ? Math.max(0, manualOverrides[itemId]) : formulaQty;

      return {
        itemId,
        partId,
        internalId,
        model: String(partObj?.model || it.model || ''),
        productName: String(partObj?.product_name || partObj?.model || it.model || ''),
        partNo: String(partObj?.platform_part_no || it.platform_part_no || ''),
        category: String(partObj?.product_type || ''),
        packageName: String(partObj?.package || ''),
        brand: String(partObj?.brand || ''),
        location: String(partObj?.location || ''),
        remark: String(it.reference || it.designator || it.remark || ''),
        unitQty,
        baseQty,
        formulaQty,
        actualQty,
        stock: Number(partObj?.stock ?? it.stock ?? 0),
        matched,
        isManualOverride: hasOverride,
      };
    });
  }, [items, copies, lossMode, numericLossValue, manualOverrides]);

  const filteredLines = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return lines;
    return lines.filter(
      (ln) =>
        ln.model.toLowerCase().includes(q) ||
        ln.partNo.toLowerCase().includes(q) ||
        ln.productName.toLowerCase().includes(q) ||
        ln.remark.toLowerCase().includes(q),
    );
  }, [lines, searchText]);

  const stats = useMemo(() => {
    let activeCount = 0;
    let skippedCount = 0;
    let totalBase = 0;
    let totalActual = 0;
    let unmatchedBlocking = 0;
    let insufficientCount = 0;

    lines.forEach((ln) => {
      if (ln.actualQty <= 0) {
        skippedCount++;
        return;
      }
      activeCount++;
      totalBase += ln.baseQty;
      totalActual += ln.actualQty;
      if (!ln.matched) {
        unmatchedBlocking++;
      } else if (ln.stock < ln.actualQty) {
        insufficientCount++;
      }
    });

    return {
      activeCount,
      skippedCount,
      totalBase,
      totalActual,
      totalSpareDelta: totalActual - totalBase,
      unmatchedBlocking,
      insufficientCount,
      overrideCount: Object.keys(manualOverrides).length,
    };
  }, [lines, manualOverrides]);

  if (!open) return null;

  const buildCheckoutPlan = (): BomCheckoutPlan => {
    const itemQtys: Record<number, number> = {};
    lines.forEach((ln) => {
      itemQtys[ln.itemId] = ln.actualQty;
    });
    const activeLines = lines.filter((ln) => ln.actualQty > 0 && ln.matched);
    const labelItems: LabelDataItem[] = activeLines.map((ln) => ({
      id: ln.partId,
      internalId: ln.internalId,
      partCode: ln.internalId > 0 ? formatPartCode(ln.internalId) : undefined,
      model: ln.model,
      productName: ln.productName,
      partNo: ln.partNo,
      category: ln.category,
      packageName: ln.packageName,
      brand: ln.brand,
      qty: ln.actualQty,
      stock: ln.stock,
      location: ln.location,
      remark: ln.remark,
      mode: 'bom',
      copies: 1,
    }));
    const receiptItems: ReceiptItemEntry[] = activeLines.map((ln) => ({
      partId: ln.partId,
      model: ln.model,
      productName: ln.productName,
      partNo: ln.partNo,
      packageName: ln.packageName,
      brand: ln.brand,
      location: ln.location,
      qty: ln.actualQty,
      stockAfter: Math.max(0, ln.stock - ln.actualQty),
      remark: ln.remark,
    }));

    return {
      copies,
      lossMode,
      lossValue: numericLossValue,
      checkoutMode,
      itemQtys,
      lines,
      labelItems,
      receiptItems,
    };
  };

  const setLineActualQty = (line: BomCheckoutLinePlan, nextQty: number) => {
    const safeQty = Math.max(0, Math.min(1000000, Math.round(nextQty)));
    setManualOverrides((prev) => ({
      ...prev,
      [line.itemId]: safeQty,
    }));
  };

  const resetLineOverride = (itemId: number) => {
    setManualOverrides((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  };

  const handleDirectSubmit = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onDirectCheckout(buildCheckoutPlan());
    } finally {
      setSubmitting(false);
    }
  };

  const handleLossModeSwitch = (nextMode: BomLossMode) => {
    setLossMode(nextMode);
    if (nextMode === 'fixed' && Number(lossValue) === 5) {
      setLossValue('2');
    } else if (nextMode === 'percent' && Number(lossValue) === 2) {
      setLossValue('5');
    }
  };

  const canProceed = stats.activeCount > 0 && stats.unmatchedBlocking === 0;

  return (
    <div className="modal-backdrop" onClick={() => !submitting && onClose()}>
      <div
        className="modal-box"
        style={{ maxWidth: 1060, width: '96vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column', gap: 12 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Layers size={18} color="var(--accent)" />
            <div className="modal-title">BOM 出库核对 · {projectName}</div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={submitting}>
            <X size={15} />
          </button>
        </div>

        {/* Batch Controls: Copies + Loss Mode + Checkout Strategy */}
        <div
          style={{
            padding: 12,
            borderRadius: 8,
            background: 'var(--surface2)',
            border: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {/* Copies */}
            <div className="form-field" style={{ minWidth: 145 }}>
              <label className="form-label">出库套数</label>
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setCopies((c) => Math.max(1, c - 1))}
                >
                  -
                </button>
                <input
                  className="input input-sm mono"
                  type="number"
                  min={1}
                  max={999}
                  style={{ width: 64, textAlign: 'center' }}
                  value={copies}
                  onChange={(e) => setCopies(Math.max(1, Math.min(999, Number(e.target.value) || 1)))}
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setCopies((c) => Math.min(999, c + 1))}
                >
                  +
                </button>
              </div>
            </div>

            {/* Loss Mode */}
            <div className="form-field" style={{ flex: 1, minWidth: 260 }}>
              <label className="form-label">备损模式</label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(
                  [
                    { id: 'none', label: '无备损' },
                    { id: 'percent', label: '按百分比 (%)' },
                    { id: 'fixed', label: '按固定数量 (+件)' },
                    { id: 'manual', label: '手动调节' },
                  ] as Array<{ id: BomLossMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`btn btn-sm ${lossMode === m.id ? 'btn-primary' : 'btn-ghost'}`}
                    onClick={() => handleLossModeSwitch(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Loss Value Input */}
            {(lossMode === 'percent' || lossMode === 'fixed') && (
              <div className="form-field" style={{ minWidth: 210 }}>
                <label className="form-label">
                  {lossMode === 'percent' ? '备损比例（% · 向上取整）' : '每项固定备损（+件）'}
                </label>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <input
                    className="input input-sm mono"
                    type="number"
                    min={0}
                    max={lossMode === 'percent' ? 500 : 10000}
                    step={lossMode === 'percent' ? 1 : 1}
                    style={{ width: 76 }}
                    value={lossValue}
                    onChange={(e) => setLossValue(e.target.value)}
                  />
                  {(lossMode === 'percent' ? [3, 5, 10] : [1, 2, 5]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '3px 7px', fontSize: 11 }}
                      onClick={() => setLossValue(String(preset))}
                    >
                      {lossMode === 'percent' ? `${preset}%` : `+${preset}`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Checkout Strategy */}
            <div className="form-field" style={{ minWidth: 150 }}>
              <label className="form-label">库存不足策略</label>
              <select
                className="select select-sm"
                value={checkoutMode}
                onChange={(e) => setCheckoutMode(e.target.value as BomCheckoutMode)}
              >
                <option value="all_or_nothing">严格齐套出库</option>
                <option value="partial">允许部分出库</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
            <span style={{ color: 'var(--text2)' }}>
              {lossMode === 'manual'
                ? '手动调节模式：请在下方列表逐项修改「实际出库数量」，设为 0 表示跳过该物料。'
                : '提示：无论哪种备损模式，均可在下方直接微调任意物料的实际出库数量。'}
            </span>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="input input-sm"
                style={{ width: 180 }}
                placeholder="筛选型号 / 编号 / 位号..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
              {stats.overrideCount > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setManualOverrides({})}
                >
                  <RotateCcw size={12} /> 重置 {stats.overrideCount} 项微调
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Per-item adjustable checkout table */}
        <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 38 }}>#</th>
                  <th>型号 / 物料名称</th>
                  <th>编号 / 封装</th>
                  <th style={{ textAlign: 'right' }}>单套</th>
                  <th style={{ textAlign: 'right' }}>套数需求</th>
                  <th style={{ textAlign: 'right' }}>备损/差额</th>
                  <th style={{ textAlign: 'center', width: 165 }}>实际出库数量</th>
                  <th style={{ textAlign: 'right' }}>当前库存</th>
                  <th>状态</th>
                </tr>
              </thead>
              <tbody>
                {filteredLines.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: 20, color: 'var(--text2)' }}>
                      暂无匹配物料
                    </td>
                  </tr>
                ) : (
                  filteredLines.map((ln, idx) => {
                    const diff = ln.actualQty - ln.baseQty;
                    const isSkipped = ln.actualQty === 0;
                    const badgeCls = !ln.matched
                      ? isSkipped
                        ? 'badge-gray'
                        : 'badge-red'
                      : isSkipped
                        ? 'badge-gray'
                        : ln.stock >= ln.actualQty
                          ? 'badge-green'
                          : 'badge-yellow';
                    const statusText = isSkipped
                      ? '已跳过'
                      : !ln.matched
                        ? '未匹配'
                        : ln.stock >= ln.actualQty
                          ? '库存充足'
                          : `缺 ${ln.actualQty - ln.stock}`;

                    return (
                      <tr key={ln.itemId || idx} style={{ opacity: isSkipped ? 0.55 : 1 }}>
                        <td className="mono" style={{ fontSize: 11, color: 'var(--text2)' }}>
                          {idx + 1}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: 12 }}>{ln.model || '-'}</div>
                          {ln.productName && ln.productName !== ln.model && (
                            <div style={{ fontSize: 11, color: 'var(--text2)' }}>{ln.productName}</div>
                          )}
                          {ln.remark && (
                            <div style={{ fontSize: 10, color: 'var(--text3)' }}>位号/备注: {ln.remark}</div>
                          )}
                        </td>
                        <td style={{ fontSize: 11, color: 'var(--text2)' }}>
                          <div className="mono">{ln.partNo || '-'}</div>
                          <div>{[ln.packageName, ln.brand].filter(Boolean).join(' · ') || '-'}</div>
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontSize: 12 }}>
                          {ln.unitQty}
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontSize: 12 }}>
                          {ln.baseQty}
                        </td>
                        <td
                          className="mono"
                          style={{
                            textAlign: 'right',
                            fontSize: 12,
                            fontWeight: diff !== 0 ? 700 : 400,
                            color: diff > 0 ? 'var(--accent)' : diff < 0 ? 'var(--red)' : 'var(--text2)',
                          }}
                        >
                          {diff > 0 ? `+${diff}` : diff}
                        </td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '2px 6px' }}
                              onClick={() => setLineActualQty(ln, ln.actualQty - 1)}
                            >
                              -
                            </button>
                            <input
                              className="input input-sm mono"
                              type="number"
                              min={0}
                              max={1000000}
                              style={{
                                width: 68,
                                textAlign: 'center',
                                fontWeight: 700,
                                borderColor: ln.isManualOverride ? 'var(--accent)' : undefined,
                              }}
                              value={ln.actualQty}
                              onChange={(e) => setLineActualQty(ln, Number(e.target.value) || 0)}
                            />
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: '2px 6px' }}
                              onClick={() => setLineActualQty(ln, ln.actualQty + 1)}
                            >
                              +
                            </button>
                            {ln.isManualOverride && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '2px 5px', fontSize: 10 }}
                                title={`恢复为公式值 (${ln.formulaQty})`}
                                onClick={() => resetLineOverride(ln.itemId)}
                              >
                                <RotateCcw size={11} />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontSize: 12 }}>
                          {ln.matched ? ln.stock : '-'}
                        </td>
                        <td>
                          <span className={`badge ${badgeCls}`}>{statusText}</span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Summary & Actions Footer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: 12,
              padding: '8px 12px',
              borderRadius: 6,
              background: 'var(--surface2)',
            }}
          >
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <span>
                出库项数：<strong>{stats.activeCount}</strong> 项
                {stats.skippedCount > 0 && `（跳过 ${stats.skippedCount} 项）`}
              </span>
              <span>
                基础套数需求：<strong className="mono">{stats.totalBase}</strong>
              </span>
              <span>
                备损/调节差额：
                <strong className="mono" style={{ color: stats.totalSpareDelta > 0 ? 'var(--accent)' : undefined }}>
                  {stats.totalSpareDelta >= 0 ? `+${stats.totalSpareDelta}` : stats.totalSpareDelta}
                </strong>
              </span>
              <span>
                本次实际出库总量：<strong className="mono" style={{ color: 'var(--red)' }}>{stats.totalActual}</strong>
              </span>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {stats.unmatchedBlocking > 0 && (
                <span className="badge badge-red">
                  有 {stats.unmatchedBlocking} 项未匹配库存（请先绑定或将实出调为 0）
                </span>
              )}
              {stats.insufficientCount > 0 && (
                <span className="badge badge-yellow">
                  {stats.insufficientCount} 项库存不足（{checkoutMode === 'partial' ? '将按可用库存扣减' : '严格模式将拦截'}）
                </span>
              )}
            </div>
          </div>

          <div className="modal-foot" style={{ justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 0 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
              取消
            </button>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn ${initialFocus === 'label' ? 'btn-primary' : 'btn-ghost'}`}
                disabled={submitting || !canProceed}
                onClick={() => onProceedLabels(buildCheckoutPlan())}
              >
                <Printer size={14} /> 打印标签并出库
              </button>
              <button
                type="button"
                className={`btn ${initialFocus === 'receipt' ? 'btn-primary' : 'btn-ghost'}`}
                disabled={submitting || !canProceed}
                onClick={() => onProceedReceipt(buildCheckoutPlan())}
              >
                <ReceiptText size={14} /> 打印小票并出库
              </button>
              <button
                type="button"
                className={`btn ${initialFocus === 'checkout' ? 'btn-success' : 'btn-primary'}`}
                disabled={submitting || !canProceed}
                onClick={() => void handleDirectSubmit()}
              >
                <Play size={14} /> {submitting ? '出库提交中...' : '直接确认出库'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
