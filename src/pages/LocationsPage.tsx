import React, { useCallback, useEffect, useState } from 'react';
import { Download, Edit2, MapPin, Plus, Search, Trash2, Upload } from 'lucide-react';
import { apiDownload, apiGet, apiPost, apiUpload } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface LocationNode {
  id: number;
  name: string;
  type: string;
  path: string;
  description?: string;
  part_cnt?: number;
  children?: LocationNode[];
}

const TYPE_LABELS: Record<string, string> = {
  warehouse: '仓库',
  zone: '库区',
  bin: '库位',
  shelf: '货架',
  bench: '工作台',
  lab: '实验室',
};

export const LocationsPage: React.FC = () => {
  const { hasPerm } = useAuth();
  const { toast, confirm } = useToast();

  const [tree, setTree] = useState<LocationNode[]>([]);
  const [pendingBackfill, setPendingBackfill] = useState(0);
  const [selectedNode, setSelectedNode] = useState<LocationNode | null>(null);
  const [boundParts, setBoundParts] = useState<Array<Record<string, unknown>>>([]);
  const [findQ, setFindQ] = useState('');
  const [findResults, setFindResults] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);

  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState('warehouse');
  const [parentId, setParentId] = useState(0);

  const canManage = hasPerm('can_manage_categories');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<{ tree: LocationNode[]; pendingBackfill: number }>('location.overview');
      setTree(res.tree || []);
      setPendingBackfill(res.pendingBackfill || 0);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const loadParts = async (node: LocationNode) => {
    setSelectedNode(node);
    try {
      const res = await apiGet<{ parts: Array<Record<string, unknown>> }>('location.parts', { location_id: node.id, descendants: 1 });
      setBoundParts(res.parts || []);
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      await apiPost('location.create', { name: newName.trim(), type: newType, parent_id: parentId });
      toast('库位已创建', 'success');
      setNewName('');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleRename = async (node: LocationNode) => {
    const name = window.prompt('请输入新库位名称：', node.name);
    if (!name || !name.trim()) return;
    try {
      await apiPost('location.rename', { id: node.id, name: name.trim() });
      toast('已重命名', 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleDelete = async (node: LocationNode) => {
    if (!(await confirm({ title: '删除库位', message: `确认删除库位「${node.path}」？` }))) return;
    try {
      await apiPost('location.delete', { id: node.id });
      toast('已删除', 'success');
      if (selectedNode?.id === node.id) setSelectedNode(null);
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleBackfill = async () => {
    if (!(await confirm({ title: '存量文本回填库位树', message: `将自动把 ${pendingBackfill} 个未绑定的物料按 location 文本建立/绑定到库位树？`, okText: '立即回填', danger: false }))) return;
    try {
      const res = await apiPost<{ bound?: number }>('location.backfill', {});
      toast(`回填完成（已绑定 ${res.bound ?? 0} 个物料）`, 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleImportCsv = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      await apiUpload('location.import_csv', fd);
      toast('库位 CSV 导入成功', 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleFind = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!findQ.trim()) return;
    try {
      const res = await apiGet<{ items: Array<Record<string, unknown>> }>('location.find', { q: findQ.trim() });
      setFindResults(res.items || []);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const flatNodes: LocationNode[] = [];
  const collect = (nodes: LocationNode[]) => {
    nodes.forEach((n) => {
      flatNodes.push(n);
      if (n.children) collect(n.children);
    });
  };
  collect(tree);

  const renderTree = (nodes: LocationNode[], depth = 0) =>
    nodes.map((n) => (
      <div key={n.id} style={{ marginLeft: depth * 18 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '7px 10px',
            borderRadius: 6,
            marginBottom: 4,
            background: selectedNode?.id === n.id ? 'var(--accent-dim)' : 'var(--surface2)',
            cursor: 'pointer',
          }}
          onClick={() => loadParts(n)}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <MapPin size={14} color="var(--accent)" />
            <span style={{ fontWeight: 600, fontSize: 13 }}>{n.name}</span>
            <span className="badge badge-gray">{TYPE_LABELS[n.type] || n.type}</span>
            <span className="badge badge-blue">{n.part_cnt ?? 0} 物料</span>
          </div>
          {canManage && (
            <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
              <button className="btn btn-ghost btn-sm" onClick={() => setParentId(n.id)} title="在此节点下新增子级">
                <Plus size={12} />
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => handleRename(n)}>
                <Edit2 size={12} />
              </button>
              <button className="btn btn-danger btn-sm" onClick={() => handleDelete(n)}>
                <Trash2 size={12} />
              </button>
            </div>
          )}
        </div>
        {n.children && n.children.length > 0 && renderTree(n.children, depth + 1)}
      </div>
    ));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card card-pad" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div className="page-title">三级库位管理</div>
          <div className="page-sub">仓库 → 库区 → 库位结构化管理 · 待回填存量物料：{pendingBackfill} 个</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {canManage && pendingBackfill > 0 && (
            <button className="btn btn-warning btn-sm" onClick={handleBackfill}>一键回填存量 ({pendingBackfill})</button>
          )}
          {canManage && (
            <label className="btn btn-ghost btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={13} /> 导入库位 CSV
              <input type="file" accept=".csv" hidden onChange={(e) => e.target.files?.[0] && handleImportCsv(e.target.files[0])} />
            </label>
          )}
          {hasPerm('can_export') && (
            <button className="btn btn-ghost btn-sm" onClick={() => apiDownload('location.export_csv', { fallbackFilename: 'locations.csv' }).catch((e) => toast((e as Error).message, 'error'))}>
              <Download size={13} /> 导出库位 CSV
            </button>
          )}
        </div>
      </div>

      {/* Find Part Location */}
      <div className="card card-pad">
        <form onSubmit={handleFind} style={{ display: 'flex', gap: 8 }}>
          <input className="input" placeholder="快速寻物：输入型号 / 料号查看所在库位..." value={findQ} onChange={(e) => setFindQ(e.target.value)} />
          <button className="btn btn-primary" type="submit"><Search size={14} /> 寻物</button>
        </form>
        {findResults.length > 0 && (
          <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {findResults.map((r, i) => (
              <div key={i} className="badge badge-blue" style={{ padding: '5px 10px' }}>
                {String(r.model)} → 📍 {String(r.location_path || r.location || '未设置')} (库存 {String(r.stock ?? 0)})
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        <div className="card card-pad">
          {canManage && (
            <form onSubmit={handleCreate} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
              <select className="select select-sm" style={{ width: 140 }} value={parentId} onChange={(e) => setParentId(Number(e.target.value))}>
                <option value={0}>顶级（仓库）</option>
                {flatNodes.map((n) => <option key={n.id} value={n.id}>{n.path}</option>)}
              </select>
              <select className="select select-sm" style={{ width: 100 }} value={newType} onChange={(e) => setNewType(e.target.value)}>
                {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <input className="input input-sm" style={{ flex: 1, minWidth: 120 }} placeholder="库位名称..." value={newName} onChange={(e) => setNewName(e.target.value)} required />
              <button className="btn btn-primary btn-sm" type="submit">新增</button>
            </form>
          )}
          {loading ? <p>加载中...</p> : tree.length === 0 ? <p style={{ color: 'var(--text2)' }}>暂无库位节点</p> : renderTree(tree)}
        </div>

        <div className="card card-pad">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>
            {selectedNode ? `库位「${selectedNode.path}」下绑定物料 (${boundParts.length})` : '点击左侧库位查看物料'}
          </div>
          {selectedNode && (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>型号</th><th>编号</th><th>库存</th></tr>
                </thead>
                <tbody>
                  {boundParts.length === 0 ? (
                    <tr><td colSpan={3} style={{ textAlign: 'center', color: 'var(--text2)' }}>暂无绑定物料</td></tr>
                  ) : (
                    boundParts.map((p, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 600 }}>{String(p.model)}</td>
                        <td className="mono">{String(p.platform_part_no || '-')}</td>
                        <td className="mono">{String(p.stock ?? 0)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
