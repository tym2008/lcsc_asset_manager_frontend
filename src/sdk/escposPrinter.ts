// 标准 ESC/POS 热敏小票打印驱动（Web Serial 串口 + WebUSB，使用 GS v 0 光栅位图实现全汉字/二维码零乱码兼容）

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.serial?.requestPort === 'function';
}

export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.usb?.requestDevice === 'function';
}

function rgbaToMonoRows(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): { bytesPerRow: number; rows: Uint8Array[] } {
  const bytesPerRow = Math.ceil(width / 8);
  const rows: Uint8Array[] = [];
  for (let y = 0; y < height; y++) {
    const row = new Uint8Array(bytesPerRow);
    for (let xByte = 0; xByte < bytesPerRow; xByte++) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) {
        const x = xByte * 8 + bit;
        if (x < width) {
          const idx = 4 * (y * width + x);
          const a = rgba[idx + 3];
          if (a !== 0) {
            const lum = (299 * rgba[idx] + 587 * rgba[idx + 1] + 114 * rgba[idx + 2] + 500) / 1000;
            if (lum < 200) {
              byte |= 1 << (7 - bit);
            }
          }
        }
      }
      row[xByte] = byte;
    }
    rows.push(row);
  }
  return { bytesPerRow, rows };
}

function buildEscPosRasterCommands(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { feedLines?: number; cutPaper?: boolean },
): Uint8Array[] {
  const { bytesPerRow, rows } = rgbaToMonoRows(rgba, width, height);
  const chunks: Uint8Array[] = [];

  // ESC @ 初始化打印机
  chunks.push(new Uint8Array([0x1b, 0x40]));

  // 按 256 像素高分段输出 GS v 0 光栅位图，适应任意长度小票而不溢出机器缓存
  const bandHeight = 256;
  const xL = bytesPerRow & 0xff;
  const xH = (bytesPerRow >> 8) & 0xff;

  for (let yStart = 0; yStart < rows.length; yStart += bandHeight) {
    const bandRows = Math.min(bandHeight, rows.length - yStart);
    const yL = bandRows & 0xff;
    const yH = (bandRows >> 8) & 0xff;
    const header = new Uint8Array([0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH]);
    const band = new Uint8Array(header.length + bandRows * bytesPerRow);
    band.set(header, 0);
    for (let r = 0; r < bandRows; r++) {
      band.set(rows[yStart + r], header.length + r * bytesPerRow);
    }
    chunks.push(band);
  }

  const feedLines = Math.max(0, Math.min(10, Math.round(options?.feedLines ?? 2)));
  if (feedLines > 0) {
    chunks.push(new Uint8Array([0x1b, 0x64, feedLines]));
  }
  if (options?.cutPaper) {
    // GS V 66 0 (带走纸半切)
    chunks.push(new Uint8Array([0x1d, 0x56, 0x42, 0x00]));
  }
  return chunks;
}

class EscPosTransportManager {
  private serialPort: SerialPort | null = null;
  private serialBaudRate = 9600;
  private usbDevice: USBDevice | null = null;
  private usbOutEndpoint: number | null = null;
  private listeners = new Set<() => void>();

  public serialName = '';
  public usbName = '';

  public get isSerialConnected(): boolean {
    return Boolean(this.serialPort?.writable);
  }

  public get isUsbConnected(): boolean {
    return Boolean(this.usbDevice?.opened && this.usbOutEndpoint !== null);
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
  }

  public async connectSerial(baudRate = 9600): Promise<void> {
    if (!isWebSerialSupported() || !navigator.serial) {
      throw new Error('当前浏览器不支持 Web Serial（请使用桌面 Chrome / Edge 且通过 HTTPS 或 localhost 访问）');
    }
    const port = await navigator.serial.requestPort();
    if (this.serialPort && this.serialPort !== port) {
      await this.disconnectSerial().catch(() => {});
    }
    if (!port.writable) {
      await port.open({ baudRate });
    }
    this.serialPort = port;
    this.serialBaudRate = baudRate;
    const info = port.getInfo();
    this.serialName = info.usbVendorId
      ? `串口小票机 (${info.usbVendorId.toString(16)}:${(info.usbProductId || 0).toString(16)} · ${baudRate})`
      : `串口小票机 (${baudRate} bps)`;
    this.emit();
  }

