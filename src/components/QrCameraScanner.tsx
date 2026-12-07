import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff, Flashlight, RefreshCw, Sparkles, ZoomIn, ZoomOut } from 'lucide-react';

interface NativeBarcodeResult {
  rawValue: string;
  cornerPoints?: Array<{ x: number; y: number }>;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<NativeBarcodeResult[]>;
}

interface NativeBarcodeDetectorCtor {
  new (opts?: { formats?: string[] }): NativeBarcodeDetector;
}

interface ExtendedTrackCapabilities extends MediaTrackCapabilities {
  zoom?: { min?: number; max?: number; step?: number };
  torch?: boolean;
}

interface ExtendedConstraintSet extends MediaTrackConstraintSet {
  zoom?: number;
  torch?: boolean;
}

class QRPreprocessor {
  private bufferSize = 0;
  private gray = new Uint8Array(0);
  private temp = new Uint8Array(0);
  private out = new Uint8ClampedArray(0);

  private ensureBuffers(width: number, height: number): void {
    const size = width * height;
    if (this.bufferSize < size) {
      this.bufferSize = size;
      this.gray = new Uint8Array(size);
      this.temp = new Uint8Array(size);
      this.out = new Uint8ClampedArray(size * 4);
    }
  }

  /** 快速可分离形态学暗部膨胀：连接圆角/圆形点阵 QR 码模块 */
  dilateDark(srcData: Uint8ClampedArray, width: number, height: number, radius: number): Uint8ClampedArray {
    this.ensureBuffers(width, height);
    const totalPixels = width * height;
    const gray = this.gray;
    const temp = this.temp;

    let minLum = 255;
    let maxLum = 0;
    for (let i = 0, j = 0; i < totalPixels * 4; i += 4, j++) {
      const lum = (srcData[i] + (srcData[i + 1] << 1) + srcData[i + 2]) >> 2;
      gray[j] = lum;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
    }

    const contrastRange = maxLum - minLum;
    if (contrastRange > 30 && contrastRange < 180) {
      const invRange = 255 / contrastRange;
      for (let j = 0; j < totalPixels; j++) {
        let v = Math.round((gray[j] - minLum) * invRange);
        if (v < 0) v = 0;
        else if (v > 255) v = 255;
        gray[j] = v;
      }
    }

    for (let y = 0; y < height; y++) {
      const yOff = y * width;
      for (let x = 0; x < width; x++) {
        let m = gray[yOff + x];
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(width - 1, x + radius);
        for (let nx = x0; nx <= x1; nx++) {
          const v = gray[yOff + nx];
          if (v < m) {
            m = v;
            if (m === 0) break;
          }
        }
        temp[yOff + x] = m;
      }
    }

    const out = new Uint8ClampedArray(this.out.buffer, 0, totalPixels * 4);
    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - radius);
      const y1 = Math.min(height - 1, y + radius);
      for (let x = 0; x < width; x++) {
        let m = temp[y * width + x];
        for (let ny = y0; ny <= y1; ny++) {
          const v = temp[ny * width + x];
          if (v < m) {
            m = v;
            if (m === 0) break;
          }
        }
        const idx = (y * width + x) * 4;
        out[idx] = m;
        out[idx + 1] = m;
        out[idx + 2] = m;
        out[idx + 3] = 255;
      }
    }
    return out;
  }
}

const CAMERA_PREF_KEY = 'lcsc_preferred_camera_v1';

interface QrCameraScannerProps {
  onDetected: (text: string) => void;
  onError?: (msg: string) => void;
  pauseWhenModalOpen?: boolean;
}

