import React, { useState } from 'react';
import { Copy, RotateCcw, Save } from 'lucide-react';
import {
  createBuiltinTemplates,
  type LabelDataItem,
  type LabelElementLayout,
  type LabelTemplate,
  type PrinterSettings,
} from '../sdk/labelTemplates';
import { LabelPreviewCanvas } from './LabelPreviewCanvas';

interface LabelTemplateEditorProps {
  templates: LabelTemplate[];
  printer: PrinterSettings;
  sampleItem: LabelDataItem;
  onChangeTemplates: (next: LabelTemplate[]) => void;
  onChangePrinter: (next: PrinterSettings) => void;
  onSaveConfig: () => Promise<void>;
  saving?: boolean;
  compact?: boolean;
}

export const LabelTemplateEditor: React.FC<LabelTemplateEditorProps> = ({
  templates,
  printer,
  sampleItem,
  onChangeTemplates,
  onChangePrinter,
  onSaveConfig,
  saving = false,
  compact = false,
}) => {
  const activeTemplate = templates.find((t) => t.id === printer.activeTemplateId) || templates[0];
  const [selectedFieldIdx, setSelectedFieldIdx] = useState(0);

  if (!activeTemplate) return null;

  const updateActiveTemplate = (patch: Partial<LabelTemplate>) => {
    onChangeTemplates(
      templates.map((t) => (t.id === activeTemplate.id ? { ...t, ...patch } : t)),
    );
  };

  const updateElement = (idx: number, patch: Partial<LabelElementLayout>) => {
    const nextEls = activeTemplate.elements.map((el, i) => (i === idx ? { ...el, ...patch } : el));
    updateActiveTemplate({ elements: nextEls });
  };

  const handleDuplicateTemplate = () => {
    const id = `tpl_custom_${Date.now().toString(36)}`;
    const copy: LabelTemplate = {
      ...(JSON.parse(JSON.stringify(activeTemplate)) as LabelTemplate),
      id,
      name: `${activeTemplate.name} 副本`,
    };
    onChangeTemplates([...templates, copy]);
    onChangePrinter({ ...printer, activeTemplateId: id });
  };

  const handleResetBuiltin = () => {
    const builtins = createBuiltinTemplates();
    const matched = builtins.find((b) => b.id === activeTemplate.id);
    if (matched) {
      onChangeTemplates(templates.map((t) => (t.id === activeTemplate.id ? matched : t)));
    } else {
      onChangeTemplates(builtins);
      onChangePrinter({ ...printer, activeTemplateId: builtins[1].id });
    }
  };

  const selectedEl = activeTemplate.elements[selectedFieldIdx] || activeTemplate.elements[0];

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: compact ? '1fr' : 'minmax(280px, 380px) minmax(0, 1fr)',
        gap: 16,
        alignItems: 'start',
      }}
    >
      {/* Left: Live WYSIWYG Preview + Canvas Basics */}
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 13 }}>实时预览画布</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleDuplicateTemplate} title="复制当前模板为自定义模板">
              <Copy size={12} /> 复制模板
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleResetBuiltin} title="恢复内置默认排版">
              <RotateCcw size={12} /> 重置
            </button>
          </div>
        </div>

        <LabelPreviewCanvas
          item={sampleItem}
          template={activeTemplate}
          dpi={printer.dpi}
          qtySource={printer.qtySource}
          offsetX={printer.offsetX}
          maxDisplayWidth={compact ? 300 : 340}
        />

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
                  {t.name} ({t.widthMm}×{t.heightMm}mm)
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">标签名称</label>
            <input
              className="input input-sm"
              value={activeTemplate.name}
              onChange={(e) => updateActiveTemplate({ name: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">数量字段来源</label>
            <select
              className="select select-sm"
              value={printer.qtySource}
              onChange={(e) => onChangePrinter({ ...printer, qtySource: e.target.value as PrinterSettings['qtySource'] })}
            >
              <option value="op">本次出库 / 用量</option>
              <option value="stock">当前剩余库存</option>
              <option value="both">用量 / 库存双显</option>
            </select>
          </div>
          <div className="form-field">
            <label className="form-label">纸宽 (mm)</label>
            <input
              className="input input-sm mono"
              type="number"
              min={15}
              max={150}
              step={1}
              value={activeTemplate.widthMm}
              onChange={(e) => updateActiveTemplate({ widthMm: Math.max(15, Number(e.target.value) || 30) })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">纸高 (mm)</label>
            <input
              className="input input-sm mono"
              type="number"
              min={10}
              max={150}
              step={1}
              value={activeTemplate.heightMm}
              onChange={(e) => updateActiveTemplate({ heightMm: Math.max(10, Number(e.target.value) || 20) })}
            />
          </div>
          <div className="form-field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={activeTemplate.showBorder}
                onChange={(e) => updateActiveTemplate({ showBorder: e.target.checked })}
              />
              外框线
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={activeTemplate.showDivider}
                onChange={(e) => updateActiveTemplate({ showDivider: e.target.checked })}
              />
              标题分隔线
            </label>
          </div>
          {activeTemplate.showDivider && (
            <div className="form-field">
              <label className="form-label">分隔线 Y (mm)</label>
              <input
                className="input input-sm mono"
                type="number"
                step={0.2}
                value={activeTemplate.dividerY}
                onChange={(e) => updateActiveTemplate({ dividerY: Number(e.target.value) || 0 })}
              />
            </div>
          )}
        </div>
      </div>

      {/* Right: Field Visibility & Typography Coordinates */}
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 700, fontSize: 13 }}>字段内容与排版坐标（毫米）</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void onSaveConfig()} disabled={saving}>
            <Save size={13} /> {saving ? '保存中...' : '保存模板与参数'}
          </button>
        </div>

        {/* Field selector chips */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {activeTemplate.elements.map((el, idx) => {
            const active = idx === selectedFieldIdx;
            return (
              <button
                key={el.key}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
                style={{ opacity: el.visible ? 1 : 0.55 }}
                onClick={() => setSelectedFieldIdx(idx)}
              >
                {el.label}
                {!el.visible && ' (隐藏)'}
              </button>
            );
          })}
        </div>

        {selectedEl && (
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 13 }}>字段：{selectedEl.label}</strong>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={selectedEl.visible}
                  onChange={(e) => updateElement(selectedFieldIdx, { visible: e.target.checked })}
                />
                在标签上打印此项
              </label>
            </div>

            <div className="form-grid" style={{ gap: 8 }}>
              {selectedEl.key !== 'qr' && (
                <>
                  <div className="form-field">
                    <label className="form-label">显示前缀（如 编号: ）</label>
                    <input
                      className="input input-sm"
                      value={selectedEl.prefix}
                      onChange={(e) => updateElement(selectedFieldIdx, { prefix: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">字号高度 (mm)</label>
                    <input
                      className="input input-sm mono"
                      type="number"
                      step={0.1}
                      min={1.2}
                      max={15}
                      value={selectedEl.fontSizeMm}
                      onChange={(e) => updateElement(selectedFieldIdx, { fontSizeMm: Math.max(1.2, Number(e.target.value) || 2) })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">对齐方式</label>
                    <select
                      className="select select-sm"
                      value={selectedEl.align}
                      onChange={(e) => updateElement(selectedFieldIdx, { align: e.target.value as LabelElementLayout['align'] })}
                    >
                      <option value="left">左对齐</option>
                      <option value="center">居中</option>
                      <option value="right">右对齐</option>
                    </select>
                  </div>
                  <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', paddingBottom: 6 }}>
                      <input
                        type="checkbox"
                        checked={selectedEl.bold}
                        onChange={(e) => updateElement(selectedFieldIdx, { bold: e.target.checked })}
                      />
                      字体加粗（热敏更清晰）
                    </label>
                  </div>
                </>
              )}

              <div className="form-field">
                <label className="form-label">X 坐标 (mm)</label>
                <input
                  className="input input-sm mono"
                  type="number"
                  step={0.2}
                  value={selectedEl.x}
                  onChange={(e) => updateElement(selectedFieldIdx, { x: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Y 坐标 (mm)</label>
                <input
                  className="input input-sm mono"
                  type="number"
                  step={0.2}
                  value={selectedEl.y}
                  onChange={(e) => updateElement(selectedFieldIdx, { y: Number(e.target.value) || 0 })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">宽度 (mm)</label>
                <input
                  className="input input-sm mono"
                  type="number"
                  step={0.5}
                  min={2}
                  value={selectedEl.width}
                  onChange={(e) => updateElement(selectedFieldIdx, { width: Math.max(2, Number(e.target.value) || 10) })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">高度 (mm)</label>
                <input
                  className="input input-sm mono"
                  type="number"
                  step={0.5}
                  min={2}
                  value={selectedEl.height}
                  onChange={(e) => updateElement(selectedFieldIdx, { height: Math.max(2, Number(e.target.value) || 3) })}
                />
              </div>
            </div>
          </div>
        )}

        {/* Quick table overview of all fields */}
        <div className="table-wrap" style={{ maxHeight: 210, overflowY: 'auto' }}>
          <table className="table" style={{ fontSize: 12 }}>
            <thead>
              <tr>
                <th>显示</th>
                <th>字段</th>
                <th>前缀</th>
                <th>坐标 (X, Y)</th>
                <th>尺寸 (W×H)</th>
                <th>字号</th>
              </tr>
            </thead>
            <tbody>
              {activeTemplate.elements.map((el, idx) => (
                <tr
                  key={el.key}
                  onClick={() => setSelectedFieldIdx(idx)}
                  style={{
                    cursor: 'pointer',
                    background: idx === selectedFieldIdx ? 'var(--accent-dim)' : undefined,
                  }}
                >
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={el.visible}
                      onChange={(e) => updateElement(idx, { visible: e.target.checked })}
                    />
                  </td>
                  <td style={{ fontWeight: 600 }}>{el.label}</td>
                  <td className="mono">{el.prefix || '-'}</td>
                  <td className="mono">{el.x}, {el.y}</td>
                  <td className="mono">{el.width}×{el.height}</td>
                  <td className="mono">{el.key === 'qr' ? 'QR' : `${el.fontSizeMm}mm`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
