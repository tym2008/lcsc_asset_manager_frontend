import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  Printer,
  RefreshCw,
  Sliders,
  Usb,
  X,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { loadLabelConfig, saveLabelConfig } from '../sdk/labelConfigStore';
import {
  DEFAULT_PRINTER_SETTINGS,
  createBuiltinTemplates,
  type LabelDataItem,
  type LabelDpi,
  type LabelTemplate,
  type PrinterBrand,
  type PrinterSettings,
  type QtySource,
} from '../sdk/labelTemplates';
import { detectDtpWebPrinters, printLabels, type DtpWebPrinterOption } from '../sdk/printerManager';
import {
  mapGapTypeToPuquPaperType,
  PUQU_PAPER_TYPE_OPTIONS,
  puquBleClient,
} from '../sdk/puquWebBluetooth';
import { LabelPreviewCanvas } from './LabelPreviewCanvas';
import { LabelTemplateEditor } from './LabelTemplateEditor';
import { PuquBleConnectBar } from './PuquBleConnectBar';
import { PrintProgressBar } from './PrintProgressBar';

interface LabelPrintModalProps {
  open: boolean;
  mode: 'checkout' | 'print';
  title?: string;
  items: LabelDataItem[];
  presetTemplateId?: string;
  presetQtySource?: QtySource;
  forceNoQr?: boolean;
  forceStatusTagText?: string;
  modeNotice?: string;
  onClose: () => void;
  onConfirmCheckout?: () => Promise<void>;
}

const SPEED_LABELS = ['最慢 (0)', '较慢 (1)', '正常 (2)', '较快 (3)', '最快 (4)'];

