import React, { useEffect, useState } from 'react';
import { Bluetooth, Cable, Printer, RefreshCw, Save, Usb } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { escposClient, isWebSerialSupported, isWebUsbSupported } from '../sdk/escposPrinter';
import type { LabelDpi } from '../sdk/labelTemplates';
import { detectDtpWebPrinters, type DtpWebPrinterOption } from '../sdk/printerManager';
import {
  PUQU_PAPER_TYPE_OPTIONS,
  isWebBluetoothSupported,
  mapGapTypeToPuquPaperType,
  puquBleClient,
} from '../sdk/puquWebBluetooth';
import type {
  ReceiptPrinterBrand,
  ReceiptPrinterSettings,
  ReceiptTemplate,
} from '../sdk/receiptTemplates';

const SPEED_LABELS = ['最慢 (0)', '较慢 (1)', '正常 (2)', '较快 (3)', '最快 (4)'];
const BAUD_RATES: Array<ReceiptPrinterSettings['serialBaudRate']> = [9600, 19200, 38400, 57600, 115200];

interface ReceiptPrinterSettingsPanelProps {
  templates: ReceiptTemplate[];
  printer: ReceiptPrinterSettings;
  onChangePrinter: (updater: (prev: ReceiptPrinterSettings) => ReceiptPrinterSettings) => void;
  onSaveConfig: () => Promise<void>;
  savingConfig?: boolean;
  extraRightActions?: React.ReactNode;
}

