import React, { useCallback, useEffect, useState } from 'react';
import { Edit2, FolderPlus, GitMerge, Plus, Trash2 } from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface CategoryItem {
  id: number;
  name: string;
  parent_id: number;
  parent_name?: string;
  cnt: number;
  depth?: number;
}

interface TopCat {
  id: number;
  name: string;
  cnt: number;
}

export const CategoriesPage: React.FC = () => {
  const { hasPerm } = useAuth();
  const { toast, confirm } = useToast();

  const [items, setItems] = useState<CategoryItem[]>([]);
  const [topCats, setTopCats] = useState<TopCat[]>([]);
  const [total, setTotal] = useState(0);
  const [totalAll, setTotalAll] = useState(0);
  const [unboundCount, setUnboundCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPage, setTotalPage] = useState(1);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'top' | 'unbound'>('all');
  const [sort, setSort] = useState('cnt_desc');
  const [loading, setLoading] = useState(true);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [newTopName, setNewTopName] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newSubParent, setNewSubParent] = useState(0);
  const [mergeTargetId, setMergeTargetId] = useState(0);

  const canManage = hasPerm('can_manage_categories');
  const canBatch = hasPerm('can_edit') && hasPerm('can_batch');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<{
        items: CategoryItem[];
        top_cats: TopCat[];
        total: number;
        total_all: number;
        unbound_count: number;
        total_page: number;
      }>('category.list_paged', { q, filter, sort, page, per_page: 25 });
      setItems(res.items || []);
      setTopCats(res.top_cats || []);
      setTotal(res.total || 0);
      setTotalAll(res.total_all || 0);
      setUnboundCount(res.unbound_count || 0);
      setTotalPage(res.total_page || 1);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [q, filter, sort, page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddTop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTopName.trim()) return;
    try {
      await apiPost('category.topcat_add', { name: newTopName.trim() });
      toast('一级分类已创建', 'success');
      setNewTopName('');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleAddSub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubName.trim()) return;
    try {
      await apiPost('category.create', { name: newSubName.trim(), parent_id: newSubParent });
      toast('分类已创建', 'success');
      setNewSubName('');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleRename = async (item: CategoryItem, isTop = false) => {
    const next = window.prompt('请输入新分类名称：', item.name);
    if (!next || !next.trim() || next.trim() === item.name) return;
    try {
      await apiPost(isTop ? 'category.topcat_rename' : 'category.rename', { id: item.id, name: next.trim() });
      toast('重命名成功', 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleDelete = async (id: number, name: string, isTop = false) => {
    if (!(await confirm({ title: '删除分类', message: `确认删除分类「${name}」？` }))) return;
    try {
      await apiPost(isTop ? 'category.topcat_delete' : 'category.delete', { id });
      toast('删除成功', 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleBindParent = async (parentId: number) => {
    if (selectedIds.length === 0) return;
    try {
      await apiPost('category.bind_parent', { cat_ids: selectedIds, parent_id: parentId });
      toast('已更新上级分类', 'success');
      setSelectedIds([]);
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleMerge = async () => {
    if (!mergeTargetId || selectedIds.length === 0) {
      toast('请先勾选源分类并选择目标分类', 'warning');
      return;
    }
    const sources = selectedIds.filter((id) => id !== mergeTargetId);
    if (sources.length === 0) return;
    if (!(await confirm({ title: '合并分类', message: `确认将 ${sources.length} 个分类合并至目标分类？` }))) return;
    try {
      await apiPost('category.merge', { target_id: mergeTargetId, source_ids: sources });
      toast('合并成功', 'success');
      setSelectedIds([]);
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleBatchThreshold = async () => {
    if (selectedIds.length === 0) return;
    const val = window.prompt('请输入批量设置的低库存预警阈值：', '10');
    if (val === null) return;
    try {
      await apiPost('category.batch_threshold', { cat_ids: selectedIds, threshold: Number(val) });
      toast('批量阈值设置成功', 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <div className={`stat-card clickable ${filter === 'all' ? 'active' : ''}`} onClick={() => { setFilter('all'); setPage(1); }}>
          <span className="stat-label">全部分类</span>
          <span className="stat-value" style={{ color: 'var(--accent)' }}>{totalAll}</span>
        </div>
        <div className={`stat-card clickable ${filter === 'top' ? 'active' : ''}`} onClick={() => { setFilter('top'); setPage(1); }}>
          <span className="stat-label">一级分类</span>
          <span className="stat-value" style={{ color: 'var(--green)' }}>{topCats.length}</span>
        </div>
        <div className={`stat-card clickable ${filter === 'unbound' ? 'active' : ''}`} onClick={() => { setFilter('unbound'); setPage(1); }}>
          <span className="stat-label">未归属二级分类</span>
          <span className="stat-value" style={{ color: 'var(--yellow)' }}>{unboundCount}</span>
        </div>
      </div>

      {/* Top categories quick bar */}
      <div className="card card-pad">
        <div className="page-head" style={{ marginBottom: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>一级分类</div>
          {canManage && (
            <form onSubmit={handleAddTop} style={{ display: 'flex', gap: 6 }}>
              <input className="input input-sm" style={{ width: 160 }} placeholder="新建一级分类..." value={newTopName} onChange={(e) => setNewTopName(e.target.value)} />
              <button className="btn btn-primary btn-sm" type="submit"><FolderPlus size={13} /> 新增</button>
            </form>
          )}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {topCats.map((tc) => (
            <div key={tc.id} className="badge badge-blue" style={{ padding: '5px 10px', gap: 8 }}>
              <span>{tc.name} ({tc.cnt})</span>
              {canManage && (
                <>
                  <Edit2 size={12} style={{ cursor: 'pointer' }} onClick={() => handleRename({ ...tc, parent_id: 0 }, true)} />
                  <Trash2 size={12} style={{ cursor: 'pointer', color: 'var(--red)' }} onClick={() => handleDelete(tc.id, tc.name, true)} />
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Toolbar & Subcategory creation */}
      <div className="card card-pad" style={{ padding: '12px 14px' }}>
        <div className="toolbar" style={{ marginBottom: 0 }}>
          <input className="input" style={{ maxWidth: 240 }} placeholder="搜索分类名称..." value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          <select className="select" style={{ width: 150 }} value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="cnt_desc">物料数从多到少</option>
            <option value="cnt_asc">物料数从少到多</option>
            <option value="name_asc">名称 A-Z</option>
            <option value="name_desc">名称 Z-A</option>
          </select>

          {canManage && (
            <form onSubmit={handleAddSub} style={{ display: 'flex', gap: 6, marginLeft: 'auto', flexWrap: 'wrap' }}>
              <select className="select select-sm" style={{ width: 140 }} value={newSubParent} onChange={(e) => setNewSubParent(Number(e.target.value))}>
                <option value={0}>无上级（未归属）</option>
                {topCats.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <input className="input input-sm" style={{ width: 150 }} placeholder="新建子分类..." value={newSubName} onChange={(e) => setNewSubName(e.target.value)} />
              <button className="btn btn-primary btn-sm" type="submit"><Plus size={13} /> 添加分类</button>
            </form>
          )}
        </div>

        {selectedIds.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <span className="badge badge-blue">已选 {selectedIds.length} 项</span>
            {canManage && (
              <>
                <select className="select select-sm" style={{ width: 160 }} onChange={(e) => e.target.value && handleBindParent(Number(e.target.value))} value="">
                  <option value="">归属到一级分类...</option>
                  <option value="0">设为无上级</option>
                  {topCats.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <select className="select select-sm" style={{ width: 160 }} value={mergeTargetId} onChange={(e) => setMergeTargetId(Number(e.target.value))}>
                  <option value={0}>合并目标分类...</option>
                  {items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                </select>
                <button className="btn btn-ghost btn-sm" onClick={handleMerge}><GitMerge size={13} /> 合并</button>
              </>
            )}
            {canBatch && (
              <button className="btn btn-ghost btn-sm" onClick={handleBatchThreshold}>批量设阈值</button>
            )}
          </div>
        )}
      </div>

      {/* Category Table */}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: 34 }}>
                <input type="checkbox" checked={items.length > 0 && selectedIds.length === items.length} onChange={(e) => setSelectedIds(e.target.checked ? items.map((i) => i.id) : [])} />
              </th>
              <th>分类名称</th>
              <th>所属一级分类</th>
              <th>物料数量</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: 20 }}>加载中...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: 20, color: 'var(--text2)' }}>暂无分类</td></tr>
            ) : (
              items.map((it) => (
                <tr key={it.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(it.id)}
                      onChange={() => setSelectedIds((prev) => (prev.includes(it.id) ? prev.filter((x) => x !== it.id) : [...prev, it.id]))}
                    />
                  </td>
                  <td style={{ fontWeight: 600 }}>{it.name}</td>
                  <td>{it.parent_name ? <span className="badge badge-blue">{it.parent_name}</span> : <span className="badge badge-gray">未归属</span>}</td>
                  <td className="mono">{it.cnt}</td>
                  <td>
                    {canManage && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => handleRename(it)}>重命名</button>
                        <button className="btn btn-danger btn-sm" onClick={() => handleDelete(it.id, it.name)}>删除</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text2)' }}>
        <span>共 {total} 条 · 第 {page} / {totalPage} 页</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>上一页</button>
          <button className="btn btn-ghost btn-sm" disabled={page >= totalPage} onClick={() => setPage((p) => p + 1)}>下一页</button>
        </div>
      </div>
    </div>
  );
};
