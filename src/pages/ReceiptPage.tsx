import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Printer,
  ReceiptText,
  RefreshCw,
  Sliders,
} from 'lucide-react';
import { apiGet } from '../api/client';
import { ReceiptPreviewCanvas } from '../components/ReceiptPreviewCanvas';
import { ReceiptPrinterSettingsPanel } from '../components/ReceiptPrinterSettingsPanel';
import { ReceiptTemplateEditor } from '../components/ReceiptTemplateEditor';
import { PrintProgressBar } from '../components/PrintProgressBar';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { loadReceiptConfig, saveReceiptConfig } from '../sdk/receiptConfigStore';
import { printReceiptOrder } from '../sdk/receiptPrinterManager';
import {
  DEFAULT_RECEIPT_PRINTER_SETTINGS,
  createBuiltinReceiptTemplates,
  createDemoReceiptOrder,
  type ReceiptItemEntry,
  type ReceiptOrderData,
  type ReceiptPrinterSettings,
  type ReceiptTemplate,
} from '../sdk/receiptTemplates';

interface StockOutLogRow {
  id: number;
  part_id: number;
  platform_part_no: string;
  change_type: string;
  change_type_label: string;
  qty_change: number;
  qty_before: number;
  qty_after: number;
  remark: string;
  create_time: string;
  operator: string;
  username: string;
  model: string;
  product_name: string;
  package: string;
  brand: string;
  location: string;
}

