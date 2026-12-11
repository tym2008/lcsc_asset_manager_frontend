import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Circle, Link2, Search, Sparkles, Unlink, X } from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import { useToast } from '../context/ToastContext';

export interface InventoryPartOption {
  id: number;
  internal_id?: number;
  platform_part_no: string;
  model: string;
  product_name?: string;
  brand?: string;
  package?: string;
  stock: number;
  location?: string;
}

interface SearchPagedResult {
  list: InventoryPartOption[];
  page: number;
  per_page: number;
  total: number;
  total_page: number;
}

interface PendingSuggestResult {
  candidates?: Array<InventoryPartOption & { score_pct?: number; reasons?: string[] }>;
}

export interface BomBindTargetItem {
  id: number;
  part_id: number;
  model: string;
  platform_part_no: string;
  qty: number;
  reference: string;
  boundPartModel?: string;
  boundPartNo?: string;
}

interface BomBindPartModalProps {
  open: boolean;
  projectId: number;
  item: BomBindTargetItem | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const BomBindPartModal: React.FC<BomBindPartModalProps> = ({
  open,
  projectId,
  item,
  onClose,
  onSuccess,
}) => {
  const { toast } = useToast();

  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<InventoryPartOption[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPage, setTotalPage] = useState(1);
  const [searching, setSearching] = useState(false);

  const [suggestions, setSuggestions] = useState<Array<InventoryPartOption & { score_pct?: number; reasons?: string[] }>>([]);
  const [selectedPart, setSelectedPart] = useState<InventoryPartOption | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchParts = useCallback(async (q: string, p: number) => {
    setSearching(true);
    try {
      const res = await apiGet<SearchPagedResult>('parts.search_paged', {
        q: q.trim(),
        page: p,
      });
      setResults(Array.isArray(res.list) ? res.list : []);
      setTotal(Number(res.total || 0));
      setTotalPage(Math.max(1, Number(res.total_page || 1)));
      setPage(Number(res.page || p));
    } catch (e) {
      toast((e as Error).message || '搜索库存物料失败', 'error');
    } finally {
      setSearching(false);
    }
  }, [toast]);

  // Reset state whenever modal opens for a target item
  useEffect(() => {
    if (!open || !item) return;
    setQuery('');
    setPage(1);
    setSelectedPart(null);
    setSuggestions([]);
    fetchParts('', 1);

    if (projectId > 0 && item.id > 0) {
      apiGet<PendingSuggestResult>('bom.pending_suggest', {
        item_id: item.id,
        project_id: projectId,
      })
        .then((res) => {
          setSuggestions(Array.isArray(res.candidates) ? res.candidates : []);
        })
        .catch(() => {
          setSuggestions([]);
        });
    }
  }, [open, item, projectId, fetchParts]);

  // Debounced live search on query change
  useEffect(() => {
    if (!open || !item) return;
    const timer = window.setTimeout(() => {
      fetchParts(query, 1);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [open, item, query, fetchParts]);

  // Escape key closes modal (Material dialog accessibility standard)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open || !item) return null;

  const handleConfirmBind = async () => {
    if (!selectedPart || submitting) return;
    setSubmitting(true);
    try {
      const res = await apiPost<{ message?: string }>('bom.bind_part', {
        project_id: projectId,
        item_id: item.id,
        part_id: selectedPart.id,
      });
      toast(res.message || `已绑定到 ${selectedPart.model || selectedPart.platform_part_no}`, 'success');
      onSuccess();
      onClose();
    } catch (e) {
      toast((e as Error).message || '绑定失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnbind = async () => {
    if (submitting || item.part_id <= 0) return;
    setSubmitting(true);
    try {
      const res = await apiPost<{ message?: string }>('bom.unbind_part', {
        project_id: projectId,
        item_id: item.id,
      });
      toast(res.message || '已解除物料绑定', 'success');
      onSuccess();
      onClose();
    } catch (e) {
      toast((e as Error).message || '解除绑定失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const stockBadgeClass = (stock: number) => {
    if (stock >= item.qty) return 'badge-green';
    if (stock > 0) return 'badge-yellow';
    return 'badge-red';
  };

  const renderPartRow = (part: InventoryPartOption, badgeNote?: string) => {
    const isSelected = selectedPart?.id === part.id;
    const isCurrent = item.part_id > 0 && item.part_id === part.id;
    return (
      <button
        key={`${badgeNote ? 'sug-' : 'res-'}${part.id}`}
        type="button"
        onClick={() => setSelectedPart(part)}
        style={{
          width: '100%',
          textAlign: 'left',
          padding: '10px 12px',
          borderRadius: 8,
          border: isSelected ? '1.5px solid var(--accent)' : '1px solid var(--border)',
          background: isSelected ? 'var(--accent-dim)' : 'var(--surface)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          transition: 'border-color 0.15s ease, background 0.15s ease',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0, flex: 1 }}>
          <span style={{ marginTop: 2, flexShrink: 0, color: isSelected ? 'var(--accent)' : 'var(--text3)' }}>
            {isSelected ? <CheckCircle2 size={16} /> : <Circle size={16} />}
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--text)' }}>
                {part.model || part.platform_part_no || '-'}
              </span>
              {part.platform_part_no && (
                <span className="badge badge-blue mono" style={{ fontSize: 11 }}>
                  {part.platform_part_no}
                </span>
              )}
              {part.internal_id ? (
                <span className="mono" style={{ fontSize: 11, color: 'var(--text3)' }}>
                  #{part.internal_id}
                </span>
              ) : null}
              {badgeNote && (
                <span className="badge badge-purple" style={{ fontSize: 11 }}>
                  {badgeNote}
                </span>
              )}
              {isCurrent && (
                <span className="badge badge-gray" style={{ fontSize: 11 }}>
                  当前已绑
                </span>
              )}
            </div>
            <div
              style={{
                fontSize: 12,
                color: 'var(--text2)',
                marginTop: 3,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {[
                part.package ? `封装 ${part.package}` : '',
                part.brand || '',
                part.location ? `库位 ${part.location}` : '',
                part.product_name || '',
              ]
                .filter(Boolean)
                .join(' · ') || '暂无扩展规格信息'}
            </div>
          </div>
        </div>
        <span className={`badge ${stockBadgeClass(part.stock)}`} style={{ flexShrink: 0 }}>
          库存 {part.stock}
        </span>
      </button>
    );
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => !submitting && onClose()}
      role="dialog"
      aria-modal="true"
      aria-labelledby="bom-bind-modal-title"
    >
      <div className="modal-box lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div id="bom-bind-modal-title" className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Link2 size={18} style={{ color: 'var(--accent)' }} />
            <span>手动绑定库存物料</span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: '4px 6px' }}
            onClick={onClose}
            disabled={submitting}
            aria-label="关闭弹窗"
          >
            <X size={16} />
          </button>
        </div>

        {/* BOM Requirement Summary */}
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 8,
            background: 'var(--surface2)',
            border: '1px solid var(--border)',
            marginBottom: 14,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '6px 16px',
            fontSize: 12,
          }}
        >
          <span>
            BOM 需求型号：<strong style={{ color: 'var(--text)' }}>{item.model || '-'}</strong>
          </span>
          <span>
            需求编号：<strong className="mono">{item.platform_part_no || '-'}</strong>
          </span>
          <span>
            单套用量：<strong className="mono">{item.qty}</strong>
          </span>
          {item.reference && (
            <span>
              位号：<span style={{ color: 'var(--text2)' }}>{item.reference}</span>
            </span>
          )}
          {item.part_id > 0 && (
            <span className="badge badge-blue">
              当前绑定：{item.boundPartModel || `#${item.part_id}`}
              {item.boundPartNo ? ` (${item.boundPartNo})` : ''}
            </span>
          )}
        </div>

        {/* Search Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 11,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text3)',
                  pointerEvents: 'none',
                }}
              />
              <input
                autoFocus
                className="input"
                style={{ paddingLeft: 34, paddingRight: query ? 32 : 12 }}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    fetchParts(query, 1);
                  }
                }}
                placeholder="输入型号、立创编号(C...)、封装、品牌、库位或 #内部编号 搜索库存"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="清空搜索"
                  style={{
                    position: 'absolute',
                    right: 8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text3)',
                    cursor: 'pointer',
                    padding: 2,
                    display: 'flex',
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <button type="button" className="btn btn-ghost" onClick={() => fetchParts(query, 1)} disabled={searching}>
              搜索
            </button>
          </div>

          {(item.model || item.platform_part_no) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12 }}>
              <span style={{ color: 'var(--text3)' }}>快捷检索：</span>
              {item.model && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ fontSize: 11, padding: '2px 8px' }}
                  onClick={() => setQuery(item.model)}
                >
                  型号 {item.model}
                </button>
              )}
              {item.platform_part_no && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm mono"
                  style={{ fontSize: 11, padding: '2px 8px' }}
                  onClick={() => setQuery(item.platform_part_no)}
                >
                  编号 {item.platform_part_no}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Smart Suggestions when search query is empty */}
        {!query.trim() && suggestions.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--text2)',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                marginBottom: 6,
              }}
            >
              <Sparkles size={13} style={{ color: 'var(--accent)' }} />
              <span>智能相似推荐</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {suggestions.map((sug) =>
                renderPartRow(sug, sug.score_pct ? `匹配度 ${sug.score_pct}%` : '推荐'),
              )}
            </div>
          </div>
        )}

        {/* Inventory Search List */}
        <div>
          <div
            style={{
              fontSize: 12,
              color: 'var(--text2)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 6,
            }}
          >
            <span>{query.trim() ? `搜索结果（共 ${total} 项）` : `全部库存物料（共 ${total} 项）`}</span>
            {selectedPart && (
              <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                已选中：{selectedPart.model || selectedPart.platform_part_no}
              </span>
            )}
          </div>

          <div
            style={{
              maxHeight: 280,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              paddingRight: 2,
            }}
          >
            {searching ? (
              <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--text2)', fontSize: 13 }}>
                正在检索库存物料...
              </div>
            ) : results.length === 0 ? (
              <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--text2)', fontSize: 13 }}>
                未找到匹配的库存物料，请更换关键词重试
              </div>
            ) : (
              results.map((part) => renderPartRow(part))
            )}
          </div>

          {totalPage > 1 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: 10,
                fontSize: 12,
                color: 'var(--text2)',
              }}
            >
              <span>
                第 {page} / {totalPage} 页
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={page <= 1 || searching}
                  onClick={() => fetchParts(query, page - 1)}
                >
                  上一页
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={page >= totalPage || searching}
                  onClick={() => fetchParts(query, page + 1)}
                >
                  下一页
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Material Dialog Action Bar: secondary utility left, cancel + primary confirm right */}
        <div className="modal-foot" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            {item.part_id > 0 && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={handleUnbind}
                disabled={submitting}
              >
                <Unlink size={13} /> 解除当前绑定
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleConfirmBind}
              disabled={!selectedPart || submitting}
            >
              <Link2 size={14} /> {submitting ? '绑定中...' : '确认绑定'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
