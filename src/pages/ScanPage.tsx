import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  PackagePlus,
  ReceiptText,
  RotateCcw,
  ScanLine,
  Search,
  X,
} from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import { QrCameraScanner } from '../components/QrCameraScanner';
import { ReceiptPrintModal } from '../components/ReceiptPrintModal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { ReceiptOrderData } from '../sdk/receiptTemplates';
import { decodeScanText, type DecodedScan, type QrAliasMap } from '../utils/scanDecoder';

interface PlatformOption {
  id: number;
  name: string;
  code: string;
  platform_type?: 'standard' | 'loose';
  is_default?: number;
}

interface ScanOverview {
  today: { in: number; out: number; inQty: number; outQty: number };
  recent_scans: Array<Record<string, unknown>>;
  platforms: PlatformOption[];
  qr_aliases: QrAliasMap;
}

interface ResolvedPartSummary {
  part_id: number;
  internal_id: number;
  model: string;
  part_no: string;
  customer_part_no: string;
  product_name: string;
  brand: string;
  package: string;
  stock: number;
  platform_id: number;
  platform_name: string;
  platform_type: string;
}

interface ScanResolveResponse {
  ok: boolean;
  found: boolean;
  ambiguous?: boolean;
  keyword?: string;
  candidates?: ResolvedPartSummary[];
  part_id?: number;
  internal_id?: number;
  model?: string;
  part_no?: string;
  customer_part_no?: string;
  product_name?: string;
  brand?: string;
  package?: string;
  stock?: number;
  platform_id?: number;
  platform_name?: string;
  platform_type?: string;
  matched_by?: string;
}

interface LcscLookupResult {
  found: boolean;
  cached?: boolean;
  platform_part_no?: string;
  model?: string;
  product_name?: string;
  package?: string;
  brand?: string;
  product_type?: string;
  datasheet?: string;
  parameters?: string;
  image_url?: string;
  source?: string;
  reason?: string;
}

interface ManualPartForm {
  platform_id: number;
  platform_part_no: string;
  customer_part_no: string;
  model: string;
  product_name: string;
  product_type: string;
  package: string;
  brand: string;
  location: string;
  purchase_url: string;
  low_stock_threshold: string;
  datasheet: string;
  parameters: string;
  qty: string;
  remark: string;
}

function emptyPartForm(defaultPlatformId: number): ManualPartForm {
  return {
    platform_id: defaultPlatformId,
    platform_part_no: '',
    customer_part_no: '',
    model: '',
    product_name: '',
    product_type: '',
    package: '',
    brand: '',
    location: '',
    purchase_url: '',
    low_stock_threshold: '',
    datasheet: '',
    parameters: '',
    qty: '1',
    remark: '',
  };
}

function pickField(fields: Record<string, string> | null, keys: string[]): string {
  if (!fields) return '';
  for (const k of keys) {
    const lower = k.toLowerCase();
    for (const [fk, fv] of Object.entries(fields)) {
      if (fk.toLowerCase() === lower && String(fv ?? '').trim() !== '') {
        return String(fv).trim();
      }
    }
  }
  return '';
}

