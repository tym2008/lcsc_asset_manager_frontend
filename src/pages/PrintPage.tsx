import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bluetooth,
  CheckCircle2,
  Printer,
  RefreshCw,
  Save,
  Sliders,
  Usb,
} from 'lucide-react';
import { apiGet } from '../api/client';
import { LabelPreviewCanvas } from '../components/LabelPreviewCanvas';
import { LabelTemplateEditor } from '../components/LabelTemplateEditor';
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
} from '../sdk/labelTemplates';
import { detectDtpWebPrinters, printLabels, type DtpWebPrinterOption } from '../sdk/printerManager';
import {
  mapGapTypeToPuquPaperType,
  PUQU_PAPER_TYPE_OPTIONS,
  puquBleClient,
} from '../sdk/puquWebBluetooth';
import { PuquBleConnectBar } from '../components/PuquBleConnectBar';
import { PrintProgressBar } from '../components/PrintProgressBar';

interface PrintPart {
  id: number;
  internal_id: number;
  part_code: string;
  model: string;
  product_name: string;
  package: string;
  brand: string;
  product_type: string;
  category_names?: string[];
  platform_part_no: string;
  customer_part_no: string;
  stock: number;
  damaged: number;
  location: string;
  pname: string;
  pcode: string;
}

const SPEED_LABELS = ['最慢 (0)', '较慢 (1)', '正常 (2)', '较快 (3)', '最快 (4)'];

const SAMPLE_DEMO_ITEM: LabelDataItem = {
  id: 1,
  internalId: 1001,
  partCode: 'P001001',
  model: 'CC0603KRX7R9BB103',
  productName: 'CAP CER 10nF 50V X7R 0603',
  partNo: 'C1591',
  category: 'Ceramic Capacitors',
  packageName: '0603',
  brand: 'YAGEO(国巨)',
  qty: 100,
  stock: 500,
  location: 'A1-03',
  remark: 'BOM测试示例',
  mode: 'out',
  copies: 1,
};

