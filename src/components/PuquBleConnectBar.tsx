import React, { useEffect, useState } from 'react';
import { Bluetooth } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import {
  isWebBluetoothSupported,
  mapGapTypeToPuquPaperType,
  puquBleClient,
} from '../sdk/puquWebBluetooth';

interface PuquBleConnectBarProps {
  gapType: number;
  onDetectedDpi?: (dpi: 203 | 300) => void;
  hintText?: string;
}

export const PuquBleConnectBar: React.FC<PuquBleConnectBarProps> = ({
  gapType,
  onDetectedDpi,
  hintText = '网页直接通过 Web Bluetooth 连接普趣打印机，低速流控防溢出',
}) => {
  const { toast } = useToast();
  const [connecting, setConnecting] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => puquBleClient.subscribe(() => setTick((v) => v + 1)), []);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      await puquBleClient.connect();
      const targetPaper = mapGapTypeToPuquPaperType(gapType);
      await puquBleClient.setPaperType(targetPaper).catch(() => {});
      if (puquBleClient.point === 300 || puquBleClient.point === 200) {
        onDetectedDpi?.(puquBleClient.point === 300 ? 300 : 203);
      }
      toast(`已连接普趣蓝牙打印机：${puquBleClient.deviceName}`, 'success');
    } catch (e) {
      toast((e as Error).message || '连接普趣蓝牙打印机失败', 'error');
    } finally {
      setConnecting(false);
    }
  };

  const supported = isWebBluetoothSupported();
  const alive = puquBleClient.isGattAlive();

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
      <button
        type="button"
        className="btn btn-primary btn-sm"
        onClick={() => void handleConnect()}
        disabled={connecting || !supported}
      >
        <Bluetooth size={13} />
        {connecting ? '蓝牙连接中...' : alive ? '切换普趣蓝牙设备' : '连接普趣蓝牙打印机'}
      </button>

      {alive && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => puquBleClient.disconnect()}
        >
          断开蓝牙
        </button>
      )}

      <span className={`badge ${alive ? 'badge-green' : supported ? 'badge-gray' : 'badge-yellow'}`}>
        {alive
          ? `已连接：${puquBleClient.deviceName}（${puquBleClient.getStatusText()}）`
          : supported
            ? '未连接（Web Bluetooth 蓝牙）'
            : '当前浏览器不支持 Web Bluetooth（请使用 Chrome / Edge 且通过 HTTPS 访问）'}
      </span>

      <span style={{ color: 'var(--text2)', fontSize: 11 }}>{hintText}</span>
    </div>
  );
};
