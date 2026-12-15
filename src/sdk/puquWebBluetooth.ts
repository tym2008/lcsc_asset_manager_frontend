// 普趣（PUQU / sdk_puquprint）Web Bluetooth 适配器
// 协议依据：sdk_puquprint/MiniProgram/sdk-packaged/bluetooth-printer-sdk/dist/index.js

const PUQU_SERVICE_UUIDS: BluetoothServiceUUID[] = [
  0xffe0,
  0xae30,
  0x18f0,
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  0xae3a,
  0xfe01,
  0xff00,
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

const PUQU_FALLBACK_WRITE_UUIDS = ['ffe1', 'ae01', '49535343-8841-43f4-a8d4-ecbe34729bb3', 'bef8d6c9'];
const PUQU_FALLBACK_NOTIFY_UUIDS = ['ffe2', 'ae02', '49535343-1e4d-4bd9-ba61-23c647249616'];
const DEFAULT_CHUNK_SIZE = 80;

function isGattDisconnectedError(err: unknown): boolean {
  const msg = String((err as Error)?.message || err || '').toLowerCase();
  return msg.includes('disconnected') || msg.includes('gatt') || msg.includes('not connected');
}

export type PuquPaperType = 1 | 2 | 3 | 4; // 1=连续纸, 2=间隙纸, 3=黑标纸, 4=黑隙纸

export const PUQU_PAPER_TYPE_OPTIONS: Array<{ value: PuquPaperType; label: string }> = [
  { value: 1, label: '1 · 连续纸' },
  { value: 2, label: '2 · 间隙纸' },
  { value: 3, label: '3 · 黑标纸' },
  { value: 4, label: '4 · 黑隙纸' },
];

/** 将配置值（0/1=连续, 2=间隙, 3=黑标, 4=黑隙）映射为普趣协议 paperType (1~4) */
export function mapGapTypeToPuquPaperType(gapType: number): PuquPaperType {
  if (gapType === 0 || gapType === 1) return 1; // 连续纸
  if (gapType === 2) return 2; // 间隙纸
  if (gapType === 3) return 3; // 黑标纸
  if (gapType === 4) return 4; // 黑隙纸
  return 3;
}

/** 将配置值（0/1=连续, 2=间隙, 3=黑标, 4=黑隙）映射为德佟 LPA_GapType */
export function mapPaperTypeToDtpGapType(gapType: number): number {
  if (gapType === 0 || gapType === 1) return 0; // LPA_GapType.None 连续纸
  if (gapType === 2) return 2; // LPA_GapType.Gap 间隙纸
  if (gapType === 3) return 3; // LPA_GapType.Black 黑标纸
  if (gapType === 4) return 4; // LPA_GapType.Trans 黑隙/透明
  return 3;
}

export interface PuquDeviceDetails {
  darkness: number; // 1..11 (UI 显示通常为 darkness + 4，即 5..15)
  speed: number; // 1..5
  paperType: number;
  paperFeed: number;
  close: number;
  language: number;
  sound: number;
  batteryLevel: number;
  warning: number;
  point: 200 | 300;
}

export interface PuquPrinterState {
  isConnectErr: boolean;
  isLackOfPaper: boolean;
  isBoxCoverOpened: boolean;
  isAbnormalData: boolean;
  isLowPower: boolean;
  isPrinting: boolean;
  isPrintError: boolean;
  isCancelPrinting: boolean;
  cacheSize: number;
  warningCode: number;
  processedPages: number;
  isBusy: boolean;
  isWaiting: boolean;
  isNormalPrint: boolean;
  isReady: boolean;
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.bluetooth?.requestDevice === 'function';
}

/** 按普趣 BLE 位图压缩协议编码（0x3c 行重复+零字节压缩） */
export function compressBitmapForPuquBLE(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const rows: Uint8Array[] = [];
  for (let y = 0; y < height; y++) {
    const row = new Uint8Array(width);
    for (let x = 0; x < width; x++) {
      const idx = 4 * (y * width + x);
      const a = rgba[idx + 3];
      if (a === 0) {
        row[x] = 0;
        continue;
      }
      const lum = (299 * rgba[idx] + 587 * rgba[idx + 1] + 114 * rgba[idx + 2] + 500) / 1000;
      row[x] = lum < 200 ? 1 : 0;
    }
    rows.push(row);
  }

  const out: number[] = [];
  let y = 0;
  while (y < height) {
    let repeat = 1;
    const base = rows[y];
    while (y + repeat < height) {
      const next = rows[y + repeat];
      let same = true;
      for (let x = 0; x < base.length; x++) {
        if (base[x] !== next[x]) {
          same = false;
          break;
        }
      }
      if (!same) break;
      repeat++;
    }

    // pack 8 bits per byte
    const byteLen = Math.floor(base.length / 8) + (base.length % 8 === 0 ? 0 : 1);
    const packed = new Uint8Array(byteLen);
    let acc = 0;
    let bit = 7;
    let outIdx = 0;
    for (let x = 0; x < base.length; x++) {
      acc = (base[x] << bit) + acc;
      bit--;
      if (bit < 0 || x === base.length - 1) {
        packed[outIdx++] = acc;
        acc = 0;
        bit = 7;
      }
    }

    let leftZeros = 0;
    let rightZeros = 0;
    for (let i = 0; i < packed.length && packed[i] === 0; i++) leftZeros++;
    for (let i = packed.length - 1; i >= leftZeros && packed[i] === 0; i--) rightZeros++;
    if (leftZeros + rightZeros >= packed.length) {
      leftZeros = 0;
      rightZeros = packed.length;
    }

    out.push(60); // 0x3C
    out.push(repeat & 0xff);
    out.push((repeat >> 8) & 0xff);
    out.push(leftZeros & 0xff);
    out.push(rightZeros & 0xff);
    for (let i = leftZeros; i < packed.length - rightZeros; i++) {
      out.push(packed[i]);
    }
    y += repeat;
  }

  return new Uint8Array(out);
}

function padBitmapWidthTo8(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): { bitmap: Uint8ClampedArray; width: number; height: number } {
  const w = Math.floor(width);
  const h = Math.floor(height);
  const padded = w % 8 === 0 ? w : w + (8 - (w % 8));
  if (padded === w) {
    return { bitmap: rgba, width: w, height: h };
  }
  const out = new Uint8ClampedArray(padded * h * 4);
  out.fill(255);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const src = 4 * (y * w + x);
      const dst = 4 * (y * padded + x);
      out[dst] = rgba[src];
      out[dst + 1] = rgba[src + 1];
      out[dst + 2] = rgba[src + 2];
      out[dst + 3] = rgba[src + 3];
    }
  }
  return { bitmap: out, width: padded, height: h };
}