export const PrintPage: React.FC = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const idsParam = searchParams.get('ids') || '';
  const [parts, setParts] = useState<PrintPart[]>([]);
  const [loading, setLoading] = useState(Boolean(idsParam));
  const [activeTab, setActiveTab] = useState<'print' | 'template'>(idsParam ? 'print' : 'template');

  const [labelType, setLabelType] = useState<'in' | 'out'>((searchParams.get('label_type') as 'in' | 'out') || 'out');
  const [qtyInput, setQtyInput] = useState(searchParams.get('qty') || '1');
  const [remarkInput, setRemarkInput] = useState(searchParams.get('remark') || '');

  const [templates, setTemplates] = useState<LabelTemplate[]>(() => createBuiltinTemplates());
  const [printer, setPrinter] = useState<PrinterSettings>({ ...DEFAULT_PRINTER_SETTINGS });
  const [savingConfig, setSavingConfig] = useState(false);

  const [dtpAvailable, setDtpAvailable] = useState<boolean | null>(null);
  const [dtpPrinters, setDtpPrinters] = useState<DtpWebPrinterOption[]>([]);
  const [dtpChecking, setDtpChecking] = useState(false);

  const [printing, setPrinting] = useState(false);
  const [printProgress, setPrintProgress] = useState<{ done: number; total: number; detail?: string } | null>(null);
  const [previewIdx, setPreviewIdx] = useState(0);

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

  useEffect(() => {
    loadLabelConfig().then((cfg) => {
      setTemplates(cfg.templates);
      setPrinter(cfg.printer);
      if (cfg.printer.brand === 'dtpweb') {
        void checkDtp();
      }
    });
  }, [checkDtp]);

  useEffect(() => {
    if (!idsParam) {
      setLoading(false);
      return;
    }
    setLoading(true);
    apiGet<{ parts: PrintPart[] }>('system.print_data', { ids: idsParam })
      .then((res) => {
        setParts(res.parts || []);
        setActiveTab('print');
      })
      .catch((e) => toast((e as Error).message, 'error'))
      .finally(() => setLoading(false));
  }, [idsParam, toast]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === printer.activeTemplateId) || templates[0],
    [templates, printer.activeTemplateId],
  );

  const labelItems: LabelDataItem[] = useMemo(() => {
    return parts.map((p) => {
      const q = qtyInput === 'all' ? Math.max(1, p.stock) : Math.max(1, Number(qtyInput) || 1);
      const cats = Array.isArray(p.category_names) ? p.category_names.join(' / ') : '';
      return {
        id: p.id,
        internalId: p.internal_id,
        partCode: p.part_code,
        model: p.model,
        productName: p.product_name || p.model,
        partNo: p.platform_part_no || p.customer_part_no || '',
        category: p.product_type || cats,
        packageName: p.package || '',
        brand: p.brand || '',
        qty: q,
        stock: p.stock,
        location: p.location || '',
        remark: remarkInput || '',
        mode: labelType,
        copies: 1,
      };
    });
  }, [parts, qtyInput, remarkInput, labelType]);

  const focusedSample = labelItems[previewIdx] || labelItems[0] || SAMPLE_DEMO_ITEM;

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      await saveLabelConfig(templates, printer);
      toast('标签模板与打印机配置已保存', 'success');
    } finally {
      setSavingConfig(false);
    }
  };

  const handlePrint = async (targets: LabelDataItem[]) => {
    if (targets.length === 0) return;
    const totalCount = targets.reduce((sum, it) => sum + Math.max(1, Math.min(50, Number(it.copies || 1))), 0);
    setPrinting(true);
    setPrintProgress({ done: 0, total: totalCount, detail: '准备打印...' });
    try {
      await saveLabelConfig(templates, printer);
      await printLabels(targets, activeTemplate, printer, (done, total, detail) => {
        setPrintProgress({ done, total, detail });
      });
      toast(`已打印 ${totalCount} 张标签`, 'success');
    } catch (e) {
      toast((e as Error).message || '打印失败', 'error');
    } finally {
      setPrinting(false);
      setPrintProgress(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Page Header & Material Tabs */}
      <div className="card card-pad">
        <div className="page-head" style={{ marginBottom: 12 }}>
          <div>
            <div className="page-title">专用标签打印与模板中心</div>
            <div className="page-sub">
              支持德佟 DTPWeb 打印助手、普趣蓝牙（Web Bluetooth）及系统打印 · 内置 30×20 / 40×30 / 50×40mm（203/300 DPI）
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'print' ? 'active' : ''}`}
              onClick={() => setActiveTab('print')}
            >
              <Printer size={13} /> 打印队列与设备
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'template' ? 'active' : ''}`}
              onClick={() => setActiveTab('template')}
            >
              <Sliders size={13} /> 编辑标签模板
            </button>
            {idsParam && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate(-1)}>
                返回上一页
              </button>
            )}
          </div>
        </div>

        {/* Printer Hardware & Settings Card */}
        <div
          style={{
            padding: 14,
            borderRadius: 8,
            background: 'var(--surface2)',
            border: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 700, fontSize: 13 }}>打印设备驱动：</span>
              {(
                [
                  { id: 'dtpweb', label: '德佟 Detong' },
                  { id: 'puqu', label: '普趣 PUQU' },
                  { id: 'browser', label: '浏览器打印兜底' },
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
                  {b.id === 'puqu' ? <Bluetooth size={13} /> : b.id === 'dtpweb' ? <Usb size={13} /> : <Printer size={13} />}
                  {b.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleSaveConfig()} disabled={savingConfig}>
                <Save size={13} /> {savingConfig ? '保存中...' : '保存设备参数'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void handlePrint([focusedSample])}
                disabled={printing}
              >
                <CheckCircle2 size={13} /> 打印测试标签
              </button>
            </div>
          </div>

          {printer.brand === 'dtpweb' && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                className="select select-sm"
                style={{ width: 280 }}
                value={printer.printerName}
                onChange={(e) => setPrinter((prev) => ({ ...prev, printerName: e.target.value }))}
              >
                {dtpPrinters.length === 0 ? (
                  <option value="">{dtpAvailable === false ? '未检测到 DTPWeb 打印助手' : '未发现已连接德佟打印机'}</option>
                ) : (
                  dtpPrinters.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.label || p.name}
                    </option>
                  ))
                )}
              </select>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void checkDtp()} disabled={dtpChecking}>
                <RefreshCw size={12} /> {dtpChecking ? '检测中...' : '检测 / 刷新德佟设备'}
              </button>
              <span className={`badge ${dtpAvailable && dtpPrinters.length > 0 ? 'badge-green' : 'badge-yellow'}`}>
                {dtpAvailable && dtpPrinters.length > 0 ? `已连接 (${dtpPrinters.length} 台)` : dtpAvailable ? '助手在线/请插上打印机' : '待启动 DTPWeb 助手'}
              </span>
            </div>
          )}

          {printer.brand === 'puqu' && (
            <PuquBleConnectBar
              gapType={printer.gapType}
              onDetectedDpi={(detectedDpi) => setPrinter((prev) => ({ ...prev, dpi: detectedDpi }))}
            />
          )}

          {printProgress && (
            <div style={{ paddingTop: 4 }}>
              <PrintProgressBar
                done={printProgress.done}
                total={printProgress.total}
                detail={printProgress.detail}
              />
            </div>
          )}

          {/* Print Parameters: Template, DPI, GapType, Darkness, Speed */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            <div className="form-field">
              <label className="form-label">默认模板尺寸</label>
              <select
                className="select select-sm"
                value={printer.activeTemplateId}
                onChange={(e) => setPrinter((prev) => ({ ...prev, activeTemplateId: e.target.value }))}
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">打印分辨率</label>
              <select
                className="select select-sm"
                value={printer.dpi}
                onChange={(e) => setPrinter((prev) => ({ ...prev, dpi: Number(e.target.value) as LabelDpi }))}
              >
                <option value={203}>203 DPI（8 dots/mm）</option>
                <option value={300}>300 DPI（12 dots/mm）</option>
              </select>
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
            <div className="form-field">
              <label className="form-label">打印浓度：{printer.darkness}（0~14）</label>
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
            {printer.brand === 'puqu' && (
              <div className="form-field">
                <label className="form-label">蓝牙发送间隔 (ms)（防溢出）</label>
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
      </div>

      {activeTab === 'template' ? (
        <LabelTemplateEditor
          templates={templates}
          printer={printer}
          sampleItem={focusedSample}
          onChangeTemplates={setTemplates}
          onChangePrinter={setPrinter}
          onSaveConfig={handleSaveConfig}
          saving={savingConfig}
        />
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(280px, 0.9fr)', gap: 14, alignItems: 'start' }}>
          <div className="card card-pad">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handlePrint(labelItems)}
                disabled={printing || labelItems.length === 0}
              >
                <Printer size={14} /> {printing ? '打印中...' : `批量打印 (${labelItems.length})`}
              </button>
              <select className="select select-sm" style={{ width: 110 }} value={labelType} onChange={(e) => setLabelType(e.target.value as 'in' | 'out')}>
                <option value="out">出库标签</option>
                <option value="in">入库标签</option>
              </select>
              <input className="input input-sm mono" style={{ width: 90 }} value={qtyInput} onChange={(e) => setQtyInput(e.target.value)} placeholder="数量 / all" />
              <input className="input input-sm" style={{ width: 180 }} value={remarkInput} onChange={(e) => setRemarkInput(e.target.value)} placeholder="自定义备注..." />
            </div>

            {loading ? (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--text2)' }}>正在加载物料数据...</div>
            ) : labelItems.length === 0 ? (
              <div style={{ padding: 28, textAlign: 'center', color: 'var(--text2)', fontSize: 13 }}>
                当前未从库存或 BOM 传入待打印物料。你可以切换到「编辑标签模板」配置 30×20 / 40×30 / 50×40mm 排版，或点击上方「打印测试标签」，也可从「当前库存」「BOM 匹配」「手动出库」触发打印。
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>型号 / 物料名称</th>
                      <th>商品编号</th>
                      <th>类别 / 封装 / 品牌</th>
                      <th>数量</th>
                    </tr>
                  </thead>
                  <tbody>
                    {labelItems.map((it, idx) => (
                      <tr
                        key={it.id}
                        onClick={() => setPreviewIdx(idx)}
                        style={{
                          cursor: 'pointer',
                          background: idx === previewIdx ? 'var(--accent-dim)' : undefined,
                        }}
                      >
                        <td>
                          <div style={{ fontWeight: 600 }}>{it.model || '-'}</div>
                          <div style={{ fontSize: 11, color: 'var(--text2)' }}>{it.productName}</div>
                        </td>
                        <td className="mono" style={{ fontSize: 12 }}>{it.partNo || it.partCode || '-'}</td>
                        <td style={{ fontSize: 12, color: 'var(--text2)' }}>
                          {[it.category, it.packageName, it.brand].filter(Boolean).join(' · ') || '-'}
                        </td>
                        <td className="mono" style={{ fontWeight: 700 }}>{it.qty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 13 }}>当前标签预览</div>
            <LabelPreviewCanvas
              item={focusedSample}
              template={activeTemplate}
              dpi={printer.dpi}
              qtySource={printer.qtySource}
            />
          </div>
        </div>
      )}
    </div>
  );
};