export const ReceiptPrinterSettingsPanel: React.FC<ReceiptPrinterSettingsPanelProps> = ({
  templates,
  printer,
  onChangePrinter,
  onSaveConfig,
  savingConfig = false,
  extraRightActions,
}) => {
  const { toast } = useToast();
  const [dtpAvailable, setDtpAvailable] = useState<boolean | null>(null);
  const [dtpPrinters, setDtpPrinters] = useState<DtpWebPrinterOption[]>([]);
  const [dtpChecking, setDtpChecking] = useState(false);
  const [puquConnecting, setPuquConnecting] = useState(false);
  const [escposConnecting, setEscposConnecting] = useState(false);
  const [, setTransportTick] = useState(0);

  const checkDtp = async () => {
    setDtpChecking(true);
    try {
      const res = await detectDtpWebPrinters();
      setDtpAvailable(res.available);
      setDtpPrinters(res.printers);
      if (res.available && res.printers.length > 0) {
        onChangePrinter((prev) =>
          prev.printerName && res.printers.some((p) => p.name === prev.printerName)
            ? prev
            : { ...prev, printerName: res.printers[0].name },
        );
      }
    } finally {
      setDtpChecking(false);
    }
  };

  useEffect(() => {
    const u1 = puquBleClient.subscribe(() => setTransportTick((v) => v + 1));
    const u2 = escposClient.subscribe(() => setTransportTick((v) => v + 1));
    if (printer.brand === 'dtpweb') {
      void checkDtp();
    }
    return () => {
      u1();
      u2();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConnectPuqu = async () => {
    if (!isWebBluetoothSupported()) {
      toast('当前浏览器不支持 Web Bluetooth，请使用 Chrome / Edge（HTTPS）', 'warning');
      return;
    }
    setPuquConnecting(true);
    try {
      await puquBleClient.connect();
      if (puquBleClient.point === 300) {
        onChangePrinter((prev) => ({ ...prev, dpi: 300 }));
      }
      await puquBleClient.setPaperType(mapGapTypeToPuquPaperType(printer.gapType ?? 1)).catch(() => {});
      toast(`已连接普趣打印机：${puquBleClient.deviceName}`, 'success');
    } catch (e) {
      toast((e as Error).message || '连接普趣蓝牙失败', 'error');
    } finally {
      setPuquConnecting(false);
    }
  };

  const handleConnectUsb = async () => {
    if (!isWebUsbSupported()) {
      toast('当前浏览器不支持 WebUSB，请使用 Chrome / Edge（HTTPS）', 'warning');
      return;
    }
    setEscposConnecting(true);
    try {
      await escposClient.connectUsb();
      toast(`已连接 USB 小票机：${escposClient.usbName}`, 'success');
    } catch (e) {
      toast((e as Error).message || '连接 USB 小票机失败', 'error');
    } finally {
      setEscposConnecting(false);
    }
  };

  const handleConnectSerial = async () => {
    if (!isWebSerialSupported()) {
      toast('当前浏览器不支持 Web Serial，请使用桌面 Chrome / Edge（HTTPS 或 localhost）', 'warning');
      return;
    }
    setEscposConnecting(true);
    try {
      await escposClient.connectSerial(printer.serialBaudRate);
      toast(`已连接串口小票机：${escposClient.serialName}`, 'success');
    } catch (e) {
      toast((e as Error).message || '连接串口小票机失败', 'error');
    } finally {
      setEscposConnecting(false);
    }
  };

  const brands: Array<{ id: ReceiptPrinterBrand; label: string; icon: React.ReactNode }> = [
    { id: 'dtpweb', label: '德佟连续纸', icon: <Printer size={13} /> },
    { id: 'puqu', label: '普趣连续纸', icon: <Bluetooth size={13} /> },
    { id: 'escpos_usb', label: 'ESC/POS USB', icon: <Usb size={13} /> },
    { id: 'escpos_serial', label: 'ESC/POS 串口', icon: <Cable size={13} /> },
    { id: 'browser', label: '浏览器打印', icon: <Printer size={13} /> },
  ];

  return (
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, fontSize: 12 }}>小票打印机驱动：</span>
          {brands.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`btn btn-sm ${printer.brand === b.id ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => {
                onChangePrinter((prev) => ({ ...prev, brand: b.id }));
                if (b.id === 'dtpweb') void checkDtp();
              }}
            >
              {b.icon} {b.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void onSaveConfig()}
            disabled={savingConfig}
          >
            <Save size={12} /> {savingConfig ? '保存中...' : '保存小票参数'}
          </button>
          {extraRightActions}
        </div>
      </div>

      {/* Driver-specific connection row */}
      {printer.brand === 'escpos_usb' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleConnectUsb()}
            disabled={escposConnecting}
          >
            <Usb size={12} /> {escposConnecting ? '连接中...' : escposClient.isUsbConnected ? '切换 USB 小票机' : '选择并连接 USB 小票机'}
          </button>
          {escposClient.isUsbConnected && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void escposClient.disconnectUsb()}>
              断开
            </button>
          )}
          <span className="badge badge-gray">
            {escposClient.isUsbConnected ? `已连接：${escposClient.usbName}` : '未连接（标准 ESC/POS GS v 0 光栅打印）'}
          </span>
        </div>
      )}

      {printer.brand === 'escpos_serial' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
          <select
            className="select select-sm"
            style={{ width: 120 }}
            value={printer.serialBaudRate}
            onChange={(e) =>
              onChangePrinter((prev) => ({
                ...prev,
                serialBaudRate: Number(e.target.value) as ReceiptPrinterSettings['serialBaudRate'],
              }))
            }
          >
            {BAUD_RATES.map((rate) => (
              <option key={rate} value={rate}>
                {rate} bps
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleConnectSerial()}
            disabled={escposConnecting}
          >
            <Cable size={12} /> {escposConnecting ? '连接中...' : escposClient.isSerialConnected ? '切换串口' : '选择并连接串口小票机'}
          </button>
          {escposClient.isSerialConnected && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void escposClient.disconnectSerial()}>
              断开
            </button>
          )}
          <span className="badge badge-gray">
            {escposClient.isSerialConnected ? `已连接：${escposClient.serialName}` : '未连接串口设备'}
          </span>
        </div>
      )}

      {printer.brand === 'dtpweb' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
          <select
            className="select select-sm"
            style={{ width: 260 }}
            value={printer.printerName}
            onChange={(e) => onChangePrinter((prev) => ({ ...prev, printerName: e.target.value }))}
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
            <RefreshCw size={12} /> {dtpChecking ? '检测中...' : '刷新打印机'}
          </button>
          <span className="badge badge-gray">德佟打印将按所选纸张类型及实际内容长度输出（默认连续纸）</span>
        </div>
      )}

      {printer.brand === 'puqu' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleConnectPuqu()}
            disabled={puquConnecting}
          >
            <Bluetooth size={12} /> {puquConnecting ? '连接中...' : puquBleClient.isConnected ? '切换蓝牙设备' : '连接普趣蓝牙'}
          </button>
          {puquBleClient.isConnected && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => puquBleClient.disconnect()}>
              断开
            </button>
          )}
          <span className="badge badge-gray">
            {puquBleClient.isConnected
              ? `${puquBleClient.deviceName} · ${puquBleClient.getStatusText()}（连续纸自适应高度）`
              : '未连接蓝牙设备'}
          </span>
        </div>
      )}

      {/* Common receipt printer parameters */}
      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 8 }}>
        <div className="form-field">
          <label className="form-label">小票模板</label>
          <select
            className="select select-sm"
            value={printer.activeTemplateId}
            onChange={(e) => onChangePrinter((prev) => ({ ...prev, activeTemplateId: e.target.value }))}
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}（{t.widthMm}mm）
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label className="form-label">分辨率 (DPI)</label>
          <select
            className="select select-sm"
            value={printer.dpi}
            onChange={(e) => onChangePrinter((prev) => ({ ...prev, dpi: Number(e.target.value) as LabelDpi }))}
          >
            <option value={203}>203 DPI (8 dots/mm)</option>
            <option value={300}>300 DPI (12 dots/mm)</option>
          </select>
        </div>

        <div className="form-field">
          <label className="form-label">纸张类型（1~4）</label>
          <select
            className="select select-sm"
            value={mapGapTypeToPuquPaperType(printer.gapType ?? 1)}
            onChange={(e) => {
              const nextGap = Number(e.target.value) as 1 | 2 | 3 | 4;
              onChangePrinter((prev) => ({ ...prev, gapType: nextGap }));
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
          <label className="form-label">打印浓度 ({printer.darkness})</label>
          <input
            type="range"
            min={0}
            max={14}
            step={1}
            value={printer.darkness}
            onChange={(e) => onChangePrinter((prev) => ({ ...prev, darkness: Number(e.target.value) }))}
          />
        </div>

        <div className="form-field">
          <label className="form-label">打印速度</label>
          <select
            className="select select-sm"
            value={printer.speed}
            onChange={(e) => onChangePrinter((prev) => ({ ...prev, speed: Number(e.target.value) }))}
          >
            {SPEED_LABELS.map((lbl, idx) => (
              <option key={idx} value={idx}>
                {lbl}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label className="form-label">左右偏移 (mm)（负左/正右）</label>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '2px 7px' }}
              onClick={() =>
                onChangePrinter((prev) => ({ ...prev, offsetX: Math.max(-20, Number((prev.offsetX - 0.5).toFixed(2))) }))
              }
            >
              -0.5
            </button>
            <input
              className="input input-sm mono"
              type="number"
              step={0.5}
              min={-20}
              max={20}
              style={{ textAlign: 'center', minWidth: 56 }}
              value={printer.offsetX}
              onChange={(e) =>
                onChangePrinter((prev) => ({
                  ...prev,
                  offsetX: Math.max(-20, Math.min(20, Number(e.target.value) || 0)),
                }))
              }
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '2px 7px' }}
              onClick={() =>
                onChangePrinter((prev) => ({ ...prev, offsetX: Math.min(20, Number((prev.offsetX + 0.5).toFixed(2))) }))
              }
            >
              +0.5
            </button>
          </div>
        </div>

        <div className="form-field">
          <label className="form-label">纸尾走纸留白 (mm)</label>
          <input
            className="input input-sm mono"
            type="number"
            min={0}
            max={50}
            step={1}
            value={printer.feedBottomMm}
            onChange={(e) =>
              onChangePrinter((prev) => ({
                ...prev,
                feedBottomMm: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
              }))
            }
          />
        </div>

        {(printer.brand === 'escpos_usb' || printer.brand === 'escpos_serial') && (
          <div className="form-field" style={{ justifyContent: 'flex-end' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', paddingBottom: 6 }}>
              <input
                type="checkbox"
                checked={printer.cutPaper}
                onChange={(e) => onChangePrinter((prev) => ({ ...prev, cutPaper: e.target.checked }))}
              />
              打印完自动切纸 (GS V)
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