export const QrCameraScanner: React.FC<QrCameraScannerProps> = ({
  onDetected,
  onError,
  pauseWhenModalOpen = false,
}) => {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedCamera, setSelectedCamera] = useState<string>(() => {
    try {
      return localStorage.getItem(CAMERA_PREF_KEY) || 'environment';
    } catch {
      return 'environment';
    }
  });
  const [running, setRunning] = useState(false);
  const [enhancedMode, setEnhancedMode] = useState(true);
  const [zoom, setZoom] = useState(1.0);
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [fps, setFps] = useState(0);
  const [engineLabel, setEngineLabel] = useState('待机中');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const helperCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const runningRef = useRef(false);
  const pausedRef = useRef(pauseWhenModalOpen);
  const enhancedRef = useRef(enhancedMode);
  const zoomRef = useRef(zoom);
  const hasHwZoomRef = useRef(false);
  const hwZoomRangeRef = useRef<{ min: number; max: number }>({ min: 1.0, max: 4.0 });
  const detectorRef = useRef<NativeBarcodeDetector | null>(null);
  const preprocessorRef = useRef<QRPreprocessor>(new QRPreprocessor());
  const frameIndexRef = useRef(0);
  const fpsCounterRef = useRef({ count: 0, lastAt: performance.now() });
  const lastDecodedRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    pausedRef.current = pauseWhenModalOpen;
  }, [pauseWhenModalOpen]);

  useEffect(() => {
    enhancedRef.current = enhancedMode;
  }, [enhancedMode]);

  useEffect(() => {
    const win = window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor };
    if (win.BarcodeDetector) {
      try {
        detectorRef.current = new win.BarcodeDetector({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'data_matrix'],
        });
      } catch {
        try {
          detectorRef.current = new win.BarcodeDetector({ formats: ['qr_code'] });
        } catch {
          detectorRef.current = null;
        }
      }
    }
    helperCanvasRef.current = document.createElement('canvas');
  }, []);

  const loadDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list.filter((d) => d.kind === 'videoinput');
      setDevices(cams);
    } catch {
      // ignore enumeration failures before permission
    }
  }, []);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  const applyZoom = useCallback((nextZoom: number) => {
    const clamped = Math.max(1.0, Math.min(4.0, Math.round(nextZoom * 10) / 10));
    zoomRef.current = clamped;
    setZoom(clamped);

    const track = streamRef.current?.getVideoTracks()?.[0];
    if (track && hasHwZoomRef.current) {
      const { min, max } = hwZoomRangeRef.current;
      const target = Math.max(min, Math.min(max, clamped));
      track.applyConstraints({ advanced: [{ zoom: target } as ExtendedConstraintSet] }).catch(() => {
        hasHwZoomRef.current = false;
      });
    }
    if (videoRef.current) {
      videoRef.current.style.transform =
        !hasHwZoomRef.current && clamped > 1.0 ? `scale(${clamped})` : 'none';
      videoRef.current.style.transformOrigin = 'center center';
    }
  }, []);

  const stopCamera = useCallback(() => {
    runningRef.current = false;
    setRunning(false);
    setHasTorch(false);
    setTorchOn(false);
    setFps(0);
    setEngineLabel('已关闭');

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.style.transform = 'none';
    }
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && canvasRef.current) {
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const tick = useCallback(async () => {
    if (!runningRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const helper = helperCanvasRef.current;
    if (!video || !canvas || !helper || pausedRef.current || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      if (runningRef.current) {
        rafRef.current = requestAnimationFrame(() => {
          void tick();
        });
      }
      return;
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const hCtx = helper.getContext('2d', { willReadFrequently: true });
    if (!ctx || !hCtx) return;

    try {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (canvas.width !== vw || canvas.height !== vh) {
        canvas.width = vw;
        canvas.height = vh;
      }

      // 下采样至最大 800px，提高移动端帧率
      const maxDim = 800;
      const scale = Math.min(1.0, maxDim / Math.max(vw, vh));
      const scanW = Math.max(1, Math.round(vw * scale));
      const scanH = Math.max(1, Math.round(vh * scale));
      if (helper.width !== scanW || helper.height !== scanH) {
        helper.width = scanW;
        helper.height = scanH;
      }

      const fpsStats = fpsCounterRef.current;
      fpsStats.count += 1;
      frameIndexRef.current += 1;
      const now = performance.now();
      if (now - fpsStats.lastAt >= 1000) {
        setFps(Math.round((fpsStats.count * 1000) / (now - fpsStats.lastAt)));
        fpsStats.count = 0;
        fpsStats.lastAt = now;
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (!hasHwZoomRef.current && zoomRef.current > 1.0) {
        const cropW = vw / zoomRef.current;
        const cropH = vh / zoomRef.current;
        const cropX = (vw - cropW) / 2;
        const cropY = (vh - cropH) / 2;
        hCtx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, scanW, scanH);
      } else {
        hCtx.drawImage(video, 0, 0, scanW, scanH);
      }

      const rawImageData = hCtx.getImageData(0, 0, scanW, scanH);
      let decoded: string | null = null;
      let points: Array<{ x: number; y: number }> | null = null;
      let engine = '';

      // Stage 1a: 原生硬件加速 BarcodeDetector
      if (detectorRef.current) {
        try {
          const found = await detectorRef.current.detect(video);
          if (found?.length && found[0].rawValue) {
            decoded = found[0].rawValue;
            points = found[0].cornerPoints || null;
            engine = '硬件加速 BarcodeDetector';
          }
        } catch {
          detectorRef.current = null;
        }
      }

      // Stage 1b: 标准 jsQR
      if (!decoded) {
        const code = jsQR(rawImageData.data, scanW, scanH, { inversionAttempts: 'dontInvert' });
        if (code) {
          decoded = code.data;
          points = [
            code.location.topLeftCorner,
            code.location.topRightCorner,
            code.location.bottomRightCorner,
            code.location.bottomLeftCorner,
          ];
          engine = 'jsQR 标准解码';
        }
      }

      // Stage 2: 圆角/点阵形态学膨胀修复
      if (!decoded && enhancedRef.current) {
        const idx = frameIndexRef.current;
        const radius = idx % 2 === 0 ? 2 : idx % 4 === 1 ? 1 : 3;
        const dilated = preprocessorRef.current.dilateDark(rawImageData.data, scanW, scanH, radius);
        const code = jsQR(dilated, scanW, scanH, { inversionAttempts: 'dontInvert' });
        if (code) {
          decoded = code.data;
          points = [
            code.location.topLeftCorner,
            code.location.topRightCorner,
            code.location.bottomRightCorner,
            code.location.bottomLeftCorner,
          ];
          engine = `点阵形态学修复 (r=${radius})`;
        }
      }

      // Stage 3: 取景中心 60% ROI 聚焦增强
      if (!decoded && enhancedRef.current && frameIndexRef.current % 2 === 1) {
        const cropW = Math.round(scanW * 0.6);
        const cropH = Math.round(scanH * 0.6);
        const cropX = Math.round((scanW - cropW) / 2);
        const cropY = Math.round((scanH - cropH) / 2);
        const cropData = hCtx.getImageData(cropX, cropY, cropW, cropH);
        const dilatedCrop = preprocessorRef.current.dilateDark(cropData.data, cropW, cropH, 2);
        const code = jsQR(dilatedCrop, cropW, cropH, { inversionAttempts: 'dontInvert' });
        if (code) {
          decoded = code.data;
          points = [
            { x: code.location.topLeftCorner.x + cropX, y: code.location.topLeftCorner.y + cropY },
            { x: code.location.topRightCorner.x + cropX, y: code.location.topRightCorner.y + cropY },
            { x: code.location.bottomRightCorner.x + cropX, y: code.location.bottomRightCorner.y + cropY },
            { x: code.location.bottomLeftCorner.x + cropX, y: code.location.bottomLeftCorner.y + cropY },
          ];
          engine = '中心 ROI 聚焦增强';
        }
      }

      // Stage 4: 反色二维码
      if (!decoded && frameIndexRef.current % 6 === 0) {
        const code = jsQR(rawImageData.data, scanW, scanH, { inversionAttempts: 'onlyInvert' });
        if (code) {
          decoded = code.data;
          points = [
            code.location.topLeftCorner,
            code.location.topRightCorner,
            code.location.bottomRightCorner,
            code.location.bottomLeftCorner,
          ];
          engine = '反色模式解码';
        }
      }

      if (decoded) {
        if (points && points.length >= 4) {
          const mapped =
            engine === '硬件加速 BarcodeDetector'
              ? !hasHwZoomRef.current && zoomRef.current > 1.0
                ? points.map((p) => ({
                    x: canvas.width / 2 + (p.x - canvas.width / 2) * zoomRef.current,
                    y: canvas.height / 2 + (p.y - canvas.height / 2) * zoomRef.current,
                  }))
                : points
              : points.map((p) => ({
                  x: (p.x / scanW) * canvas.width,
                  y: (p.y / scanH) * canvas.height,
                }));

          ctx.beginPath();
          ctx.moveTo(mapped[0].x, mapped[0].y);
          for (let i = 1; i < mapped.length; i++) {
            ctx.lineTo(mapped[i].x, mapped[i].y);
          }
          ctx.closePath();
          ctx.lineWidth = 4;
          ctx.strokeStyle = '#10b981';
          ctx.stroke();
          ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
          ctx.fill();
        }

        setEngineLabel(engine);
        const nowTs = Date.now();
        if (decoded !== lastDecodedRef.current.text || nowTs - lastDecodedRef.current.at >= 1200) {
          lastDecodedRef.current = { text: decoded, at: nowTs };
          onDetectedRef.current(decoded);
        }
      }
    } catch {
      // ignore transient frame error
    } finally {
      if (runningRef.current) {
        rafRef.current = requestAnimationFrame(() => {
          void tick();
        });
      }
    }
  }, []);

  const startCamera = useCallback(
    async (camOverride?: string) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        const msg = !window.isSecureContext
          ? '当前页面不是 HTTPS 安全上下文，浏览器禁止调用摄像头，请使用 https:// 或 localhost 访问。'
          : '当前浏览器不支持摄像头接口 (getUserMedia)。';
        onError?.(msg);
        return;
      }

      const targetCam = camOverride ?? selectedCamera;
      stopCamera();

      const videoConstraints: MediaTrackConstraints = {
        width: { ideal: 1280 },
        height: { ideal: 720 },
      };
      if (targetCam === 'environment' || targetCam === 'user') {
        videoConstraints.facingMode = { ideal: targetCam };
      } else {
        videoConstraints.deviceId = { exact: targetCam };
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
        streamRef.current = stream;

        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.muted = true;
          videoEl.playsInline = true;
          videoEl.setAttribute('playsinline', 'true');
          videoEl.setAttribute('muted', 'true');
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => {});
        }

        // 获取权限后立刻刷新物理镜头列表（可展示主摄 / 广角 / 长焦名称）
        await loadDevices();

        const track = stream.getVideoTracks()?.[0];
        if (track?.getCapabilities) {
          const caps = track.getCapabilities() as ExtendedTrackCapabilities;
          if (caps.zoom) {
            hasHwZoomRef.current = true;
            hwZoomRangeRef.current = {
              min: caps.zoom.min || 1.0,
              max: Math.min(8.0, caps.zoom.max || 4.0),
            };
          } else {
            hasHwZoomRef.current = false;
          }
          setHasTorch(Boolean(caps.torch));
        } else {
          hasHwZoomRef.current = false;
          setHasTorch(false);
        }

        runningRef.current = true;
        setRunning(true);
        setEngineLabel('高速扫描中...');
        applyZoom(zoomRef.current);

        rafRef.current = requestAnimationFrame(() => {
          void tick();
        });
      } catch (err) {
        const e = err as Error;
        let msg = '无法启动摄像头：' + e.message;
        if (e.name === 'NotAllowedError' || e.name === 'PermissionDeniedError') {
          msg = '摄像头权限被拒绝，请在浏览器地址栏允许访问摄像头。';
        } else if (!window.isSecureContext) {
          msg = '当前非 HTTPS 安全上下文，浏览器禁止调用摄像头。';
        } else if (e.name === 'OverconstrainedError') {
          msg = '所选摄像头不支持当前分辨率/约束，请尝试切换其他镜头或选择“后置摄像头 (默认推荐)”。';
        }
        onError?.(msg);
      }
    },
    [applyZoom, loadDevices, onError, selectedCamera, stopCamera, tick],
  );

  const handleCameraChange = (val: string) => {
    setSelectedCamera(val);
    try {
      localStorage.setItem(CAMERA_PREF_KEY, val);
    } catch {
      // ignore storage errors
    }
    if (runningRef.current) {
      void startCamera(val);
    }
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as ExtendedConstraintSet] });
      setTorchOn(next);
    } catch {
      onError?.('当前摄像头不支持闪光灯控制');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
      {/* 摄像头选择与开关控制条 */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <select
          className="select"
          style={{ flex: '1 1 200px' }}
          value={selectedCamera}
          onChange={(e) => handleCameraChange(e.target.value)}
          title="选择摄像头镜头（若默认命中长焦导致对焦慢，可切换为主摄/广角镜头）"
        >
          <option value="environment">📷 后置摄像头 (默认推荐)</option>
          <option value="user">🤳 前置摄像头</option>
          {devices.map((d, idx) => (
            <option key={d.deviceId || idx} value={d.deviceId}>
              📹 {d.label || `摄像头 ${idx + 1}`}
            </option>
          ))}
        </select>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => void loadDevices()}
          title="刷新可用摄像头列表"
        >
          <RefreshCw size={14} />
        </button>

        <button
          type="button"
          className={`btn btn-sm ${running ? 'btn-danger' : 'btn-primary'}`}
          onClick={() => (running ? stopCamera() : void startCamera())}
        >
          {running ? (
            <>
              <CameraOff size={14} /> 关闭摄像头
            </>
          ) : (
            <>
              <Camera size={14} /> 开启扫码摄像头
            </>
          )}
        </button>
      </div>

      {/* 高速增强与变焦控制（开启摄像头时显示） */}
      {running && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 10px',
            borderRadius: 8,
            background: 'var(--bg-2)',
            border: '1px solid var(--border)',
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => applyZoom(zoom - 0.5)}
              title="缩小"
            >
              <ZoomOut size={13} />
            </button>
            <input
              type="range"
              min="1"
              max="4"
              step="0.1"
              value={zoom}
              onChange={(e) => applyZoom(Number(e.target.value))}
              style={{ width: 90 }}
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => applyZoom(zoom + 0.5)}
              title="放大"
            >
              <ZoomIn size={13} />
            </button>
            <span className="mono" style={{ minWidth: 34 }}>{zoom.toFixed(1)}×</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={enhancedMode}
                onChange={(e) => setEnhancedMode(e.target.checked)}
              />
              <Sparkles size={13} color="var(--accent)" />
              圆角/点阵增强
            </label>

            {hasTorch && (
              <button
                type="button"
                className={`btn btn-sm ${torchOn ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => void toggleTorch()}
              >
                <Flashlight size={13} /> 补光
              </button>
            )}
          </div>
        </div>
      )}

      {/* 取景框 + 实时识别叠加层（保持 DOM 常驻挂载，避免 getUserMedia 回调时 videoRef 为 null 导致黑屏） */}
      <div
        style={{
          display: running ? 'block' : 'none',
          position: 'relative',
          width: '100%',
          aspectRatio: '4 / 3',
          maxHeight: 360,
          overflow: 'hidden',
          borderRadius: 10,
          background: '#000',
          border: '1px solid var(--border)',
        }}
        onDoubleClick={() => applyZoom(zoom > 1.2 ? 1.0 : 2.0)}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          onLoadedMetadata={() => {
            if (videoRef.current && streamRef.current) {
              void videoRef.current.play().catch(() => {});
            }
          }}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
        <canvas
          ref={canvasRef}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            pointerEvents: 'none',
          }}
        />
        {/* 中心取景参考框 */}
        <div
          style={{
            position: 'absolute',
            left: '20%',
            top: '20%',
            width: '60%',
            height: '60%',
            border: '2px dashed rgba(59, 130, 246, 0.75)',
            borderRadius: 10,
            pointerEvents: 'none',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: 8,
            right: 8,
            bottom: 8,
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 11,
            color: '#e2e8f0',
            background: 'rgba(15, 23, 42, 0.72)',
            padding: '4px 8px',
            borderRadius: 6,
            pointerEvents: 'none',
          }}
        >
          <span>{engineLabel}</span>
          <span className="mono">{fps} FPS · 双击画面切换 2×</span>
        </div>
      </div>
    </div>
  );
};
