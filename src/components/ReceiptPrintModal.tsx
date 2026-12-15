import React, { useEffect, useMemo, useState } from 'react';
import { Printer, ReceiptText, X } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { loadReceiptConfig, saveReceiptConfig } from '../sdk/receiptConfigStore';
import { printReceiptOrder } from '../sdk/receiptPrinterManager';
import {
  DEFAULT_RECEIPT_PRINTER_SETTINGS,
  createBuiltinReceiptTemplates,
  type ReceiptOrderData,
  type ReceiptPrinterSettings,
  type ReceiptTemplate,
} from '../sdk/receiptTemplates';
import { ReceiptPreviewCanvas } from './ReceiptPreviewCanvas';
import { ReceiptPrinterSettingsPanel } from './ReceiptPrinterSettingsPanel';
import { PrintProgressBar } from './PrintProgressBar';

interface ReceiptPrintModalProps {
  open: boolean;
  mode: 'checkout' | 'print';
  title: string;
  order: ReceiptOrderData | null;
  onClose: () => void;
  onConfirmCheckout?: () => Promise<void>;
}

export const ReceiptPrintModal: React.FC<ReceiptPrintModalProps> = ({
  open,
  mode,
  title,
  order,
  onClose,
  onConfirmCheckout,
}) => {
  const { toast } = useToast();
  const [templates, setTemplates] = useState<ReceiptTemplate[]>(() => createBuiltinReceiptTemplates());
  const [printer, setPrinter] = useState<ReceiptPrinterSettings>({ ...DEFAULT_RECEIPT_PRINTER_SETTINGS });
  const [remarkOverride, setRemarkOverride] = useState('');
  const [selectedIdxMap, setSelectedIdxMap] = useState<Record<number, boolean>>({});
  const [savingConfig, setSavingConfig] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printProgress, setPrintProgress] = useState<{ done: number; total: number; detail?: string } | null>(null);
  const [confirmingOut, setConfirmingOut] = useState(false);
  const [printed, setPrinted] = useState(false);

  useEffect(() => {
    if (!open || !order) return;
    setPrinted(false);
    setRemarkOverride(order.remark || '');
    const initSel: Record<number, boolean> = {};
    order.items.forEach((_, idx) => {
      initSel[idx] = true;
    });
    setSelectedIdxMap(initSel);
    loadReceiptConfig().then((cfg) => {
      setTemplates(cfg.templates);
      setPrinter(cfg.printer);
    });
  }, [open, order]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === printer.activeTemplateId) || templates[0],
    [templates, printer.activeTemplateId],
  );

  const effectiveOrder = useMemo<ReceiptOrderData | null>(() => {
    if (!order) return null;
    return {
      ...order,
      remark: remarkOverride,
      items: order.items.filter((_, idx) => selectedIdxMap[idx]),
    };
  }, [order, remarkOverride, selectedIdxMap]);

  if (!open || !order || !effectiveOrder) return null;

  const busy = printing || confirmingOut;

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      await saveReceiptConfig(templates, printer);
      toast('小票模板与打印机配置已保存', 'success');
    } finally {
      setSavingConfig(false);
    }
  };

  const handlePrint = async () => {
    if (effectiveOrder.items.length === 0) {
      toast('请至少勾选 1 条出库物料明细', 'warning');
      return;
    }
    setPrinting(true);
    setPrintProgress({ done: 0, total: 1, detail: '准备发送小票...' });
    try {
      await saveReceiptConfig(templates, printer);
      await printReceiptOrder(effectiveOrder, activeTemplate, printer, (done, total, detail) => {
        setPrintProgress({ done, total, detail });
      });
      setPrinted(true);
      toast(`已发送出库小票到打印机（共 ${effectiveOrder.items.length} 项）`, 'success');
    } catch (e) {
      toast((e as Error).message || '打印小票失败', 'error');
    } finally {
      setPrinting(false);
      setPrintProgress(null);
    }
  };

  const handleConfirmStep = async () => {
    if (!onConfirmCheckout || confirmingOut) return;
    setConfirmingOut(true);
    try {
      await onConfirmCheckout();
      onClose();
    } catch (e) {
      toast((e as Error).message || '出库执行失败', 'error');
    } finally {
      setConfirmingOut(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div
        className="modal-box"
        style={{ maxWidth: 940, width: '96vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column', gap: 12 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ReceiptText size={17} color="var(--accent)" />
            <div className="modal-title">{title}</div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={busy}>
            <X size={15} />
          </button>
        </div>

        <ReceiptPrinterSettingsPanel
          templates={templates}
          printer={printer}
          onChangePrinter={setPrinter}
          onSaveConfig={handleSaveConfig}
          savingConfig={savingConfig}
        />

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 310px',
            gap: 14,
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          {/* Left: Item list selection + remark */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
            <div className="form-field">
              <label className="form-label">小票备注（可在打印前补充）</label>
              <input
                className="input input-sm"
                value={remarkOverride}
                onChange={(e) => setRemarkOverride(e.target.value)}
                placeholder="例如：生产领料单号 / 领料人..."
              />
            </div>

            <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <div
                style={{
                  padding: '8px 12px',
                  background: 'var(--surface2)',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <span>出库小票明细（已选 {effectiveOrder.items.length} / {order.items.length} 项）</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '1px 6px', fontSize: 11 }}
                  onClick={() => {
                    const allChecked = effectiveOrder.items.length === order.items.length;
                    const next: Record<number, boolean> = {};
                    order.items.forEach((_, idx) => {
                      next[idx] = !allChecked;
                    });
                    setSelectedIdxMap(next);
                  }}
                >
                  {effectiveOrder.items.length === order.items.length ? '全不选' : '全选'}
                </button>
              </div>
              <div style={{ overflowY: 'auto', flex: 1 }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ width: 32 }}></th>
                      <th>型号 / 名称</th>
                      <th>编码 / 封装</th>
                      <th style={{ textAlign: 'right' }}>出库</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((it, idx) => (
                      <tr key={idx}>
                        <td>
                          <input
                            type="checkbox"
                            checked={Boolean(selectedIdxMap[idx])}
                            onChange={(e) =>
                              setSelectedIdxMap((prev) => ({ ...prev, [idx]: e.target.checked }))
                            }
                          />
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: 12 }}>{it.model}</div>
                          {it.productName && it.productName !== it.model && (
                            <div style={{ fontSize: 11, color: 'var(--text2)' }}>{it.productName}</div>
                          )}
                        </td>
                        <td style={{ fontSize: 11, color: 'var(--text2)' }}>
                          <div>{it.partNo || '-'}</div>
                          <div>{[it.packageName, it.brand].filter(Boolean).join(' · ') || '-'}</div>
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: 'var(--red)' }}>
                          -{it.qty}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Right: Live Receipt Canvas Preview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 700 }}>购物小票实时预览</div>
            <ReceiptPreviewCanvas
              order={effectiveOrder.items.length > 0 ? effectiveOrder : { ...order, items: [] }}
              template={activeTemplate}
              dpi={printer.dpi}
              maxDisplayWidth={280}
              maxContainerHeight={360}
            />
          </div>
        </div>

        <div className="modal-foot" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          {printProgress ? (
            <PrintProgressBar
              done={printProgress.done}
              total={printProgress.total}
              detail={printProgress.detail}
            />
          ) : (
            <div style={{ fontSize: 12, color: 'var(--text2)' }}>
              {printed ? '已完成小票发送，可直接确认出库或关闭。' : '支持 50mm 连续小票纸自适应长度输出，可调偏移补偿。'}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handlePrint()}
              disabled={busy || effectiveOrder.items.length === 0}
            >
              <Printer size={14} /> {printing ? '打印中...' : printed ? '重新打印小票' : '打印出库小票'}
            </button>
            {mode === 'checkout' && onConfirmCheckout && (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void handleConfirmStep()}
                disabled={busy}
              >
                {confirmingOut ? '出库提交中...' : printed ? '完成出库' : '跳过打印直接出库'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
