import React from 'react';
import { Copy, RotateCcw, Save } from 'lucide-react';
import {
  createBuiltinReceiptTemplates,
  type ReceiptItemFieldsConfig,
  type ReceiptOrderData,
  type ReceiptPrinterSettings,
  type ReceiptTemplate,
} from '../sdk/receiptTemplates';
import { ReceiptPreviewCanvas } from './ReceiptPreviewCanvas';

interface ReceiptTemplateEditorProps {
  templates: ReceiptTemplate[];
  printer: ReceiptPrinterSettings;
  sampleOrder: ReceiptOrderData;
  onChangeTemplates: (next: ReceiptTemplate[]) => void;
  onChangePrinter: (next: ReceiptPrinterSettings) => void;
  onSaveConfig: () => Promise<void>;
  saving?: boolean;
}

const ITEM_FIELD_LABELS: Array<{ key: keyof ReceiptItemFieldsConfig; label: string }> = [
  { key: 'model', label: '规格型号' },
  { key: 'productName', label: '物料名称' },
  { key: 'partNo', label: '商品编号' },
  { key: 'packageName', label: '封装规格' },
  { key: 'brand', label: '品牌厂商' },
  { key: 'location', label: '存放库位' },
  { key: 'qty', label: '出库数量' },
  { key: 'stockAfter', label: '出库后结余' },
  { key: 'remark', label: '单品备注' },
];