class PuquWebBluetoothClient {
  private device: BluetoothDevice | null = null;
  private writeChar: BluetoothRemoteGATTCharacteristic | null = null;
  private notifyChar: BluetoothRemoteGATTCharacteristic | null = null;
  private chunkSize = DEFAULT_CHUNK_SIZE;
  private listeners = new Set<() => void>();
  private reconnecting = false;
  private lastStatusPacketAt = 0;

  private readonly onGattDisconnected = (ev: Event) => {
    const dev = ev.target as BluetoothDevice | null;
    if (dev && this.device && dev.id !== this.device.id) return;
    if (this.reconnecting) return;
    this.isConnected = false;
    this.writeChar = null;
    this.notifyChar = null;
    this.state = { ...this.state, isConnectErr: true, isReady: false, isNormalPrint: false };
    this.emit();
  };

  private readonly onCharacteristicChanged = (ev: Event) => {
    const target = ev.target as BluetoothRemoteGATTCharacteristic;
    if (target.value) {
      this.handlePacket(new Uint8Array(target.value.buffer));
    }
  };

  public isConnected = false;
  public deviceName = '';
  public deviceId = '';
  public point: 200 | 300 = 200;
  public details: PuquDeviceDetails | null = null;
  public state: PuquPrinterState = {
    isConnectErr: true,
    isLackOfPaper: false,
    isBoxCoverOpened: false,
    isAbnormalData: false,
    isLowPower: false,
    isPrinting: false,
    isPrintError: false,
    isCancelPrinting: false,
    cacheSize: 60,
    warningCode: 0,
    processedPages: 0,
    isBusy: false,
    isWaiting: false,
    isNormalPrint: false,
    isReady: false,
  };

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore listener error
      }
    });
  }

  public getStatusText(): string {
    const s = this.state;
    if (!this.isConnected || s.isConnectErr) return '未连接';
    if (s.isLackOfPaper) return '缺纸，暂不可用';
    if (s.isBoxCoverOpened) return '仓盖已打开';
    if (s.isAbnormalData) return '打印数据异常';
    if (s.isLowPower) return '电量过低';
    if (s.isCancelPrinting) return '正在取消打印';
    if (s.isPrintError) return s.isPrinting ? '打印已暂停' : '打印错误';
    if (s.isWaiting) return '打印机忙碌中';
    if (s.isPrinting) return '正在打印...';
    if (s.isReady) return '已就绪';
    return '连接正常';
  }

  public isGattAlive(): boolean {
    return Boolean(this.isConnected && this.device?.gatt?.connected && this.writeChar);
  }

  private async discoverCharacteristics(server: BluetoothRemoteGATTServer): Promise<{
    writeChar: BluetoothRemoteGATTCharacteristic;
    notifyChar: BluetoothRemoteGATTCharacteristic | null;
  }> {
    let services: BluetoothRemoteGATTService[] = [];
    try {
      services = await server.getPrimaryServices();
    } catch (err) {
      // 某些打印机批量枚举服务会触发断开或失败，若仍连接则按常见服务 UUID 逐个探测
      if (!server.connected || typeof server.getPrimaryService !== 'function') {
        throw err;
      }
    }

    if (services.length === 0 && typeof server.getPrimaryService === 'function') {
      for (const uuid of PUQU_SERVICE_UUIDS) {
        if (!server.connected) break;
        try {
          const srv = await server.getPrimaryService(uuid);
          if (srv) services.push(srv);
        } catch {
          // ignore unsupported uuid
        }
      }
    }

    if (!services.length) {
      throw new Error(
        server.connected
          ? '未发现可用的蓝牙打印机服务（请确认选择的是支持 BLE 打印的普趣打印机设备）'
          : 'GATT Server is disconnected',
      );
    }

    const preferredPrefixes = ['ffe0', 'ae30', '18f0', '49535343', 'ae3a', 'fe01', 'ff00', 'e7810a71'];
    const orderedServices = [
      ...services.filter((srv) => preferredPrefixes.some((p) => srv.uuid.toLowerCase().includes(p))),
      ...services.filter((srv) => !preferredPrefixes.some((p) => srv.uuid.toLowerCase().includes(p))),
    ];

    let chars: BluetoothRemoteGATTCharacteristic[] = [];
    let wChar: BluetoothRemoteGATTCharacteristic | null = null;
    for (const srv of orderedServices) {
      if (!server.connected) {
        throw new Error('GATT Server is disconnected');
      }
      let list: BluetoothRemoteGATTCharacteristic[] = [];
      try {
        list = await srv.getCharacteristics();
      } catch (err) {
        if (!server.connected || isGattDisconnectedError(err)) {
          throw err;
        }
        continue;
      }
      const preferredWrite =
        list.find((c) => PUQU_FALLBACK_WRITE_UUIDS.some((p) => c.uuid.toLowerCase().includes(p))) ||
        list.find((c) => c.properties.write || c.properties.writeWithoutResponse) ||
        null;
      if (preferredWrite) {
        chars = list;
        wChar = preferredWrite;
        break;
      }
    }

    if (!wChar) {
      throw new Error('未找到可写入的蓝牙打印特征值');
    }

    const nChar =
      chars.find((c) => PUQU_FALLBACK_NOTIFY_UUIDS.some((p) => c.uuid.toLowerCase().includes(p))) ||
      chars.find((c) => c.properties.notify || c.properties.indicate) ||
      null;

    return { writeChar: wChar, notifyChar: nChar };
  }

  private async connectToGattWithRetry(device: BluetoothDevice): Promise<void> {
    if (!device.gatt) {
      throw new Error('所选设备不支持 BLE GATT 连接');
    }

    device.removeEventListener('gattserverdisconnected', this.onGattDisconnected);
    device.addEventListener('gattserverdisconnected', this.onGattDisconnected);

    const retryDelays = [240, 480, 750];
    let lastError: unknown = null;

    this.reconnecting = true;
    try {
      for (let attempt = 0; attempt < retryDelays.length; attempt++) {
        try {
          if (attempt > 0 && device.gatt.connected) {
            try {
              device.gatt.disconnect();
            } catch {
              // ignore
            }
            await this.delay(180);
          }

          const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
          if (!server) {
            throw new Error('无法建立蓝牙 GATT 连接');
          }

          // 给设备预留链路协商/MTU稳定时间，避免刚连上立刻枚举服务触发 GATT 断开
          await this.delay(retryDelays[attempt]);
          if (!server.connected) {
            throw new Error('GATT Server is disconnected');
          }

          const { writeChar, notifyChar } = await this.discoverCharacteristics(server);
          if (!server.connected) {
            throw new Error('GATT Server is disconnected');
          }

          if (this.notifyChar && this.notifyChar !== notifyChar) {
            this.notifyChar.removeEventListener('characteristicvaluechanged', this.onCharacteristicChanged);
          }

          this.writeChar = writeChar;
          this.notifyChar = notifyChar;
          this.isConnected = true;
          this.chunkSize = DEFAULT_CHUNK_SIZE;
          this.state = { ...this.state, isConnectErr: false, isNormalPrint: true, isReady: true };

          if (notifyChar) {
            try {
              await notifyChar.startNotifications();
              notifyChar.removeEventListener('characteristicvaluechanged', this.onCharacteristicChanged);
              notifyChar.addEventListener('characteristicvaluechanged', this.onCharacteristicChanged);
              await this.delay(60);
            } catch {
              // 某些浏览器/设备不支持 notify 时降级继续写入
            }
          }

          this.emit();
          await this.readDeviceDetails().catch(() => {});
          await this.readDeviceState().catch(() => {});
          return;
        } catch (err) {
          lastError = err;
          if (!isGattDisconnectedError(err) || attempt === retryDelays.length - 1) {
            break;
          }
        }
      }
    } finally {
      this.reconnecting = false;
    }

    this.isConnected = false;
    this.writeChar = null;
    this.notifyChar = null;
    this.state = { ...this.state, isConnectErr: true, isReady: false, isNormalPrint: false };
    this.emit();

    if (isGattDisconnectedError(lastError)) {
      throw new Error(
        '普趣蓝牙 GATT 连接建立后立即断开。请检查：① 打印机未被手机 APP/微信或其他程序占用连接；② 若系统蓝牙已配对同名经典蓝牙，请先在系统设置中移除配对再直接在网页内连接；③ 确保打印机未休眠且电量充足后重试。',
      );
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError || '连接普趣蓝牙失败'));
  }

  public async ensureConnected(): Promise<void> {
    if (this.isGattAlive()) return;
    if (this.device?.gatt) {
      await this.connectToGattWithRetry(this.device);
      return;
    }
    await this.connect();
  }

  public async connect(): Promise<void> {
    if (!navigator.bluetooth?.requestDevice) {
      throw new Error('当前浏览器不支持 Web Bluetooth（请使用桌面或 Android Chrome/Edge，且确保站点为 HTTPS）');
    }

    const device = await navigator.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: PUQU_SERVICE_UUIDS,
    });

    if (this.device && this.device.id !== device.id && this.device.gatt?.connected) {
      try {
        this.device.gatt.disconnect();
      } catch {
        // ignore
      }
    }

    this.device = device;
    this.deviceId = device.id;
    this.deviceName = device.name || '普趣蓝牙打印机';

    await this.connectToGattWithRetry(device);
  }

  public disconnect(): void {
    this.reconnecting = false;
    if (this.notifyChar) {
      this.notifyChar.removeEventListener('characteristicvaluechanged', this.onCharacteristicChanged);
    }
    if (this.device?.gatt?.connected) {
      this.device.gatt.disconnect();
    }
    this.isConnected = false;
    this.writeChar = null;
    this.notifyChar = null;
    this.state = { ...this.state, isConnectErr: true, isReady: false, isNormalPrint: false };
    this.emit();
  }

  private handlePacket(buf: Uint8Array): void {
    if (buf.length < 8 || buf[0] !== 58) return;
    const type = buf[7];
    if (type === 10) {
      const flags = buf[1] & 0xff;
      const cacheSize = buf[4] & 0xff;
      const warningCode = (buf[6] >> 4) & 15;
      const isLackOfPaper = !!(flags & 128);
      const isBoxCoverOpened = !!(flags & 64);
      const isAbnormalData = !!(flags & 32);
      const isLowPower = !!(flags & 16);
      const isPrinting = !!(flags & 8);
      const isPrintError = !!(flags & 4);
      const isCancelPrinting = !!(flags & 2);
      const isBusy = cacheSize <= 40;
      const isWaiting = cacheSize <= 20;
      const isNormalPrint = !(
        isCancelPrinting ||
        isLackOfPaper ||
        isBoxCoverOpened ||
        isAbnormalData ||
        isLowPower ||
        isPrintError
      );
      const isReady = isNormalPrint && !isPrinting && !isWaiting;
      this.lastStatusPacketAt = Date.now();
      this.state = {
        isConnectErr: false,
        isLackOfPaper,
        isBoxCoverOpened,
        isAbnormalData,
        isLowPower,
        isPrinting,
        isPrintError,
        isCancelPrinting,
        cacheSize,
        warningCode,
        processedPages: isReady ? 0 : buf[3] & 0xff,
        isBusy,
        isWaiting,
        isNormalPrint,
        isReady,
      };
      this.emit();
    } else if (type === 90 || (buf.length > 15 && buf[15] === 90)) {
      const point: 200 | 300 = (buf[7] & 15) === 2 ? 300 : 200;
      this.point = point;
      this.details = {
        darkness: 1 + ((buf[3] >> 4) & 15),
        speed: 1 + (buf[3] & 15),
        paperType: 1 + ((buf[4] >> 4) & 15),
        paperFeed: 1 + (buf[4] & 15),
        close: 1 + ((buf[5] >> 4) & 15),
        language: 1 + (buf[5] & 15),
        sound: 1 + ((buf[6] >> 4) & 15),
        batteryLevel: buf[6] & 15,
        warning: (buf[7] >> 4) & 15,
        point,
      };
      this.emit();
    }
  }

  private async delay(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private usesWriteWithResponse(): boolean {
    return Boolean(
      this.writeChar?.properties.write && typeof this.writeChar.writeValueWithResponse === 'function',
    );
  }

  private async writeChunk(chunk: Uint8Array): Promise<void> {
    if (!this.writeChar) throw new Error('普趣蓝牙打印机未连接');
    const buf = chunk.slice().buffer;
    if (this.usesWriteWithResponse()) {
      await this.writeChar.writeValueWithResponse(buf);
    } else if (typeof this.writeChar.writeValueWithoutResponse === 'function') {
      await this.writeChar.writeValueWithoutResponse(buf);
    } else {
      await this.writeChar.writeValueWithResponse(buf);
    }
  }

  private async writePacket(data: number[] | Uint8Array): Promise<void> {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    const chunkDelayMs = this.usesWriteWithResponse() ? 22 : 35;
    for (let offset = 0; offset < bytes.length; offset += this.chunkSize) {
      const slice = bytes.slice(offset, offset + this.chunkSize);
      try {
        await this.writeChunk(slice);
      } catch (err) {
        if (this.chunkSize > 20) {
          // MTU 较小的设备回退到 20 字节分包并进一步降速
          const prevChunkSize = this.chunkSize;
          this.chunkSize = 20;
          for (let sub = offset; sub < Math.min(offset + prevChunkSize, bytes.length); sub += 20) {
            await this.writeChunk(bytes.slice(sub, sub + 20));
            await this.delay(28);
          }
          offset += prevChunkSize - this.chunkSize;
          continue;
        }
        throw err;
      }
      if (offset + this.chunkSize < bytes.length) {
        await this.delay(chunkDelayMs);
      }
    }
  }

  public async readDeviceDetails(): Promise<void> {
    await this.writePacket([58, 90, 0, 0, 0, 0, 0, 90]);
  }

  public async readDeviceState(): Promise<void> {
    await this.writePacket([58, 90, 0, 0, 0, 0, 0, 10]);
  }

  public async setDeviceDetails(
    darkness: number,
    speed: number,
    paperType?: number,
    options?: { paperFeed?: number; temporary?: boolean },
  ): Promise<void> {
    if (!this.isGattAlive()) {
      await this.ensureConnected();
    }
    const d = Math.max(1, Math.min(11, Math.round(darkness)));
    const s = Math.max(1, Math.min(5, Math.round(speed)));
    const cur = this.details || {
      darkness: d,
      speed: s,
      paperType: paperType ?? 2,
      paperFeed: 1,
      close: 1,
      language: 1,
      sound: 1,
      batteryLevel: 10,
      warning: 0,
      point: this.point,
    };
    const pt =
      typeof paperType === 'number' && [1, 2, 3, 4].includes(paperType)
        ? paperType
        : cur.paperType;
    const pf =
      typeof options?.paperFeed === 'number' && [1, 2].includes(options.paperFeed)
        ? options.paperFeed
        : cur.paperFeed;
    const cmd = [
      58,
      90,
      ((d & 15) << 4) | (s & 15),
      ((pt & 15) << 4) | (pf & 15),
      ((cur.close & 15) << 4) | (cur.language & 15),
      (cur.sound & 15) << 4,
      0,
      options?.temporary ? 202 : 218,
    ];
    await this.writePacket(cmd);
    this.details = { ...cur, darkness: d, speed: s, paperType: pt, paperFeed: pf };
    // 给设备预留参数生效时间，防止立即下发位图时仍沿用旧传感器/纸张间隔设置
    await this.delay(100);
  }

  public async setPaperType(paperType: PuquPaperType, temporary = false): Promise<void> {
    const d = this.details?.darkness ?? 5;
    const s = this.details?.speed ?? 3;
    await this.setDeviceDetails(d, s, paperType, { paperFeed: 1, temporary });
  }

  private async waitReady(timeoutMs = 10000, minCacheSize = 25): Promise<void> {
    const start = Date.now();
    let lastPoll = 0;
    while (Date.now() - start < timeoutMs) {
      if (!this.isGattAlive()) {
        throw new Error('普趣蓝牙连接已断开');
      }
      if (Date.now() - lastPoll >= 220) {
        lastPoll = Date.now();
        await this.readDeviceState().catch(() => {});
        await this.delay(40);
      }
      if (!this.state.isNormalPrint) {
        throw new Error(`打印机状态异常：${this.getStatusText()}`);
      }
      if (!this.notifyChar) return;
      if (!this.state.isWaiting && this.state.cacheSize >= minCacheSize) return;
      await this.delay(120);
    }
    throw new Error('等待打印机缓冲区就绪超时');
  }

  /**
   * 批量打印流控：保证打印机缓冲区内最多只有“下一张待打印标签”，避免一股脑下发导致溢出。
   * sentCountBeforeCurrent = 0: 等待打印机完全空闲
   * sentCountBeforeCurrent = 1: 允许预发送第 2 张（1 张在打印 + 1 张在缓冲区）
   * sentCountBeforeCurrent >= 2: 必须等待前面已完成页数追上 sentCountBeforeCurrent - 1（或打印机回到空闲）且缓存充裕
   */
  public async waitForNextBufferSlot(sentCountBeforeCurrent: number, timeoutMs = 25000): Promise<void> {
    if (!this.isGattAlive()) {
      await this.ensureConnected();
    }
    if (!this.notifyChar) {
      // 无状态通知特征值时退化为保守固定节流等待，避免连续下发溢出
      await this.delay(sentCountBeforeCurrent === 0 ? 150 : 1800);
      return;
    }

    const start = Date.now();
    let lastPoll = 0;
    const minRequiredDone = Math.max(0, sentCountBeforeCurrent - 1);
    while (Date.now() - start < timeoutMs) {
      if (!this.isGattAlive()) {
        throw new Error('普趣蓝牙连接已断开');
      }
      if (Date.now() - lastPoll >= 220) {
        lastPoll = Date.now();
        await this.readDeviceState().catch(() => {});
        await this.delay(45);
      }
      if (!this.state.isNormalPrint) {
        throw new Error(`打印机状态异常：${this.getStatusText()}`);
      }

      const bufferHealthy = !this.state.isWaiting && !this.state.isBusy && this.state.cacheSize >= 45;
      if (!bufferHealthy) {
        await this.delay(140);
        continue;
      }

      if (sentCountBeforeCurrent === 0) {
        if (!this.state.isPrinting) return;
      } else if (sentCountBeforeCurrent === 1) {
        if (Date.now() - this.lastStatusPacketAt <= 1200) return;
      } else {
        // 已有 >=2 张进入打印机，只有当至少 (sent - 1) 张已完成或打印机已空闲时才放行下一张
        if (!this.state.isPrinting || this.state.processedPages >= minRequiredDone) {
          return;
        }
      }
      await this.delay(140);
    }
    throw new Error('等待打印机处理完上一张标签超时，为防止缓冲区溢出已暂停发送');
  }

  /** 等待批量打印的最后缓冲任务执行完成 */
  public async waitForPrintIdle(timeoutMs = 15000): Promise<void> {
    if (!this.isGattAlive()) return;
    if (!this.notifyChar) {
      await this.delay(900);
      return;
    }
    const start = Date.now();
    let lastPoll = 0;
    while (Date.now() - start < timeoutMs) {
      if (!this.isGattAlive()) return;
      if (Date.now() - lastPoll >= 240) {
        lastPoll = Date.now();
        await this.readDeviceState().catch(() => {});
        await this.delay(45);
      }
      if (!this.state.isNormalPrint) {
        throw new Error(`打印机状态异常：${this.getStatusText()}`);
      }
      if (!this.state.isPrinting && !this.state.isWaiting) {
        return;
      }
      await this.delay(150);
    }
  }

  public async printBitmap(rgba: Uint8ClampedArray, width: number, height: number, dpi: 200 | 300): Promise<void> {
    if (!this.isGattAlive()) {
      await this.ensureConnected();
    }
    if (!this.isConnected || !this.writeChar) {
      throw new Error('请先连接普趣蓝牙打印机');
    }

    await this.readDeviceState().catch(() => {});
    await this.delay(40);
    await this.waitReady();

    const padded = padBitmapWidthTo8(rgba, width, height);
    const compressed = compressBitmapForPuquBLE(padded.bitmap, padded.width, padded.height);
    const pxPerMm = dpi === 300 ? 12 : 8;
    const cmdFlag = dpi === 300 ? 6 : 5;

    const header = [
      58,
      Math.floor(padded.width / pxPerMm),
      padded.height & 0xff,
      (padded.height >> 8) & 0xff,
      compressed.length & 0xff,
      (compressed.length >> 8) & 0xff,
      (compressed.length >> 16) & 0xff,
      cmdFlag,
    ];

    await this.writePacket(header);
    await this.delay(15);
    await this.writePacket(compressed);
    await this.delay(80);
  }
}

export const puquBleClient = new PuquWebBluetoothClient();