  public async disconnectSerial(): Promise<void> {
    const port = this.serialPort;
    this.serialPort = null;
    this.serialName = '';
    if (port) {
      await port.close().catch(() => {});
    }
    this.emit();
  }

  public async connectUsb(): Promise<void> {
    if (!isWebUsbSupported() || !navigator.usb) {
      throw new Error('当前浏览器不支持 WebUSB（请使用桌面/Android Chrome 或 Edge，且通过 HTTPS 访问）');
    }
    const dev = await navigator.usb.requestDevice({ filters: [] });
    if (this.usbDevice && this.usbDevice !== dev && this.usbDevice.opened) {
      await this.usbDevice.close().catch(() => {});
    }
    if (!dev.opened) {
      await dev.open();
    }
    if (!dev.configuration) {
      const cfgVal = dev.configurations[0]?.configurationValue ?? 1;
      await dev.selectConfiguration(cfgVal);
    }

    let claimedIface: number | null = null;
    let outEp: number | null = null;
    const ifaces = dev.configuration?.interfaces || [];
    for (const iface of ifaces) {
      const alt = iface.alternate;
      const bulkOut = alt.endpoints.find((ep) => ep.direction === 'out' && ep.type === 'bulk');
      if (bulkOut) {
        await dev.claimInterface(iface.interfaceNumber);
        claimedIface = iface.interfaceNumber;
        outEp = bulkOut.endpointNumber;
        break;
      }
    }

    if (claimedIface === null || outEp === null) {
      await dev.close().catch(() => {});
      throw new Error('未在该 USB 设备上找到热敏打印 Bulk OUT 端点（Windows 系统需为 USB 打印机配置 WinUSB 或改用串口/浏览器打印）');
    }

    this.usbDevice = dev;
    this.usbOutEndpoint = outEp;
    this.usbName = dev.productName || `USB 小票机 (${dev.vendorId.toString(16)}:${dev.productId.toString(16)})`;
    this.emit();
  }

  public async disconnectUsb(): Promise<void> {
    const dev = this.usbDevice;
    this.usbDevice = null;
    this.usbOutEndpoint = null;
    this.usbName = '';
    if (dev?.opened) {
      await dev.close().catch(() => {});
    }
    this.emit();
  }

  public async printBitmap(
    transport: 'serial' | 'usb',
    rgba: Uint8ClampedArray,
    width: number,
    height: number,
    options?: { baudRate?: number; feedLines?: number; cutPaper?: boolean },
  ): Promise<void> {
    const packets = buildEscPosRasterCommands(rgba, width, height, {
      feedLines: options?.feedLines ?? 2,
      cutPaper: options?.cutPaper ?? true,
    });

    if (transport === 'serial') {
      if (!this.serialPort?.writable) {
        await this.connectSerial(options?.baudRate || this.serialBaudRate || 9600);
      }
      const writer = this.serialPort?.writable?.getWriter();
      if (!writer) throw new Error('串口不可写，请重新连接串口小票机');
      try {
        const chunkLen = 512;
        for (const pkt of packets) {
          for (let i = 0; i < pkt.length; i += chunkLen) {
            await writer.write(pkt.slice(i, i + chunkLen));
            await new Promise((r) => setTimeout(r, 4));
          }
        }
      } finally {
        writer.releaseLock();
      }
      return;
    }

    if (!this.usbDevice?.opened || this.usbOutEndpoint === null) {
      await this.connectUsb();
    }
    if (!this.usbDevice || this.usbOutEndpoint === null) {
      throw new Error('USB 小票机未连接');
    }
    const chunkLen = 4096;
    for (const pkt of packets) {
      for (let i = 0; i < pkt.length; i += chunkLen) {
        await this.usbDevice.transferOut(this.usbOutEndpoint, pkt.slice(i, i + chunkLen));
      }
    }
  }
}

export const escposClient = new EscPosTransportManager();