export const ReceiptPage: React.FC = () => {
  const { context } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<'records' | 'template'>('records');
  const [templates, setTemplates] = useState<ReceiptTemplate[]>(() => createBuiltinReceiptTemplates());
  const [printer, setPrinter] = useState<ReceiptPrinterSettings>({ ...DEFAULT_RECEIPT_PRINTER_SETTINGS });
  const [savingConfig, setSavingConfig] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printProgress, setPrintProgress] = useState<{ done: number; total: number; detail?: string } | null>(null);

  // Outbound logs state
  const [logs, setLogs] = useState<StockOutLogRow[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [keyword, setKeyword] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'scan_out' | 'manual_out' | 'bom_out'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [totalPage, setTotalPage] = useState(1);
  const [selectedLogs, setSelectedLogs] = useState<Record<number, StockOutLogRow>>({});
  const [customRemark, setCustomRemark] = useState('');

  useEffect(() => {
    loadReceiptConfig().then((cfg) => {
      setTemplates(cfg.templates);
      setPrinter(cfg.printer);
    });
  }, []);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const res = await apiGet<{
        items: StockOutLogRow[];
        total: number;
        page: number;
        total_page: number;
      }>('stock.log_query', {
        filter: 'out',
        keyword,
        date_from: dateFrom,
        date_to: dateTo,
        page,
        per_page: 25,
      });
      setLogs(res.items || []);
      setTotalPage(Math.max(1, Number(res.total_page || 1)));
    } catch (e) {
      toast((e as Error).message || '加载出库记录失败', 'error');
    } finally {
      setLoadingLogs(false);
    }
  }, [keyword, dateFrom, dateTo, page, toast]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const visibleLogs = useMemo(() => {
    if (typeFilter === 'all') return logs;
    return logs.filter((r) => r.change_type === typeFilter);
  }, [logs, typeFilter]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === printer.activeTemplateId) || templates[0],
    [templates, printer.activeTemplateId],
  );

  const selectedList = useMemo(() => Object.values(selectedLogs), [selectedLogs]);
  const demoOrder = useMemo(() => createDemoReceiptOrder(), []);

  const buildOrderFromLogs = useCallback(
    (rows: StockOutLogRow[]): ReceiptOrderData => {
      const items: ReceiptItemEntry[] = rows.map((r) => ({
        logId: r.id,
        partId: r.part_id,
        model: r.model || r.platform_part_no || `#${r.part_id}`,
        productName: r.product_name || r.model || '',
        partNo: r.platform_part_no || '',
        packageName: r.package || '',
        brand: r.brand || '',
        location: r.location || '',
        qty: Math.abs(Number(r.qty_change || 0)),
        stockAfter: Number(r.qty_after ?? 0),
        remark: r.remark || '',
        createTime: r.create_time,
        changeTypeLabel: r.change_type_label || r.change_type,
      }));
      const first = rows[0];
      const uniqueTypes = Array.from(new Set(rows.map((r) => r.change_type_label || r.change_type).filter(Boolean)));
      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const orderNo =
        rows.length === 1
          ? `LOG-${String(first.id).padStart(6, '0')}`
          : `OUT-${nowStr.replace(/[-: ]/g, '').slice(0, 14)}`;
      return {
        orderNo,
        sourceLabel: uniqueTypes.length > 0 ? uniqueTypes.join(' / ') : '出库记录小票',
        createdTime: rows.length === 1 && first.create_time ? String(first.create_time).slice(0, 19) : nowStr,
        operator: first?.operator || first?.username || context?.user.username || '',
        remark: customRemark.trim() || (rows.length === 1 ? first?.remark || '' : ''),
        items,
      };
    },
    [context?.user.username, customRemark],
  );

  const previewOrder = useMemo<ReceiptOrderData>(() => {
    if (selectedList.length > 0) {
      return buildOrderFromLogs(selectedList);
    }
    return demoOrder;
  }, [selectedList, buildOrderFromLogs, demoOrder]);

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      await saveReceiptConfig(templates, printer);
      toast('小票模板与设备设置已保存', 'success');
    } finally {
      setSavingConfig(false);
    }
  };

  const handlePrintOrder = async (order: ReceiptOrderData) => {
    setPrinting(true);
    setPrintProgress({ done: 0, total: 1, detail: '准备发送小票...' });
    try {
      await saveReceiptConfig(templates, printer);
      await printReceiptOrder(order, activeTemplate, printer, (done, total, detail) => {
        setPrintProgress({ done, total, detail });
      });
      toast(`已发送出库小票到打印机（共 ${order.items.length} 项）`, 'success');
    } catch (e) {
      toast((e as Error).message || '打印小票失败', 'error');
    } finally {
      setPrinting(false);
      setPrintProgress(null);
    }
  };

  const toggleSelectRow = (row: StockOutLogRow) => {
    setSelectedLogs((prev) => {
      const next = { ...prev };
      if (next[row.id]) {
        delete next[row.id];
      } else {
        next[row.id] = row;
      }
      return next;
    });
  };

  const toggleSelectVisibleAll = () => {
    const allChecked = visibleLogs.length > 0 && visibleLogs.every((r) => Boolean(selectedLogs[r.id]));
    setSelectedLogs((prev) => {
      const next = { ...prev };
      visibleLogs.forEach((r) => {
        if (allChecked) {
          delete next[r.id];
        } else {
          next[r.id] = r;
        }
      });
      return next;
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Header & Top Navigation Tabs */}
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="page-head" style={{ marginBottom: 0 }}>
          <div>
            <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ReceiptText size={18} color="var(--accent)" />
              <span>小票打印与出库单据中心</span>
            </div>
            <div className="page-sub">
              使用连续小票纸（默认 50mm 宽、长度不限制）打印购物小票样式出库记录；支持 ESC/POS USB/串口、德佟与普趣连续纸及浏览器打印
            </div>
          </div>

          <div className="tabs" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'records' ? 'active' : ''}`}
              onClick={() => setActiveTab('records')}
            >
              <Printer size={13} /> 出库记录与打印
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'template' ? 'active' : ''}`}
              onClick={() => setActiveTab('template')}
            >
              <Sliders size={13} /> 小票模板与设置空间
            </button>
          </div>
        </div>

        <ReceiptPrinterSettingsPanel
          templates={templates}
          printer={printer}
          onChangePrinter={setPrinter}
          onSaveConfig={handleSaveConfig}
          savingConfig={savingConfig}
          extraRightActions={
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void handlePrintOrder(demoOrder)}
              disabled={printing}
            >
              <CheckCircle2 size={12} /> 打印测试小票
            </button>
          }
        />

        {printProgress && (
          <div className="card card-pad" style={{ padding: '10px 14px' }}>
            <PrintProgressBar
              done={printProgress.done}
              total={printProgress.total}
              detail={printProgress.detail}
            />
          </div>
        )}
      </div>

      {activeTab === 'template' ? (
        <ReceiptTemplateEditor
          templates={templates}
          printer={printer}
          sampleOrder={previewOrder}
          onChangeTemplates={setTemplates}
          onChangePrinter={setPrinter}
          onSaveConfig={handleSaveConfig}
          saving={savingConfig}
        />
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) 340px',
            gap: 16,
            alignItems: 'start',
          }}
        >
          {/* Left: Outbound Records List */}
          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="toolbar" style={{ marginBottom: 0 }}>
              <select
                className="select select-sm"
                style={{ width: 120 }}
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
              >
                <option value="all">全部出库</option>
                <option value="bom_out">BOM 出库</option>
                <option value="scan_out">扫码出库</option>
                <option value="manual_out">手动出库</option>
              </select>
              <input
                className="input input-sm"
                style={{ maxWidth: 200 }}
                placeholder="搜索型号 / C编号..."
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
              />
              <input
                className="input input-sm"
                type="date"
                style={{ width: 136 }}
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
              />
              <input
                className="input input-sm"
                type="date"
                style={{ width: 136 }}
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
              />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void loadLogs()}>
                <RefreshCw size={13} /> 刷新
              </button>
              {selectedList.length > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ marginLeft: 'auto' }}
                  onClick={() => setSelectedLogs({})}
                >
                  清空已选 ({selectedList.length})
                </button>
              )}
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 34 }}>
                      <input
                        type="checkbox"
                        checked={visibleLogs.length > 0 && visibleLogs.every((r) => Boolean(selectedLogs[r.id]))}
                        onChange={toggleSelectVisibleAll}
                      />
                    </th>
                    <th>时间</th>
                    <th>物料型号 / 名称</th>
                    <th>编号 / 封装 / 库位</th>
                    <th>出库类型</th>
                    <th style={{ textAlign: 'right' }}>出库</th>
                    <th>操作人</th>
                    <th style={{ textAlign: 'right' }}>快捷打印</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingLogs ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 24 }}>
                        加载出库记录中...
                      </td>
                    </tr>
                  ) : visibleLogs.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 24, color: 'var(--text2)' }}>
                        暂无出库记录（右侧已展示示例小票效果）
                      </td>
                    </tr>
                  ) : (
                    visibleLogs.map((r) => {
                      const checked = Boolean(selectedLogs[r.id]);
                      const outQty = Math.abs(Number(r.qty_change || 0));
                      return (
                        <tr key={r.id}>
                          <td>
                            <input type="checkbox" checked={checked} onChange={() => toggleSelectRow(r)} />
                          </td>
                          <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{String(r.create_time || '').slice(0, 19)}</td>
                          <td>
                            <div style={{ fontWeight: 600, fontSize: 12 }}>{r.model || '-'}</div>
                            {r.product_name && r.product_name !== r.model && (
                              <div style={{ fontSize: 11, color: 'var(--text2)' }}>{r.product_name}</div>
                            )}
                          </td>
                          <td style={{ fontSize: 11, color: 'var(--text2)' }}>
                            <div className="mono">{r.platform_part_no || '-'}</div>
                            <div>{[r.package, r.brand, r.location].filter(Boolean).join(' · ') || '-'}</div>
                          </td>
                          <td>
                            <span className="badge badge-gray">{r.change_type_label || r.change_type}</span>
                          </td>
                          <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: 'var(--red)' }}>
                            -{outQty}
                          </td>
                          <td style={{ fontSize: 12 }}>{r.operator || r.username || '-'}</td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={printing}
                              onClick={() => void handlePrintOrder(buildOrderFromLogs([r]))}
                              title="直接打印本条出库小票"
                            >
                              <ReceiptText size={13} /> 打印
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--text2)' }}>
                提示：勾选多条出库记录可自动合并打印为同一张购物小票
              </span>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  上一页
                </button>
                <span style={{ fontSize: 12, padding: '4px 8px' }}>
                  第 {page} / {totalPage} 页
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={page >= totalPage}
                  onClick={() => setPage((p) => p + 1)}
                >
                  下一页
                </button>
              </div>
            </div>
          </div>

          {/* Right: Live Combined Receipt Preview */}
          <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: 13 }}>当前小票预览</span>
              <span className={`badge ${selectedList.length > 0 ? 'badge-blue' : 'badge-gray'}`}>
                {selectedList.length > 0 ? `已合单 ${selectedList.length} 项` : '示例预览'}
              </span>
            </div>

            <div className="form-field">
              <label className="form-label">小票备注（可选覆盖）</label>
              <input
                className="input input-sm"
                value={customRemark}
                onChange={(e) => setCustomRemark(e.target.value)}
                placeholder="留空则沿用原出库备注..."
              />
            </div>

            <ReceiptPreviewCanvas
              order={previewOrder}
              template={activeTemplate}
              dpi={printer.dpi}
              maxDisplayWidth={300}
              maxContainerHeight={460}
            />

            <button
              type="button"
              className="btn btn-primary"
              disabled={printing || selectedList.length === 0}
              onClick={() => void handlePrintOrder(previewOrder)}
            >
              <Printer size={15} />
              {printing
                ? '正在打印小票...'
                : selectedList.length > 0
                  ? `打印已选出库小票 (${selectedList.length} 项)`
                  : '请先勾选左侧出库记录'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