export const ScanPage: React.FC = () => {
  const { toast } = useToast();
  const auth = useAuth();
  void auth;

  const [overview, setOverview] = useState<ScanOverview | null>(null);
  const [mode, setMode] = useState<'in' | 'out'>('in');
  const [rawCode, setRawCode] = useState('');
  const [platformId, setPlatformId] = useState<number>(0);

  // 扫码弹窗确认状态
  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [scanResolving, setScanResolving] = useState(false);
  const [scanSubmitting, setScanSubmitting] = useState(false);
  const [scanDecoded, setScanDecoded] = useState<DecodedScan | null>(null);
  const [scanResolved, setScanResolved] = useState<ScanResolveResponse | null>(null);
  const [selectedPart, setSelectedPart] = useState<ResolvedPartSummary | null>(null);
  const [createNewOnScan, setCreateNewOnScan] = useState(false);
  const [scanMode, setScanMode] = useState<'in' | 'out'>('in');
  const [scanQty, setScanQty] = useState('1');
  const [scanRemark, setScanRemark] = useState('');
  const [scanNewForm, setScanNewForm] = useState<ManualPartForm>(() => emptyPartForm(0));
  const [lcscFetchingScan, setLcscFetchingScan] = useState(false);
  const [lcscStatusScan, setLcscStatusScan] = useState('');
  const scanQtyInputRef = useRef<HTMLInputElement | null>(null);

  // 手动填写物料入库弹窗状态
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualTab, setManualTab] = useState<'new' | 'existing'>('new');
  const [manualForm, setManualForm] = useState<ManualPartForm>(() => emptyPartForm(0));
  const [lcscFetchingManual, setLcscFetchingManual] = useState(false);
  const [lcscStatusManual, setLcscStatusManual] = useState('');
  const [manualSubmitting, setManualSubmitting] = useState(false);
  const [searchKeyword, setSearchKeyword] = useState('');
  const [searchResults, setSearchResults] = useState<Array<Record<string, unknown>>>([]);
  const [searchingParts, setSearchingParts] = useState(false);
  const [pickedExisting, setPickedExisting] = useState<Record<string, unknown> | null>(null);
  const [existingQty, setExistingQty] = useState('1');
  const [existingRemark, setExistingRemark] = useState('');
  const [scanReceiptOrder, setScanReceiptOrder] = useState<ReceiptOrderData | null>(null);

  const rawInputRef = useRef<HTMLInputElement | null>(null);

  const defaultPlatId = useMemo(() => {
    const plats = overview?.platforms || [];
    const def = plats.find((p) => Number(p.is_default) === 1);
    return def?.id ?? plats[0]?.id ?? 1;
  }, [overview?.platforms]);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiGet<ScanOverview>('scan.overview');
      setOverview(res);
      if (res.platforms?.length && !platformId) {
        const def = res.platforms.find((p) => Number(p.is_default) === 1);
        setPlatformId(def?.id ?? res.platforms[0].id);
      }
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }, [platformId, toast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (scanModalOpen) {
      const timer = setTimeout(() => {
        scanQtyInputRef.current?.focus();
        scanQtyInputRef.current?.select();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [scanModalOpen, selectedPart, createNewOnScan]);

  const getPlatformType = (pid: number): 'standard' | 'loose' => {
    const plat = overview?.platforms.find((p) => p.id === pid);
    return plat?.platform_type === 'loose' ? 'loose' : 'standard';
  };

  const fetchLcscDetails = useCallback(
    async (
      query: string,
      setForm: React.Dispatch<React.SetStateAction<ManualPartForm>>,
      setFetching: React.Dispatch<React.SetStateAction<boolean>>,
      setStatus: React.Dispatch<React.SetStateAction<string>>,
      silentIfNotFound = false,
    ) => {
      const q = query.trim();
      if (!q) {
        if (!silentIfNotFound) toast('请先输入立创 C 编号（如 C2927280）或型号', 'warning');
        return;
      }
      setFetching(true);
      setStatus(`正在查询立创商城公开参数 (${q})...`);
      try {
        const info = await apiGet<LcscLookupResult>('parts.lcsc_lookup', { code: q });
        if (!info.found) {
          setStatus(info.reason || '未在立创商城查询到公开参数');
          if (!silentIfNotFound) {
            toast(info.reason || '未查询到该物料参数，请手动填写', 'warning');
          }
          return;
        }
        setForm((prev) => ({
          ...prev,
          platform_part_no: info.platform_part_no || prev.platform_part_no,
          model: info.model || prev.model,
          product_name: info.product_name || prev.product_name,
          package: info.package || prev.package,
          brand: info.brand || prev.brand,
          product_type: info.product_type || prev.product_type,
          datasheet: info.datasheet || prev.datasheet,
          parameters: info.parameters || prev.parameters,
        }));
        setStatus(`已自动填充立创参数（${info.platform_part_no || q}${info.cached ? ' · 本地缓存' : ''}）`);
        toast(`已自动获取立创物料参数：${info.model || info.platform_part_no}`, 'success');
      } catch (err) {
        setStatus('获取立创参数失败，请手动补充');
        if (!silentIfNotFound) toast((err as Error).message, 'warning');
      } finally {
        setFetching(false);
      }
    },
    [toast],
  );

  const resolveCode = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) {
        toast('请先扫描或输入条码 / 料号', 'warning');
        return;
      }

      const dec = decodeScanText(trimmed, overview?.qr_aliases || []);
      if (dec.type === 'empty') {
        toast('未识别到有效条码内容', 'warning');
        return;
      }

      const nextMode = dec.scanType ?? mode;
      const defaultQty = dec.qty > 0 ? String(dec.qty) : '1';
      setScanDecoded(dec);
      setScanMode(nextMode);
      setScanQty(defaultQty);
      setScanRemark('');
      setSelectedPart(null);
      setCreateNewOnScan(false);
      setScanResolved(null);
      setLcscStatusScan('');
      setScanResolving(true);
      setScanModalOpen(true);

      const matchedPlatform = dec.platformCode
        ? overview?.platforms.find((p) => p.code.toLowerCase() === dec.platformCode.toLowerCase())?.id
        : undefined;
      const initPlatId = matchedPlatform || platformId || defaultPlatId;

      setScanNewForm({
        ...emptyPartForm(initPlatId),
        platform_part_no: dec.partNo || '',
        model: dec.model || pickField(dec.fields, ['pm', 'model', 'mpn']) || dec.partNo || '',
        product_name: pickField(dec.fields, ['name', 'product_name', 'pn_name', 'desc']),
        package: pickField(dec.fields, ['package', 'encap', 'footprint']),
        brand: pickField(dec.fields, ['brand', 'mfr', 'manufacturer']),
        product_type: pickField(dec.fields, ['category', 'type', 'product_type']),
        location: pickField(dec.fields, ['loc', 'location']),
        qty: defaultQty,
      });

      try {
        const res = await apiPost<ScanResolveResponse>('stock.scan_resolve', {
          raw: trimmed,
          barcode: dec.partNo || '',
          part_no: dec.partNo,
          model: dec.model,
          internal_id: dec.internalId,
          platform_code: dec.platformCode,
          platform_id: initPlatId,
          fields: dec.fields ? JSON.stringify(dec.fields) : '',
        });
        setScanResolved(res);
        if (res.found && res.part_id) {
          setSelectedPart(res as ResolvedPartSummary);
        } else if (!res.ambiguous) {
          setCreateNewOnScan(true);
          const kw = String(res.keyword || '').trim();
          const candidateCode = dec.partNo || (dec.internalId > 0 ? '' : kw);
          setScanNewForm((prev) => ({
            ...prev,
            platform_part_no: prev.platform_part_no || candidateCode,
            model: prev.model || kw,
          }));
          // 未建档且包含立创 C 编号时，自动抓取立创商城参数并填充
          if (/^C\d{4,}$/i.test(candidateCode)) {
            void fetchLcscDetails(candidateCode, setScanNewForm, setLcscFetchingScan, setLcscStatusScan, true);
          }
        }
      } catch (e) {
        toast((e as Error).message, 'warning');
        setCreateNewOnScan(true);
      } finally {
        setScanResolving(false);
      }
    },
    [defaultPlatId, fetchLcscDetails, mode, overview?.platforms, overview?.qr_aliases, platformId, toast],
  );

  const handleCameraDetected = useCallback(
    (decodedText: string) => {
      setRawCode(decodedText);
      void resolveCode(decodedText);
    },
    [resolveCode],
  );

  const closeScanModal = () => {
    setScanModalOpen(false);
    setScanResolved(null);
    setSelectedPart(null);
    setCreateNewOnScan(false);
    setLcscStatusScan('');
    setTimeout(() => rawInputRef.current?.focus(), 60);
  };

  const handleScanModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanDecoded) return;
    const qtyNum = Math.max(1, parseInt(scanQty, 10) || 0);
    if (qtyNum <= 0) {
      toast('请输入有效的物料数量（≥ 1）', 'warning');
      return;
    }

    setScanSubmitting(true);
    try {
      if (selectedPart) {
        const action = scanMode === 'in' ? 'stock.scan_in' : 'stock.scan_out';
        await apiPost(action, {
          ajax: '1',
          raw: scanDecoded.raw,
          barcode: selectedPart.part_no || scanDecoded.partNo,
          part_no: selectedPart.part_no || scanDecoded.partNo,
          model: selectedPart.model || scanDecoded.model,
          internal_id: selectedPart.internal_id || scanDecoded.internalId,
          platform_code: scanDecoded.platformCode,
          platform_id: selectedPart.platform_id || platformId,
          qty: qtyNum,
          order_no: scanDecoded.orderNo,
          remark: scanRemark.trim(),
          fields: scanDecoded.fields ? JSON.stringify(scanDecoded.fields) : '',
        });
        toast(
          scanMode === 'in'
            ? `入库成功：${selectedPart.model || selectedPart.part_no} +${qtyNum}`
            : `出库成功：${selectedPart.model || selectedPart.part_no} -${qtyNum}`,
          'success',
        );
      } else {
        if (!scanNewForm.model.trim() && !scanNewForm.platform_part_no.trim()) {
          toast('请至少填写物料型号或平台料号', 'warning');
          setScanSubmitting(false);
          return;
        }
        const created = await apiPost<{ part_id: number; internal_id?: number; platform_part_no?: string }>(
          'parts.create',
          {
            platform_id: scanNewForm.platform_id || defaultPlatId,
            platform_part_no: scanNewForm.platform_part_no.trim(),
            customer_part_no: scanNewForm.customer_part_no.trim(),
            model: scanNewForm.model.trim(),
            product_name: scanNewForm.product_name.trim(),
            product_type: scanNewForm.product_type.trim(),
            package: scanNewForm.package.trim(),
            brand: scanNewForm.brand.trim(),
            location: scanNewForm.location.trim(),
            purchase_url: scanNewForm.purchase_url.trim(),
            low_stock_threshold: scanNewForm.low_stock_threshold.trim(),
            datasheet: scanNewForm.datasheet.trim(),
            parameters: scanNewForm.parameters.trim(),
            stock: 0,
            remark: scanRemark.trim() || scanNewForm.remark.trim(),
          },
        );

        await apiPost('stock.scan_in', {
          ajax: '1',
          internal_id: created.internal_id || 0,
          barcode: created.platform_part_no || scanNewForm.platform_part_no.trim(),
          part_no: created.platform_part_no || scanNewForm.platform_part_no.trim(),
          platform_id: scanNewForm.platform_id || defaultPlatId,
          qty: qtyNum,
          order_no: scanDecoded.orderNo,
        });

        toast(`新物料建档并扫码入库成功：${scanNewForm.model.trim() || scanNewForm.platform_part_no.trim()} (+${qtyNum})`, 'success');
      }

      setRawCode('');
      closeScanModal();
      loadOverview();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setScanSubmitting(false);
    }
  };

  const openManualModal = (tab: 'new' | 'existing' = 'new') => {
    setManualTab(tab);
    setManualForm(emptyPartForm(platformId || defaultPlatId));
    setLcscStatusManual('');
    setSearchKeyword('');
    setSearchResults([]);
    setPickedExisting(null);
    setExistingQty('1');
    setExistingRemark('');
    setManualModalOpen(true);
  };

  const searchExistingParts = async () => {
    if (!searchKeyword.trim()) return;
    setSearchingParts(true);
    try {
      const res = await apiGet<{ rows?: Array<Record<string, unknown>>; list?: Array<Record<string, unknown>> }>(
        'parts.list',
        { keyword: searchKeyword.trim(), page: 1, per_page: 20 },
      );
      setSearchResults(res.rows || res.list || []);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setSearchingParts(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualSubmitting(true);
    try {
      if (manualTab === 'new') {
        const qtyNum = Math.max(1, parseInt(manualForm.qty, 10) || 0);
        if (qtyNum <= 0) {
          toast('入库数量必须 ≥ 1', 'warning');
          setManualSubmitting(false);
          return;
        }
        if (!manualForm.model.trim() && !manualForm.platform_part_no.trim()) {
          toast('请填写物料型号或平台料号', 'warning');
          setManualSubmitting(false);
          return;
        }
        await apiPost('parts.create', {
          platform_id: manualForm.platform_id || defaultPlatId,
          platform_part_no: manualForm.platform_part_no.trim(),
          customer_part_no: manualForm.customer_part_no.trim(),
          model: manualForm.model.trim(),
          product_name: manualForm.product_name.trim(),
          product_type: manualForm.product_type.trim(),
          package: manualForm.package.trim(),
          brand: manualForm.brand.trim(),
          location: manualForm.location.trim(),
          purchase_url: manualForm.purchase_url.trim(),
          low_stock_threshold: manualForm.low_stock_threshold.trim(),
          datasheet: manualForm.datasheet.trim(),
          parameters: manualForm.parameters.trim(),
          stock: qtyNum,
          remark: manualForm.remark.trim(),
        });
        toast(`手动录入并入库成功：${manualForm.model.trim() || manualForm.platform_part_no.trim()} (+${qtyNum})`, 'success');
      } else {
        if (!pickedExisting?.id) {
          toast('请先选择需要入库的已有物料', 'warning');
          setManualSubmitting(false);
          return;
        }
        const qtyNum = Math.max(1, parseInt(existingQty, 10) || 0);
        await apiPost('stock.change', {
          id: Number(pickedExisting.id),
          part_id: Number(pickedExisting.id),
          change_type: 'manual_in',
          qty: qtyNum,
          remark: existingRemark.trim() || '手动入库',
        });
        toast(`手动补货入库成功：${String(pickedExisting.model || pickedExisting.platform_part_no || '')} (+${qtyNum})`, 'success');
      }

      setManualModalOpen(false);
      loadOverview();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setManualSubmitting(false);
    }
  };

  const handleUndo = async (scanLogId: number) => {
    try {
      await apiPost('stock.scan_undo', { ajax: '1', scan_log_id: scanLogId });
      toast('已撤销该笔扫码操作', 'success');
      loadOverview();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const renderNewPartFields = (
    form: ManualPartForm,
    setForm: React.Dispatch<React.SetStateAction<ManualPartForm>>,
    includeQty: boolean,
    lcscFetching: boolean,
    setLcscFetching: React.Dispatch<React.SetStateAction<boolean>>,
    lcscStatus: string,
    setLcscStatus: React.Dispatch<React.SetStateAction<string>>,
  ) => {
    const platType = getPlatformType(form.platform_id || defaultPlatId);
    return (
      <div className="form-grid">
        <div className="form-field">
          <label className="form-label">归属平台</label>
          <select
            className="select"
            value={form.platform_id || defaultPlatId}
            onChange={(e) => setForm((f) => ({ ...f, platform_id: Number(e.target.value) }))}
          >
            {overview?.platforms.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="form-field">
          <label className="form-label">立创 C 编号 / 平台料号（输入 C 编号可自动填充参数）</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              className="input mono"
              value={form.platform_part_no}
              onChange={(e) => setForm((f) => ({ ...f, platform_part_no: e.target.value }))}
              onBlur={() => {
                if (/^C\d{4,}$/i.test(form.platform_part_no.trim()) && !form.model.trim()) {
                  void fetchLcscDetails(form.platform_part_no, setForm, setLcscFetching, setLcscStatus, true);
                }
              }}
              placeholder="如 C2927280；留空自动生成内部编号"
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ whiteSpace: 'nowrap' }}
              disabled={lcscFetching}
              onClick={() =>
                void fetchLcscDetails(
                  form.platform_part_no || form.model,
                  setForm,
                  setLcscFetching,
                  setLcscStatus,
                  false,
                )
              }
              title="根据 C 编号或型号自动抓取立创商城参数"
            >
              <CloudDownload size={14} /> {lcscFetching ? '获取中...' : '获取立创参数'}
            </button>
          </div>
          {lcscStatus && (
            <span style={{ fontSize: 11, color: 'var(--accent)', marginTop: 2 }}>{lcscStatus}</span>
          )}
        </div>

        {platType === 'loose' && (
          <div className="form-field full">
            <label className="form-label">采购链接（可选）</label>
            <input
              className="input"
              value={form.purchase_url}
              onChange={(e) => setForm((f) => ({ ...f, purchase_url: e.target.value }))}
              placeholder="https://..."
            />
          </div>
        )}

        <div className="form-field">
          <label className="form-label">器件型号 *</label>
          <input
            className="input"
            value={form.model}
            onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
            placeholder="如 1N5819WS S4 / STM32F103C8T6"
            required
          />
        </div>

        <div className="form-field">
          <label className="form-label">物料名称 / 描述</label>
          <input
            className="input"
            value={form.product_name}
            onChange={(e) => setForm((f) => ({ ...f, product_name: e.target.value }))}
            placeholder="如 DIODE SCHOTTKY 40V SOD-323"
          />
        </div>

        <div className="form-field">
          <label className="form-label">封装规格</label>
          <input
            className="input"
            value={form.package}
            onChange={(e) => setForm((f) => ({ ...f, package: e.target.value }))}
            placeholder="如 0603 / SOD-323 / LQFP-48"
          />
        </div>

        <div className="form-field">
          <label className="form-label">品牌 / 厂商</label>
          <input
            className="input"
            value={form.brand}
            onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value }))}
            placeholder="如 JSMSEMI / ST / 国巨"
          />
        </div>

        <div className="form-field">
          <label className="form-label">物料分类</label>
          <input
            className="input"
            value={form.product_type}
            onChange={(e) => setForm((f) => ({ ...f, product_type: e.target.value }))}
            placeholder="如 二极管 / 电阻 / MCU"
          />
        </div>

        <div className="form-field">
          <label className="form-label">存放库位</label>
          <input
            className="input"
            value={form.location}
            onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
            placeholder="如 A-03-2"
          />
        </div>

        <div className="form-field">
          <label className="form-label">自定义编号</label>
          <input
            className="input"
            value={form.customer_part_no}
            onChange={(e) => setForm((f) => ({ ...f, customer_part_no: e.target.value }))}
            placeholder="可选内部料号"
          />
        </div>

        <div className="form-field">
          <label className="form-label">低库存阈值</label>
          <input
            className="input"
            type="number"
            min="0"
            value={form.low_stock_threshold}
            onChange={(e) => setForm((f) => ({ ...f, low_stock_threshold: e.target.value }))}
            placeholder="留空不预警"
          />
        </div>

        {includeQty && (
          <>
            <div className="form-field">
              <label className="form-label">入库数量 *</label>
              <input
                className="input mono"
                type="number"
                min="1"
                required
                value={form.qty}
                onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))}
              />
            </div>

            <div className="form-field">
              <label className="form-label">备注</label>
              <input
                className="input"
                value={form.remark}
                onChange={(e) => setForm((f) => ({ ...f, remark: e.target.value }))}
                placeholder="如 半盘余料 / 项目拆袋"
              />
            </div>
          </>
        )}

        <div className="form-field full">
          <label className="form-label">关键参数（自动抓取或选填）</label>
          <input
            className="input"
            value={form.parameters}
            onChange={(e) => setForm((f) => ({ ...f, parameters: e.target.value }))}
            placeholder="如 直流反向耐压（Vr）: 40V; 整流电流: 350mA"
          />
        </div>

        <div className="form-field full">
          <label className="form-label">数据手册 PDF 链接（选填）</label>
          <input
            className="input"
            value={form.datasheet}
            onChange={(e) => setForm((f) => ({ ...f, datasheet: e.target.value }))}
            placeholder="https://datasheet.lcsc.com/..."
          />
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="page-head">
        <div>
          <div className="page-title">扫码 &amp; 手动出入库</div>
          <div className="page-sub">支持指定镜头防止命中长焦、扫码后自动识别并拉取立创 C 编号参数与可改数量弹窗，以及手动填写入库</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-primary" onClick={() => openManualModal('new')}>
            <PackagePlus size={15} /> 手动填写物料入库
          </button>
        </div>
      </div>

      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        <div className="stat-card">
          <span className="stat-label">今日扫码入库</span>
          <span className="stat-value" style={{ color: 'var(--green)' }}>
            {overview?.today.in ?? 0} 笔 ({overview?.today.inQty ?? 0})
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-label">今日扫码出库</span>
          <span className="stat-value" style={{ color: 'var(--red)' }}>
            {overview?.today.out ?? 0} 笔 ({overview?.today.outQty ?? 0})
          </span>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        {/* Scanner Panel */}
        <div className="card card-pad">
          <div className="page-head" style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 15, display: 'flex', alignItems: 'center', gap: 6 }}>
              <ScanLine size={16} /> 摄像头 / 扫码枪识别
            </div>
          </div>

          <QrCameraScanner
            onDetected={handleCameraDetected}
            onError={(msg) => toast(msg, 'error')}
            pauseWhenModalOpen={scanModalOpen}
          />

          <div className="tabs" style={{ marginBottom: 12 }}>
            <button type="button" className={`tab-btn ${mode === 'in' ? 'active' : ''}`} onClick={() => setMode('in')}>
              默认入库
            </button>
            <button type="button" className={`tab-btn ${mode === 'out' ? 'active' : ''}`} onClick={() => setMode('out')}>
              默认出库
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void resolveCode(rawCode);
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div className="form-field">
              <label className="form-label">扫码枪输入 / 二维码文本 / 料号</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  ref={rawInputRef}
                  className="input mono"
                  autoFocus
                  placeholder="扫描二维码或输入料号后按回车弹出确认框..."
                  value={rawCode}
                  onChange={(e) => setRawCode(e.target.value)}
                />
                <button type="submit" className="btn btn-primary">
                  识别确认
                </button>
              </div>
              <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
                未建档的立创 C 编号物料会自动查询并填充型号、封装、品牌、分类、参数与数据手册。
              </span>
            </div>

            <div className="form-field">
              <label className="form-label">默认归属平台（扫码不含平台码时使用）</label>
              <select className="select" value={platformId} onChange={(e) => setPlatformId(Number(e.target.value))}>
                {overview?.platforms.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </form>
        </div>

        {/* Recent Scans */}
        <div className="card card-pad">
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 12 }}>最近扫码记录（支持撤销）</div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>时间</th>
                  <th>物料</th>
                  <th>变动</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {!overview?.recent_scans?.length ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text2)' }}>
                      暂无今日扫码记录
                    </td>
                  </tr>
                ) : (
                  overview.recent_scans.map((s, idx) => {
                    const chg = Number(s.qty_change || 0);
                    return (
                      <tr key={idx}>
                        <td style={{ fontSize: 12 }}>{String(s.create_time || '').slice(11, 19)}</td>
                        <td style={{ fontWeight: 600 }}>{String(s.model || s.platform_part_no || '-')}</td>
                        <td className="mono" style={{ color: chg >= 0 ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>
                          {chg >= 0 ? `+${chg}` : chg}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                            {chg < 0 && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                title="打印出库小票"
                                onClick={() =>
                                  setScanReceiptOrder({
                                    orderNo: `SCAN-${String(s.id || idx).padStart(6, '0')}`,
                                    sourceLabel: '扫码出库',
                                    createdTime: String(s.created_at || s.create_time || ''),
                                    remark: String(s.remark || ''),
                                    items: [
                                      {
                                        logId: Number(s.id || 0),
                                        partId: Number(s.part_id || 0),
                                        model: String(s.model || s.platform_part_no || '-'),
                                        productName: String(s.product_name || s.model || ''),
                                        partNo: String(s.platform_part_no || ''),
                                        packageName: String(s.package || ''),
                                        brand: String(s.brand || ''),
                                        location: String(s.location || ''),
                                        qty: Math.abs(chg),
                                        stockAfter:
                                          typeof s.qty_after === 'number'
                                            ? Number(s.qty_after)
                                            : typeof s.current_stock === 'number'
                                              ? Number(s.current_stock)
                                              : undefined,
                                        remark: String(s.remark || ''),
                                      },
                                    ],
                                  })
                                }
                              >
                                <ReceiptText size={12} /> 小票
                              </button>
                            )}
                            {Number(s.undone || 0) === 0 ? (
                              <button className="btn btn-ghost btn-sm" onClick={() => handleUndo(Number(s.id))}>
                                <RotateCcw size={12} /> 撤销
                              </button>
                            ) : (
                              <span className="badge badge-gray">已撤销</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 扫码后网页内弹窗：输入/修改物料个数（或自动拉取立创参数并建档入库） */}
      {scanModalOpen && (
        <div className="modal-backdrop" onClick={closeScanModal}>
          <div className={`modal-box ${createNewOnScan && !selectedPart ? 'lg' : ''}`} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={18} color="var(--accent)" />
                <span>
                  {selectedPart
                    ? scanMode === 'in'
                      ? '扫码入库确认'
                      : '扫码出库确认'
                    : scanResolved?.ambiguous && !createNewOnScan
                      ? '匹配到多个候选物料'
                      : '新物料扫码入库确认'}
                </span>
              </div>
              <button type="button" className="btn-icon" onClick={closeScanModal}>
                <X size={16} />
              </button>
            </div>

            {scanResolving ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-2)' }}>
                正在识别条码并检索库存物料...
              </div>
            ) : (
              <form onSubmit={handleScanModalSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {scanDecoded && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'var(--bg-2)',
                      border: '1px solid var(--border)',
                      fontSize: 12,
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '6px 14px',
                    }}
                  >
                    <span>
                      解码识别个数：<strong className="mono">{scanDecoded.qty > 0 ? scanDecoded.qty : 1}</strong>
                    </span>
                    {scanDecoded.partNo && (
                      <span>
                        料号：<strong className="mono">{scanDecoded.partNo}</strong>
                      </span>
                    )}
                    {scanDecoded.model && (
                      <span>
                        型号：<strong>{scanDecoded.model}</strong>
                      </span>
                    )}
                    {scanDecoded.orderNo && (
                      <span>
                        订单号：<strong className="mono">{scanDecoded.orderNo}</strong>
                      </span>
                    )}
                  </div>
                )}

                {!selectedPart && !createNewOnScan && scanResolved?.ambiguous && scanResolved.candidates?.length ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
                      请选择要操作的物料，或作为新物料建档入库：
                    </div>
                    <div style={{ maxHeight: 240, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {scanResolved.candidates.map((cand) => (
                        <button
                          key={cand.part_id}
                          type="button"
                          className="btn btn-ghost"
                          style={{ justifyContent: 'space-between', textAlign: 'left', padding: '10px 12px', height: 'auto' }}
                          onClick={() => setSelectedPart(cand)}
                        >
                          <div>
                            <div style={{ fontWeight: 700 }}>{cand.model || cand.part_no}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
                              {cand.part_no} {cand.package ? `· ${cand.package}` : ''} {cand.brand ? `· ${cand.brand}` : ''}
                            </div>
                          </div>
                          <span className="badge badge-blue">库存 {cand.stock}</span>
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCreateNewOnScan(true)}>
                        均不匹配，按新物料参数入库
                      </button>
                    </div>
                  </div>
                ) : null}

                {selectedPart && (
                  <>
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 8,
                        background: 'var(--accent-dim)',
                        border: '1px solid var(--accent)',
                        fontSize: 13,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{selectedPart.model || selectedPart.part_no}</strong>
                        <span className="badge badge-green">当前库存 {selectedPart.stock}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-2)' }}>
                        料号：<span className="mono">{selectedPart.part_no || '-'}</span>
                        {selectedPart.package ? ` · 封装：${selectedPart.package}` : ''}
                        {selectedPart.brand ? ` · 品牌：${selectedPart.brand}` : ''}
                        {selectedPart.platform_name ? ` · 平台：${selectedPart.platform_name}` : ''}
                      </div>
                      {selectedPart.product_name && (
                        <div style={{ fontSize: 12, color: 'var(--text-2)' }}>名称：{selectedPart.product_name}</div>
                      )}
                    </div>

                    <div className="tabs">
                      <button type="button" className={`tab-btn ${scanMode === 'in' ? 'active' : ''}`} onClick={() => setScanMode('in')}>
                        入库 (+)
                      </button>
                      <button type="button" className={`tab-btn ${scanMode === 'out' ? 'active' : ''}`} onClick={() => setScanMode('out')}>
                        出库 (-)
                      </button>
                    </div>

                    <div className="form-grid">
                      <div className="form-field full">
                        <label className="form-label">
                          {scanMode === 'in' ? '实际入库个数 *' : '出库个数 *'}
                        </label>
                        <input
                          ref={scanQtyInputRef}
                          className="input mono"
                          style={{ fontSize: 18, fontWeight: 700, padding: '10px 12px' }}
                          type="number"
                          min="1"
                          required
                          value={scanQty}
                          onChange={(e) => setScanQty(e.target.value)}
                        />
                        <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
                          默认为扫码获取到的数量（{scanDecoded && scanDecoded.qty > 0 ? scanDecoded.qty : 1}），使用到一半的物料可直接修改为实际数量。
                        </span>
                      </div>

                      <div className="form-field full">
                        <label className="form-label">备注</label>
                        <input
                          className="input"
                          value={scanRemark}
                          onChange={(e) => setScanRemark(e.target.value)}
                          placeholder="如 半盘余料入库"
                        />
                      </div>
                    </div>
                  </>
                )}

                {!selectedPart && createNewOnScan && (
                  <>
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: 'var(--yellow-dim, rgba(234, 179, 8, 0.12))',
                        border: '1px solid var(--yellow, #eab308)',
                        fontSize: 12,
                      }}
                    >
                      库内暂未收录该物料，请确认/修改实际入库个数（默认来自扫码数量）并核对自动填充的立创物料参数后导入。
                    </div>

                    <div className="form-field">
                      <label className="form-label">实际入库个数 *</label>
                      <input
                        ref={scanQtyInputRef}
                        className="input mono"
                        style={{ fontSize: 18, fontWeight: 700, padding: '10px 12px' }}
                        type="number"
                        min="1"
                        required
                        value={scanQty}
                        onChange={(e) => setScanQty(e.target.value)}
                      />
                      <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
                        默认为扫码获取到的数量（{scanDecoded && scanDecoded.qty > 0 ? scanDecoded.qty : 1}），可修改为实际剩余个数。
                      </span>
                    </div>

                    {renderNewPartFields(
                      scanNewForm,
                      setScanNewForm,
                      false,
                      lcscFetchingScan,
                      setLcscFetchingScan,
                      lcscStatusScan,
                      setLcscStatusScan,
                    )}
                  </>
                )}

                <div className="modal-foot">
                  <button type="button" className="btn btn-ghost" onClick={closeScanModal}>
                    取消
                  </button>
                  {(selectedPart || createNewOnScan) && (
                    <button
                      type="submit"
                      className={`btn ${selectedPart && scanMode === 'out' ? 'btn-primary' : 'btn-success'}`}
                      disabled={scanSubmitting}
                    >
                      {scanSubmitting
                        ? '提交中...'
                        : selectedPart
                          ? scanMode === 'in'
                            ? `确认入库 (+${Math.max(1, parseInt(scanQty, 10) || 1)})`
                            : `确认出库 (-${Math.max(1, parseInt(scanQty, 10) || 1)})`
                          : `确认导入并入库 (+${Math.max(1, parseInt(scanQty, 10) || 1)})`}
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* 手动填写物料参数入库弹窗 */}
      {manualModalOpen && (
        <div className="modal-backdrop" onClick={() => setManualModalOpen(false)}>
          <div className="modal-box lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <PackagePlus size={18} color="var(--accent)" />
                <span>手动填写物料入库</span>
              </div>
              <button type="button" className="btn-icon" onClick={() => setManualModalOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="tabs" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`tab-btn ${manualTab === 'new' ? 'active' : ''}`}
                onClick={() => setManualTab('new')}
              >
                填写新物料参数并入库
              </button>
              <button
                type="button"
                className={`tab-btn ${manualTab === 'existing' ? 'active' : ''}`}
                onClick={() => setManualTab('existing')}
              >
                选择已有物料手动入库
              </button>
            </div>

            <form onSubmit={handleManualSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {manualTab === 'new' ? (
                renderNewPartFields(
                  manualForm,
                  setManualForm,
                  true,
                  lcscFetchingManual,
                  setLcscFetchingManual,
                  lcscStatusManual,
                  setLcscStatusManual,
                )
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="form-field">
                    <label className="form-label">检索已有物料（型号 / 料号 / 名称）</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        className="input"
                        value={searchKeyword}
                        onChange={(e) => setSearchKeyword(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void searchExistingParts();
                          }
                        }}
                        placeholder="输入型号或料号后搜索..."
                      />
                      <button type="button" className="btn btn-ghost" onClick={() => void searchExistingParts()} disabled={searchingParts}>
                        <Search size={14} /> {searchingParts ? '搜索中...' : '搜索'}
                      </button>
                    </div>
                  </div>

                  {searchResults.length > 0 && (
                    <div style={{ maxHeight: 180, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {searchResults.map((row) => {
                        const isSel = Number(pickedExisting?.id) === Number(row.id);
                        return (
                          <button
                            key={String(row.id)}
                            type="button"
                            className="btn btn-ghost"
                            style={{
                              justifyContent: 'space-between',
                              textAlign: 'left',
                              padding: '8px 12px',
                              height: 'auto',
                              borderColor: isSel ? 'var(--accent)' : undefined,
                              background: isSel ? 'var(--accent-dim)' : undefined,
                            }}
                            onClick={() => setPickedExisting(row)}
                          >
                            <div>
                              <div style={{ fontWeight: 700 }}>{String(row.model || row.platform_part_no || '-')}</div>
                              <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
                                {String(row.platform_part_no || '-')}
                                {row.package ? ` · ${String(row.package)}` : ''}
                                {row.location ? ` · 库位 ${String(row.location)}` : ''}
                              </div>
                            </div>
                            <span className="badge badge-blue">库存 {String(row.stock ?? 0)}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {pickedExisting && (
                    <div className="form-grid">
                      <div className="form-field">
                        <label className="form-label">入库数量 *</label>
                        <input
                          className="input mono"
                          type="number"
                          min="1"
                          required
                          value={existingQty}
                          onChange={(e) => setExistingQty(e.target.value)}
                        />
                      </div>

                      <div className="form-field">
                        <label className="form-label">备注</label>
                        <input
                          className="input"
                          value={existingRemark}
                          onChange={(e) => setExistingRemark(e.target.value)}
                          placeholder="如 手动盘点入库 / 余料归库"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="modal-foot">
                <button type="button" className="btn btn-ghost" onClick={() => setManualModalOpen(false)}>
                  取消
                </button>
                <button type="submit" className="btn btn-success" disabled={manualSubmitting}>
                  {manualSubmitting ? '提交中...' : '确认手动入库'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ReceiptPrintModal
        open={Boolean(scanReceiptOrder)}
        mode="print"
        title="扫码出库 · 补打小票"
        order={scanReceiptOrder}
        onClose={() => setScanReceiptOrder(null)}
      />
    </div>
  );
};