export const ReceiptTemplateEditor: React.FC<ReceiptTemplateEditorProps> = ({
  templates,
  printer,
  sampleOrder,
  onChangeTemplates,
  onChangePrinter,
  onSaveConfig,
  saving = false,
}) => {
  const activeTemplate = templates.find((t) => t.id === printer.activeTemplateId) || templates[0];
  if (!activeTemplate) return null;

  const updateActiveTemplate = (patch: Partial<ReceiptTemplate>) => {
    onChangeTemplates(templates.map((t) => (t.id === activeTemplate.id ? { ...t, ...patch } : t)));
  };

  const toggleItemField = (key: keyof ReceiptItemFieldsConfig) => {
    updateActiveTemplate({
      itemFields: {
        ...activeTemplate.itemFields,
        [key]: !activeTemplate.itemFields[key],
      },
    });
  };

  const handleDuplicateTemplate = () => {
    const id = `rcpt_custom_${Date.now().toString(36)}`;
    const copy: ReceiptTemplate = {
      ...(JSON.parse(JSON.stringify(activeTemplate)) as ReceiptTemplate),
      id,
      name: `${activeTemplate.name} 副本`,
    };
    onChangeTemplates([...templates, copy]);
    onChangePrinter({ ...printer, activeTemplateId: id });
  };

  const handleResetBuiltin = () => {
    const builtins = createBuiltinReceiptTemplates();
    const matched = builtins.find((b) => b.id === activeTemplate.id);
    if (matched) {
      onChangeTemplates(templates.map((t) => (t.id === activeTemplate.id ? matched : t)));
    } else {
      onChangeTemplates(builtins);
      onChangePrinter({ ...printer, activeTemplateId: builtins[0].id });
    }
  };

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(280px, 380px) minmax(0, 1fr)',
        gap: 16,
        alignItems: 'start',
      }}
    >
      {/* Left: Live Receipt Preview + Paper Dimensions */}
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 13 }}>小票实时预览（宽度固定、长度自适应）</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleDuplicateTemplate}>
              <Copy size={12} /> 复制
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleResetBuiltin}>
              <RotateCcw size={12} /> 重置
            </button>
          </div>
        </div>

        <ReceiptPreviewCanvas order={sampleOrder} template={activeTemplate} dpi={printer.dpi} maxDisplayWidth={310} />

        <div className="form-grid" style={{ gap: 8 }}>
          <div className="form-field full">
            <label className="form-label">当前编辑模板</label>
            <select
              className="select select-sm"
              value={activeTemplate.id}
              onChange={(e) => onChangePrinter({ ...printer, activeTemplateId: e.target.value })}
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}（{t.widthMm}mm × 自动）
                </option>
              ))}
            </select>
          </div>
          <div className="form-field full">
            <label className="form-label">模板名称</label>
            <input
              className="input input-sm"
              value={activeTemplate.name}
              onChange={(e) => updateActiveTemplate({ name: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">小票纸宽 (mm，默认 50)</label>
            <input
              className="input input-sm mono"
              type="number"
              min={30}
              max={120}
              step={1}
              value={activeTemplate.widthMm}
              onChange={(e) => updateActiveTemplate({ widthMm: Math.max(30, Math.min(120, Number(e.target.value) || 50)) })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">左右边距 (mm)</label>
            <input
              className="input input-sm mono"
              type="number"
              min={0}
              max={15}
              step={0.5}
              value={activeTemplate.marginXMm}
              onChange={(e) => updateActiveTemplate({ marginXMm: Math.max(0, Math.min(15, Number(e.target.value) || 0)) })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">顶部留白 (mm)</label>
            <input
              className="input input-sm mono"
              type="number"
              min={0}
              max={20}
              step={0.5}
              value={activeTemplate.paddingTopMm}
              onChange={(e) => updateActiveTemplate({ paddingTopMm: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">行距倍数</label>
            <input
              className="input input-sm mono"
              type="number"
              min={1.05}
              max={2.0}
              step={0.05}
              value={activeTemplate.lineSpacing}
              onChange={(e) => updateActiveTemplate({ lineSpacing: Math.max(1.05, Math.min(2.0, Number(e.target.value) || 1.25)) })}
            />
          </div>
        </div>
      </div>

      {/* Right: Header/Footer Copy, Typography, Section & Item Field Toggles */}
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 700, fontSize: 13 }}>小票内容区块、字号与明细字段配置</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void onSaveConfig()} disabled={saving}>
            <Save size={13} /> {saving ? '保存中...' : '保存小票模板与参数'}
          </button>
        </div>

        <div className="form-grid" style={{ gap: 10 }}>
          <div className="form-field">
            <label className="form-label">小票主标题</label>
            <input
              className="input input-sm"
              value={activeTemplate.title}
              onChange={(e) => updateActiveTemplate({ title: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">副标题（留空不显示）</label>
            <input
              className="input input-sm"
              value={activeTemplate.subtitle}
              onChange={(e) => updateActiveTemplate({ subtitle: e.target.value })}
            />
          </div>
          <div className="form-field full">
            <label className="form-label">页脚签收提示语（留空不显示）</label>
            <input
              className="input input-sm"
              value={activeTemplate.footerText}
              onChange={(e) => updateActiveTemplate({ footerText: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">主标题字号 (mm)</label>
            <input
              className="input input-sm mono"
              type="number"
              min={2.2}
              max={8}
              step={0.2}
              value={activeTemplate.titleFontMm}
              onChange={(e) => updateActiveTemplate({ titleFontMm: Math.max(2.2, Number(e.target.value) || 3.4) })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">明细主字号 (mm)</label>
            <input
              className="input input-sm mono"
              type="number"
              min={1.6}
              max={5}
              step={0.1}
              value={activeTemplate.bodyFontMm}
              onChange={(e) => updateActiveTemplate({ bodyFontMm: Math.max(1.6, Number(e.target.value) || 2.2) })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">辅助信息字号 (mm)</label>
            <input
              className="input input-sm mono"
              type="number"
              min={1.4}
              max={4}
              step={0.1}
              value={activeTemplate.metaFontMm}
              onChange={(e) => updateActiveTemplate({ metaFontMm: Math.max(1.4, Number(e.target.value) || 1.9) })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">底部二维码尺寸 (mm)</label>
            <input
              className="input input-sm mono"
              type="number"
              min={10}
              max={40}
              step={1}
              disabled={!activeTemplate.showQr}
              value={activeTemplate.qrSizeMm}
              onChange={(e) => updateActiveTemplate({ qrSizeMm: Math.max(10, Math.min(40, Number(e.target.value) || 18)) })}
            />
          </div>
        </div>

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
          <div style={{ fontWeight: 700, fontSize: 12 }}>小票单据区块开关</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={activeTemplate.showOrderMeta}
                onChange={(e) => updateActiveTemplate({ showOrderMeta: e.target.checked })}
              />
              显示单号 / 类型 / 时间
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={activeTemplate.showOperator}
                onChange={(e) => updateActiveTemplate({ showOperator: e.target.checked })}
              />
              显示操作人
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={activeTemplate.showRemark}
                onChange={(e) => updateActiveTemplate({ showRemark: e.target.checked })}
              />
              显示备注信息
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={activeTemplate.showSummary}
                onChange={(e) => updateActiveTemplate({ showSummary: e.target.checked })}
              />
              显示合计品种与出库总量
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={activeTemplate.showQr}
                onChange={(e) => updateActiveTemplate({ showQr: e.target.checked })}
              />
              打印底部核对二维码
            </label>
          </div>
        </div>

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
          <div style={{ fontWeight: 700, fontSize: 12 }}>每条物料明细包含的字段</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12 }}>
            {ITEM_FIELD_LABELS.map((f) => (
              <label key={f.key} style={{ display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={activeTemplate.itemFields[f.key]}
                  onChange={() => toggleItemField(f.key)}
                />
                {f.label}
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
