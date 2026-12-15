import React, { useCallback, useEffect, useState } from 'react';
import { Bluetooth, ExternalLink, RefreshCw, Usb } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import {
  PUQU_DRIVER_DOWNLOAD_URL,
  detectPuquUsbPrinters,
  getPuquUsbResolution,
  puquBtAgentClient,
  type PuquBtAgentDevice,
  type PuquConnectMode,
  type PuquUsbPrinterOption,
} from '../sdk/puquLocalAgent';
import {
  isWebBluetoothSupported,
  mapGapTypeToPuquPaperType,
  puquBleClient,
} from '../sdk/puquWebBluetooth';

interface PuquConnectionBoxProps {
  mode: PuquConnectMode;
  printerName: string;
  gapType: number;
  onChangeMode: (next: PuquConnectMode) => void;
  onChangePrinterName: (next: string) => void;
  onDetectedDpi?: (dpi: 203 | 300) => void;
}

export const PuquConnectionBox: React.FC<PuquConnectionBoxProps> = ({
  mode,
  printerName,
  gapType,
  onChangeMode,
  onChangePrinterName,
  onDetectedDpi,
}) => {
  const { toast } = useToast();

  const [usbAvailable, setUsbAvailable] = useState<boolean | null>(null);
  const [usbPrinters, setUsbPrinters] = useState<PuquUsbPrinterOption[]>([]);
  const [usbChecking, setUsbChecking] = useState(false);

  const [btScanning, setBtScanning] = useState(false);
  const [btConnecting, setBtConnecting] = useState(false);
  const [selectedBtId, setSelectedBtId] = useState('');

  const [bleConnecting, setBleConnecting] = useState(false);
  const [, setTick] = useState(0);

  const refreshUsb = useCallback(async () => {
    setUsbChecking(true);
    try {
      const res = await detectPuquUsbPrinters();
      setUsbAvailable(res.available);
      setUsbPrinters(res.printers);
      if (res.available && res.printers.length > 0) {
        const chosen =
          printerName && res.printers.some((p) => p.name === printerName)
            ? printerName
            : res.printers[0].name;
        if (chosen !== printerName) {
          onChangePrinterName(chosen);
        }
        const resInfo = await getPuquUsbResolution(chosen);
        if (resInfo && resInfo.printQuality >= 250) {
          onDetectedDpi?.(300);
        }
      }
    } finally {
      setUsbChecking(false);
    }
  }, [onChangePrinterName, onDetectedDpi, printerName]);

  useEffect(() => {
    const u1 = puquBleClient.subscribe(() => setTick((v) => v + 1));
    const u2 = puquBtAgentClient.subscribe(() => setTick((v) => v + 1));
    return () => {
      u1();
      u2();
    };
  }, []);

  useEffect(() => {
    if (mode === 'usb') {
      void refreshUsb();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const handleScanBtAgent = async () => {
    setBtScanning(true);
    try {
      const ok = await puquBtAgentClient.checkAvailable();
      if (!ok) {
        toast('未检测到普趣本机蓝牙代理（127.0.0.1:6781/36781）', 'warning');
        return;
      }
      const list = await puquBtAgentClient.scanDevices();
      if (list.length > 0) {
        setSelectedBtId(list[0].id);
        toast(`已发现 ${list.length} 台普趣蓝牙设备`, 'success');
      } else {
        toast('未扫描到可用普趣蓝牙设备，请先确认打印机已开机且系统蓝牙已开启', 'warning');
      }
    } catch (e) {
      toast((e as Error).message || '扫描蓝牙代理设备失败', 'error');
    } finally {
      setBtScanning(false);
    }
  };

  const handleConnectBtAgent = async () => {
    const dev: PuquBtAgentDevice | undefined =
      puquBtAgentClient.devices.find((d) => d.id === selectedBtId) || puquBtAgentClient.devices[0];
    if (!dev) {
      toast('请先点击「扫描蓝牙」发现设备', 'warning');
      return;
    }
    setBtConnecting(true);
    try {
      await puquBtAgentClient.connect(dev);
      if (puquBtAgentClient.point === 300) {
        onDetectedDpi?.(300);
      }
      toast(`已通过本机代理连接：${dev.name}`, 'success');
    } catch (e) {
      toast((e as Error).message || '本机蓝牙代理连接失败', 'error');
    } finally {
      setBtConnecting(false);
    }
  };

  const handleConnectBle = async () => {
    if (!isWebBluetoothSupported()) {
      toast('当前浏览器不支持 Web Bluetooth，请改用「USB 本机代理」或 Chrome/Edge（HTTPS）', 'warning');
      return;
    }
    setBleConnecting(true);
    try {
      await puquBleClient.connect();
      if (puquBleClient.point === 300) {
        onDetectedDpi?.(300);
      }
      await puquBleClient.setPaperType(mapGapTypeToPuquPaperType(gapType)).catch(() => {});
      toast(`已连接普趣 BLE 蓝牙：${puquBleClient.deviceName}`, 'success');
    } catch (e) {
      toast((e as Error).message || '连接普趣蓝牙失败', 'error');
    } finally {
      setBleConnecting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {/* Connection mode selector inside PUQU */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12 }}>
        <span style={{ color: 'var(--text2)', fontWeight: 600 }}>PUQU 连接方式：</span>
        {(
          [
            { id: 'usb', label: 'USB 本机代理 (默认)' },
            { id: 'bt_agent', label: '蓝牙本机代理 (6781)' },
            { id: 'ble', label: '网页 BLE 直连' },
          ] as Array<{ id: PuquConnectMode; label: string }>
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`btn btn-sm ${mode === opt.id ? 'btn-primary' : 'btn-ghost'}`}
            style={{ padding: '3px 9px', fontSize: 12 }}
            onClick={() => onChangeMode(opt.id)}
          >
            {opt.id === 'usb' ? <Usb size={12} /> : <Bluetooth size={12} />}
            {opt.label}
          </button>
        ))}
      </div>

      {/* Mode 1: USB Local Agent (6780 / 36780) */}
      {mode === 'usb' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
          <select
            className="select select-sm"
            style={{ minWidth: 220, flex: '0 1 280px' }}
            value={printerName}
            onChange={async (e) => {
              const name = e.target.value;
              onChangePrinterName(name);
              if (name) {
                const resInfo = await getPuquUsbResolution(name);
                if (resInfo && resInfo.printQuality >= 250) {
                  onDetectedDpi?.(300);
                }
              }
            }}
          >
            {usbPrinters.length === 0 ? (
              <option value="">
                {usbAvailable === false
                  ? '未检测到普趣 USB 打印代理 (6780/36780)'
                  : '未发现已连接的普趣 USB 打印机'}
              </option>
            ) : (
              usbPrinters.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.label || p.name}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void refreshUsb()}
            disabled={usbChecking}
          >
            <RefreshCw size={12} /> {usbChecking ? '检测中...' : '刷新 USB 打印机'}
          </button>
          <span className={`badge ${usbAvailable && usbPrinters.length > 0 ? 'badge-green' : 'badge-gray'}`}>
            {usbAvailable === null
              ? '待检测'
              : usbAvailable
                ? usbPrinters.length > 0
                  ? `已就绪 (${usbPrinters.length} 台)`
                  : '代理已启动但无在线打印机'
                : '代理未运行'}
          </span>
          {usbAvailable === false && (
            <a
              href={PUQU_DRIVER_DOWNLOAD_URL}
              target="_blank"
              rel="noreferrer"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 11, color: 'var(--accent)' }}
            >
              下载官方驱动助手 <ExternalLink size={11} />
            </a>
          )}
        </div>
      )}

      {/* Mode 2: Bluetooth Local Agent (6781 / 36781) */}
      {mode === 'bt_agent' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void handleScanBtAgent()}
            disabled={btScanning}
          >
            <RefreshCw size={12} /> {btScanning ? '扫描中...' : '扫描蓝牙设备'}
          </button>
          <select
            className="select select-sm"
            style={{ minWidth: 190 }}
            value={selectedBtId}
            onChange={(e) => setSelectedBtId(e.target.value)}
          >
            {puquBtAgentClient.devices.length === 0 ? (
              <option value="">请先扫描设备 (端口 6781)</option>
            ) : (
              puquBtAgentClient.devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleConnectBtAgent()}
            disabled={btConnecting || puquBtAgentClient.devices.length === 0}
          >
            <Bluetooth size={12} /> {btConnecting ? '连接中...' : '连接'}
          </button>
          {puquBtAgentClient.isConnected && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void puquBtAgentClient.disconnect()}
            >
              断开
            </button>
          )}
          <span className={`badge ${puquBtAgentClient.isConnected ? 'badge-green' : 'badge-gray'}`}>
            {puquBtAgentClient.isConnected
              ? `已连接：${puquBtAgentClient.deviceName}`
              : '未连接本机蓝牙代理'}
          </span>
        </div>
      )}

      {/* Mode 3: Direct Web Bluetooth BLE */}
      {mode === 'ble' && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void handleConnectBle()}
            disabled={bleConnecting}
          >
            <Bluetooth size={12} /> {bleConnecting ? '连接中...' : puquBleClient.isConnected ? '切换蓝牙设备' : '连接普趣 BLE'}
          </button>
          {puquBleClient.isConnected && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => puquBleClient.disconnect()}>
              断开
            </button>
          )}
          <span className={`badge ${puquBleClient.isConnected ? 'badge-green' : 'badge-gray'}`}>
            {puquBleClient.isConnected
              ? `${puquBleClient.deviceName} · ${puquBleClient.point}dpi · ${puquBleClient.getStatusText()}`
              : '未连接 Web BLE（适合手机/Android Chrome）'}
          </span>
        </div>
      )}
    </div>
  );
};