export const LabelPrintModal: React.FC<LabelPrintModalProps> = ({
  open,
  mode,
  title,
  items,
  presetTemplateId,
  presetQtySource,
  forceNoQr = false,
  forceStatusTagText,
  modeNotice,
  onClose,
  onConfirmCheckout,
}) => {
  const { toast } = useToast();

  const [templates, setTemplates] = useState<LabelTemplate[]>(() => createBuiltinTemplates());
  const [printer, setPrinter] = useState<PrinterSettings>({ ...DEFAULT_PRINTER_SETTINGS });
  const [overrideTemplateId, setOverrideTemplateId] = useState<string>(presetTemplateId || '');
  const [editingTemplate, setEditingTemplate] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  // Printer connection status
  const [dtpAvailable, setDtpAvailable] = useState<boolean | null>(null);
  const [dtpPrinters, setDtpPrinters] = useState<DtpWebPrinterOption[]>([]);
  const [dtpChecking, setDtpChecking] = useState(false);

  // Selection & copies
  const [selectedMap, setSelectedMap] = useState<Record<number, boolean>>({});
  const [copiesMap, setCopiesMap] = useState<Record<number, number>>({});
  const [previewIdx, setPreviewIdx] = useState(0);

  // Print & checkout states
  const [printing, setPrinting] = useState(false);
  const [printProgress, setPrintProgress] = useState<{ done: number; total: number; detail?: string } | null>(null);
  const [printedCount, setPrintedCount] = useState(0);
  const [confirmingOut, setConfirmingOut] = useState(false);

  const checkDtp = useCallback(async () => {
    setDtpChecking(true);
    try {
      const res = await detectDtpWebPrinters();
      setDtpAvailable(res.available);
      setDtpPrinters(res.printers);
      if (res.available && res.printers.length > 0) {
        setPrinter((prev) =>
          prev.printerName && res.printers.some((p) => p.name === prev.printerName)
            ? prev
            : { ...prev, printerName: res.printers[0].name },
        );
      }
    } finally {
      setDtpChecking(false);
    }
  }, []);

  // Load config & reset item selection when modal opens
  useEffect(() => {
    if (!open) return;
    setEditingTemplate(false);
    setOverrideTemplateId(presetTemplateId || '');
    setPrintedCount(0);
    setPrintProgress(null);
    setPreviewIdx(0);

    const nextSel: Record<number, boolean> = {};
    const nextCop: Record<number, number> = {};
    items.forEach((it, idx) => {
      nextSel[idx] = true;
      nextCop[idx] = Math.max(1, Number(it.copies || 1));
    });
    setSelectedMap(nextSel);
    setCopiesMap(nextCop);

    loadLabelConfig().then((cfg) => {
      setTemplates(cfg.templates);
      setPrinter(
        presetQtySource
          ? { ...cfg.printer, qtySource: presetQtySource }
          : cfg.printer,
      );
      if (cfg.printer.brand === 'dtpweb') {
        void checkDtp();
      }
    });
  }, [open, items, checkDtp, presetTemplateId, presetQtySource]);

  // Escape key closes modal when idle
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !printing && !confirmingOut) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, printing, confirmingOut, onClose]);

  const baseTemplate = useMemo(() => {
    const targetId = overrideTemplateId || printer.activeTemplateId;
    return templates.find((t) => t.id === targetId) || templates[0];
  }, [templates, overrideTemplateId, printer.activeTemplateId]);

  const activeTemplate = useMemo(() => {
    if (!forceNoQr && !forceStatusTagText) return baseTemplate;
    let nextElements = baseTemplate.elements.map((el) => {
      if (forceNoQr && el.key === 'qr') {
        return { ...el, visible: false };
      }
      if (forceStatusTagText && el.key === 'statusTag') {
        return {
          ...el,
          visible: true,
          prefix: el.prefix?.trim() ? el.prefix : forceStatusTagText,
        };
      }
      return el;
    });
    if (forceStatusTagText && !nextElements.some((el) => el.key === 'statusTag')) {
      nextElements = [
        ...nextElements,
        {
          key: 'statusTag',
          label: '状态标记',
          visible: true,
          prefix: forceStatusTagText,
          x: Math.max(1.2, baseTemplate.widthMm - 10.5),
          y: 1.2,
          width: 8.8,
          height: 3.1,
          fontSizeMm: 2.0,
          bold: true,
          align: 'center',
        },
      ];
    }
    return { ...baseTemplate, elements: nextElements };
  }, [baseTemplate, forceNoQr, forceStatusTagText]);

  const selectedItems = useMemo(() => {
    return items
      .map((it, idx) => ({ ...it, copies: copiesMap[idx] || 1, _idx: idx }))
      .filter((it) => selectedMap[it._idx]);
  }, [items, selectedMap, copiesMap]);

  const allSelected = items.length > 0 && selectedItems.length === items.length;
  const focusedItem = items[previewIdx] || items[0] || {
    id: 0,
    model: 'CC0603KRX7R9BB103',
    productName: 'CAP CER 10nF 50V X7R 0603',
    partNo: 'C1591',
    category: 'Ceramic Capacitors',
    packageName: '0603',
    brand: 'YAGEO(国巨)',
    qty: 100,
    stock: 500,
    location: 'A1-02',
    mode: 'out',
  };

  if (!open) return null;

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      await saveLabelConfig(templates, printer);
      toast('标签模板与打印机配置已保存', 'success');
    } finally {
      setSavingConfig(false);
    }
  };

  const handlePrintSelected = async () => {
    if (selectedItems.length === 0) {
      toast('请先勾选至少 1 个需要打印的物料标签', 'warning');
      return;
    }
    const totalCopies = selectedItems.reduce((sum, it) => sum + Math.max(1, Math.min(50, Number(it.copies || 1))), 0);
    setPrinting(true);
    setPrintProgress({ done: 0, total: totalCopies, detail: '准备打印...' });
    try {
      await saveLabelConfig(templates, printer);
      await printLabels(selectedItems, activeTemplate, printer, (done, total, detail) => {
        setPrintProgress({ done, total, detail });
      });
      setPrintedCount((prev) => prev + totalCopies);
      toast(`已打印 ${totalCopies} 张标签`, 'success');
    } catch (e) {
      toast((e as Error).message || '打印失败', 'error');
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

  const busy = printing || confirmingOut;

  return (
    <div
      className="modal-backdrop"
      onClick={() => !busy && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="label-print-modal-title"
    >
      <div className="modal-box lg" style={{ maxWidth: 960 }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="modal-head" style={{ marginBottom: 12 }}>
          <div>
            <div id="label-print-modal-title" className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Printer size={18} style={{ color: 'var(--accent)' }} />
              <span>{title || (mode === 'checkout' ? '出库标签打印与确认' : '专用标签打印')}</span>
            </div>
            {mode === 'checkout' && (
              <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="badge badge-blue">① 先打印所需标签（支持全选）</span>
                <span>→</span>
                <span className="badge badge-gray">② 点击右下角「确认出库」扣减库存</span>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className={`btn btn-sm ${editingTemplate ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setEditingTemplate((v) => !v)}
              disabled={busy}
            >
              <Sliders size={13} /> {editingTemplate ? '返回打印面板' : '编辑模板'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '4px 6px' }}
              onClick={onClose}
              disabled={busy}
              aria-label="关闭弹窗"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {editingTemplate ? (
          <LabelTemplateEditor
            templates={templates}
            printer={overrideTemplateId ? { ...printer, activeTemplateId: activeTemplate.id } : printer}
            sampleItem={focusedItem}
            onChangeTemplates={setTemplates}
            onChangePrinter={(next) => {
              if (overrideTemplateId && next.activeTemplateId !== activeTemplate.id) {
                setOverrideTemplateId(next.activeTemplateId);
                setPrinter({ ...next, activeTemplateId: printer.activeTemplateId });
              } else {
                setPrinter(next);
              }
            }}
            onSaveConfig={handleSaveConfig}
            saving={savingConfig}
            compact
          />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.25fr) minmax(280px, 0.95fr)', gap: 14, alignItems: 'start' }}>
            {/* Left column: Printer settings + Printable queue */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Printer Driver & Params */}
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <span style={{ fontWeight: 600, fontSize: 13 }}>连接专用标签打印机</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {(
                      [
                        { id: 'dtpweb', label: '德佟 Detong' },
                        { id: 'puqu', label: '普趣 PUQU' },
                        { id: 'browser', label: '浏览器打印' },
                      ] as Array<{ id: PrinterBrand; label: string }>
                    ).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={`btn btn-sm ${printer.brand === b.id ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => {
                          setPrinter((prev) => ({
                            ...prev,
                            brand: b.id,
                            dpi: b.id === 'puqu' ? 300 : b.id === 'dtpweb' ? 203 : prev.dpi,
                          }));
                          if (b.id === 'dtpweb') void checkDtp();
                        }}
                      >
                        {b.id === 'puqu' ? <Bluetooth size={12} /> : b.id === 'dtpweb' ? <Usb size={12} /> : <Printer size={12} />}
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Driver-specific connection row */}
                {printer.brand === 'dtpweb' && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <select
                      className="select select-sm"
                      style={{ flex: 1, minWidth: 160 }}
                      value={printer.printerName}
                      onChange={(e) => setPrinter((prev) => ({ ...prev, printerName: e.target.value }))}
                    >
                      {dtpPrinters.length === 0 ? (
                        <option value="">
                          {dtpAvailable === false ? '未检测到 DTPWeb 打印助手' : '请先检测或连接德佟打印机'}
                        </option>
                      ) : (
                        dtpPrinters.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.label || p.name}
                          </option>
                        ))
                      )}
                    </select>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void checkDtp()} disabled={dtpChecking}>
                      <RefreshCw size={12} /> {dtpChecking ? '检测中...' : '刷新设备'}
                    </button>
                    <span className={`badge ${dtpAvailable && dtpPrinters.length > 0 ? 'badge-green' : 'badge-yellow'}`}>
                      {dtpAvailable && dtpPrinters.length > 0 ? `已就绪 (${dtpPrinters.length})` : dtpAvailable ? '助手在线/无设备' : '待启动助手'}
                    </span>
                  </div>
                )}

                {printer.brand === 'puqu' && (
                  <PuquBleConnectBar
                    gapType={printer.gapType}
                    onDetectedDpi={(detectedDpi) => setPrinter((prev) => ({ ...prev, dpi: detectedDpi }))}
                  />
                )}

                {printer.brand === 'browser' && (
                  <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                    将按精确毫米尺寸（{activeTemplate.widthMm}×{activeTemplate.heightMm}mm）生成矢量位图并调用系统打印对话框。
                  </div>
                )}

                {modeNotice && (
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: 'var(--accent-dim)',
                      border: '1px solid var(--accent)',
                      fontSize: 12,
                      color: 'var(--text1)',
                    }}
                  >
                    {modeNotice}
                  </div>
                )}

                {/* Template, DPI, Darkness, Speed */}
                <div className="form-grid" style={{ gap: 8 }}>
                  <div className="form-field">
                    <label className="form-label">标签模板尺寸</label>
                    <select
                      className="select select-sm"
                      value={overrideTemplateId || printer.activeTemplateId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        if (overrideTemplateId) {
                          setOverrideTemplateId(nextId);
                        } else {
                          setPrinter((prev) => ({ ...prev, activeTemplateId: nextId }));
                        }
                      }}
                    >
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">打印头分辨率</label>
                    <select
                      className="select select-sm"
                      value={printer.dpi}
                      onChange={(e) => setPrinter((prev) => ({ ...prev, dpi: Number(e.target.value) as LabelDpi }))}
                    >
                      <option value={203}>203 DPI（8点/mm）</option>
                      <option value={300}>300 DPI（12点/mm）</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">打印浓度：{printer.darkness}</label>
                    <input
                      type="range"
                      min={0}
                      max={14}
                      value={printer.darkness}
                      onChange={(e) => setPrinter((prev) => ({ ...prev, darkness: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">打印速度：{SPEED_LABELS[printer.speed] || printer.speed}</label>
                    <input
                      type="range"
                      min={0}
                      max={4}
                      value={printer.speed}
                      onChange={(e) => setPrinter((prev) => ({ ...prev, speed: Number(e.target.value) }))}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">左右偏移 (mm)（负左/正右）</label>
                    <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setPrinter((prev) => ({ ...prev, offsetX: Math.max(-20, Number((prev.offsetX - 0.5).toFixed(2))) }))}
                      >
                        -0.5
                      </button>
                      <input
                        type="number"
                        className="input input-sm mono"
                        style={{ textAlign: 'center' }}
                        step={0.5}
                        min={-20}
                        max={20}
                        value={printer.offsetX}
                        onChange={(e) => setPrinter((prev) => ({ ...prev, offsetX: Math.max(-20, Math.min(20, Number(e.target.value) || 0)) }))}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setPrinter((prev) => ({ ...prev, offsetX: Math.min(20, Number((prev.offsetX + 0.5).toFixed(2))) }))}
                      >
                        +0.5
                      </button>
                    </div>
                  </div>
                  <div className="form-field">
                    <label className="form-label">纸张类型（1~4）</label>
                    <select
                      className="select select-sm"
                      value={mapGapTypeToPuquPaperType(printer.gapType)}
                      onChange={(e) => {
                        const nextGap = Number(e.target.value) as 1 | 2 | 3 | 4;
                        setPrinter((prev) => ({ ...prev, gapType: nextGap }));
                        if (printer.brand === 'puqu' && puquBleClient.isGattAlive()) {
                          void puquBleClient.setPaperType(nextGap).catch(() => {});
                        }
                      }}
                    >
                      {PUQU_PAPER_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {printer.brand === 'puqu' && (
                    <div className="form-field">
                      <label className="form-label">蓝牙发送间隔 (ms)</label>
                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            setPrinter((prev) => ({
                              ...prev,
                              bleIntervalMs: Math.max(0, (Number(prev.bleIntervalMs ?? 1700) || 0) - 200),
                            }))
                          }
                        >
                          -200
                        </button>
                        <input
                          type="number"
                          className="input input-sm mono"
                          style={{ textAlign: 'center' }}
                          step={100}
                          min={0}
                          max={10000}
                          value={printer.bleIntervalMs ?? 1700}
                          onChange={(e) => {
                            const raw = Number(e.target.value);
                            setPrinter((prev) => ({
                              ...prev,
                              bleIntervalMs: Number.isFinite(raw) ? Math.max(0, Math.min(10000, Math.round(raw))) : 0,
                            }));
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            setPrinter((prev) => ({
                              ...prev,
                              bleIntervalMs: Math.min(10000, (Number(prev.bleIntervalMs ?? 1700) || 0) + 200),
                            }))
                          }
                        >
                          +200
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Selectable Print Items List */}
              <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                <div
                  style={{
                    padding: '8px 12px',
                    background: 'var(--surface2)',
                    borderBottom: '1px solid var(--border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 12,
                  }}
                >
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const next: Record<number, boolean> = {};
                        items.forEach((_, idx) => {
                          next[idx] = checked;
                        });
                        setSelectedMap(next);
                      }}
                    />
                    <span>全选待打印物料（{selectedItems.length} / {items.length}）</span>
                  </label>
                  {printedCount > 0 && (
                    <span className="badge badge-green" style={{ gap: 4 }}>
                      <CheckCircle2 size={11} /> 本轮已发送 {printedCount} 张
                    </span>
                  )}
                </div>

                <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                  {items.map((it, idx) => {
                    const checked = Boolean(selectedMap[idx]);
                    const focused = idx === previewIdx;
                    return (
                      <div
                        key={`${it.id}-${idx}`}
                        onClick={() => setPreviewIdx(idx)}
                        style={{
                          padding: '8px 12px',
                          borderBottom: idx === items.length - 1 ? 'none' : '1px solid var(--border)',
                          background: focused ? 'var(--accent-dim)' : undefined,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0, flex: 1 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            style={{ marginTop: 3 }}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setSelectedMap((prev) => ({ ...prev, [idx]: e.target.checked }))}
                          />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span>{it.model || it.productName || '-'}</span>
                              {it.partNo && <span className="badge badge-blue mono" style={{ fontSize: 10 }}>{it.partNo}</span>}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 2 }}>
                              {[
                                it.productName || '',
                                it.category ? `类别:${it.category}` : '',
                                it.packageName ? `封装:${it.packageName}` : '',
                                it.brand ? `品牌:${it.brand}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </div>
                        </div>

                        <div
                          style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>
                            数量:{it.qty}
                          </span>
                          <input
                            type="number"
                            className="input input-sm mono"
                            style={{ width: 52, textAlign: 'center' }}
                            min={1}
                            max={50}
                            value={copiesMap[idx] || 1}
                            onChange={(e) =>
                              setCopiesMap((prev) => ({ ...prev, [idx]: Math.max(1, Math.min(50, Number(e.target.value) || 1)) }))
                            }
                            title="打印份数"
                          />
                          <span style={{ fontSize: 11, color: 'var(--text3)' }}>份</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right column: WYSIWYG Label Preview + Data Summary */}
            <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 700, fontSize: 13 }}>标签效果预览</span>
                <span style={{ fontSize: 11, color: 'var(--text2)' }}>点击左侧行切换预览</span>
              </div>

              <LabelPreviewCanvas
                item={focusedItem}
                template={activeTemplate}
                dpi={printer.dpi}
                qtySource={printer.qtySource}
                maxDisplayWidth={320}
              />

              <div
                style={{
                  fontSize: 12,
                  background: 'var(--surface2)',
                  borderRadius: 8,
                  padding: '8px 10px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: '4px 10px',
                }}
              >
                <div>物料名称：<strong>{focusedItem.productName || focusedItem.model || '-'}</strong></div>
                <div>商品编号：<strong className="mono">{focusedItem.partNo || focusedItem.partCode || '-'}</strong></div>
                <div>商品类别：<strong>{focusedItem.category || '-'}</strong></div>
                <div>封装：<strong>{focusedItem.packageName || '-'}</strong></div>
                <div>品牌：<strong>{focusedItem.brand || '-'}</strong></div>
                <div>数量：<strong className="mono">{printer.qtySource === 'stock' ? focusedItem.stock : focusedItem.qty}</strong></div>
              </div>
            </div>
          </div>
        )}

        {/* Google Material Dialog Action Bar */}
        <div className="modal-foot" style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 16, gap: 12, flexWrap: 'wrap' }}>
          {printProgress ? (
            <PrintProgressBar
              done={printProgress.done}
              total={printProgress.total}
              detail={printProgress.detail}
            />
          ) : (
            <div style={{ fontSize: 12, color: 'var(--text2)' }}>
              {mode === 'checkout'
                ? '可先打印标签，也可跳过打印直接确认出库'
                : '支持德佟 DTPWeb、普趣蓝牙 BLE 及系统打印'}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {mode === 'checkout' ? (
              <>
                <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
                  取消出库
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
                  onClick={() => void handlePrintSelected()}
                  disabled={busy || selectedItems.length === 0}
                >
                  <Printer size={14} /> {printing ? '打印中...' : `打印标签 (${selectedItems.length})`}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleConfirmStep()}
                  disabled={busy}
                >
                  <CheckCircle2 size={14} /> {confirmingOut ? '出库中...' : printedCount > 0 ? '确认出库' : '下一步：确认出库'}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
                  关闭
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handlePrintSelected()}
                  disabled={busy || selectedItems.length === 0}
                >
                  <Printer size={14} /> {printing ? '打印中...' : `立即打印 (${selectedItems.length})`}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
