import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Key, Plus, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import { apiDownload, apiGet, apiPost, apiUpload } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CLIENT_HASH_ALG, hashClientPassword } from '../utils/crypto';

export const AdminPage: React.FC = () => {
  const { refreshContext, hasFeature } = useAuth();
  const { toast, confirm } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const tab = (searchParams.get('tab') || 'settings') as 'settings' | 'platforms' | 'users' | 'monitor' | 'backup' | 'trace';
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);

  // Settings form state
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [logoFile, setLogoFile] = useState<File | null>(null);

  // Platform create form
  const [platName, setPlatName] = useState('');
  const [platCode, setPlatCode] = useState('');
  const [platUrl, setPlatUrl] = useState('');

  // Sub-user form
  const [subName, setSubName] = useState('');
  const [subPw, setSubPw] = useState('');
  const [subPerms, setSubPerms] = useState<string[]>(['can_edit', 'can_scan']);

  // API Keys
  const [apiKeys, setApiKeys] = useState<Array<Record<string, unknown>>>([]);
  const [newKeyName, setNewKeyName] = useState('');

  // Backups
  const [backupFiles, setBackupFiles] = useState<Array<{ filename: string; size: number; time: string }>>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const ov = await apiGet<Record<string, unknown>>('admin.overview');
      setData(ov);
      setSettings((ov.settings as Record<string, string>) || {});

      if (tab === 'users') {
        const ak = await apiGet<{ keys: Array<Record<string, unknown>> }>('apikey.list');
        setApiKeys(ak.keys || []);
      }
      if (tab === 'backup') {
        const bf = await apiPost<{ files: Array<{ filename: string; size: number; time: string }> }>('backup.list', {});
        setBackupFiles(bf.files || []);
      }
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [tab, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (logoFile) {
        const fd = new FormData();
        Object.entries(settings).forEach(([k, v]) => fd.append(k, v ?? ''));
        fd.append('logo', logoFile);
        await apiUpload('admin.save_settings', fd);
      } else {
        await apiPost('admin.save_settings', settings);
      }
      toast('设置已保存', 'success');
      setLogoFile(null);
      await refreshContext();
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleAddPlatform = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('platform.add', { name: platName.trim(), code: platCode.trim(), url_template: platUrl.trim(), platform_type: 'standard' });
      toast('平台添加成功', 'success');
      setPlatName('');
      setPlatCode('');
      setPlatUrl('');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleCreateSubUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = subName.trim();
    const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((r) => r.test(subPw)).length;
    if (subPw.length < 8 || classes < 3) {
      toast('密码至少 8 位且包含大小写字母、数字、特殊字符中的至少 3 类', 'warning');
      return;
    }
    try {
      const subPasswordHash = await hashClientPassword(name, subPw);
      await apiPost('admin.create_sub_user', {
        sub_username: name,
        sub_password_hash: subPasswordHash,
        hash_alg: CLIENT_HASH_ALG,
        sub_perms: subPerms,
      });
      toast('子用户创建成功', 'success');
      setSubName('');
      setSubPw('');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiPost<{ api_key?: string }>('apikey.create', {
        name: newKeyName.trim() || 'API Token',
        scope: ['read_part', 'write_part', 'read_stock', 'write_stock', 'manage_category'],
      });
      toast(`API Key 已生成：${res.api_key || '请在列表查看'}`, 'success');
      setNewKeyName('');
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleBackupServer = async () => {
    try {
      const res = await apiPost<{ filename: string }>('backup.database', {});
      toast(`备份已生成：${res.filename}`, 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleRestoreUpload = async (file: File) => {
    if (!(await confirm({ title: '恢复数据库', message: `确认上传并恢复 ${file.name}？此操作将覆盖现有数据！` }))) return;
    const fd = new FormData();
    fd.append('backup_file', file);
    try {
      await apiUpload('admin.restore_upload', fd);
      toast('数据库恢复成功', 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const handleRollbackTrace = async (traceId: number) => {
    if (!(await confirm({ title: '快照回滚', message: `确认回滚溯源记录 #${traceId}？` }))) return;
    try {
      await apiPost('admin.rollback', { trace_id: traceId });
      toast('回滚成功', 'success');
      load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const platforms = (data?.platforms as Array<Record<string, unknown>>) || [];
  const users = (data?.users as Array<Record<string, unknown>>) || [];
  const subUsers = (data?.subUsers as Array<Record<string, unknown>>) || [];
  const permLabels = (data?.permLabels as Record<string, string>) || {};
  const monitorData = (data?.monitorData as Record<string, unknown>) || null;
  const traceData = (data?.traceData as { logs: Array<Record<string, unknown>> }) || { logs: [] };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card card-pad">
        <div className="tabs">
          {[
            { k: 'settings', label: '网站设置' },
            { k: 'platforms', label: '平台管理' },
            ...(hasFeature('multi_user') ? [{ k: 'users', label: '用户与密钥' }, { k: 'monitor', label: '系统监控' }] : []),
            { k: 'backup', label: '数据备份' },
            ...(hasFeature('feature_log_view') ? [{ k: 'trace', label: '溯源日志' }] : []),
          ].map((t) => (
            <button key={t.k} className={`tab-btn ${tab === t.k ? 'active' : ''}`} onClick={() => setSearchParams({ tab: t.k })}>
              {t.label}
            </button>
          ))}
        </div>

        {loading && !data ? (
          <p>加载中...</p>
        ) : (
          <>
            {/* 1. Settings */}
            {tab === 'settings' && (
              <form onSubmit={handleSaveSettings} className="form-grid">
                <div className="form-field">
                  <label className="form-label">站点名称</label>
                  <input className="input" value={settings.site_title || ''} onChange={(e) => setSettings({ ...settings, site_title: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">默认主题</label>
                  <select className="select" value={settings.theme_default || 'light'} onChange={(e) => setSettings({ ...settings, theme_default: e.target.value })}>
                    <option value="light">浅色模式</option>
                    <option value="dark">深色模式</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">全局低库存预警阈值</label>
                  <input className="input" type="number" value={settings.default_low_stock || '10'} onChange={(e) => setSettings({ ...settings, default_low_stock: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">日志留存天数（最低 7 天）</label>
                  <input className="input" type="number" min={7} value={settings.retention_days || '30'} onChange={(e) => setSettings({ ...settings, retention_days: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">上传站点 Logo</label>
                  <input className="input" type="file" accept="image/*" onChange={(e) => setLogoFile(e.target.files?.[0] || null)} />
                </div>
                <div className="form-field">
                  <label className="form-label">物料列表显示缩略图</label>
                  <select className="select" value={settings.parts_show_images || '0'} onChange={(e) => setSettings({ ...settings, parts_show_images: e.target.value })}>
                    <option value="0">关闭</option>
                    <option value="1">开启</option>
                  </select>
                </div>
                <div className="form-field full">
                  <label className="form-label">功能开关</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
                    {[
                      { k: 'feature_cost_view', l: '成本管理' },
                      { k: 'feature_asset_stats', l: '资产总览' },
                      { k: 'feature_bom_version', l: 'BOM 多版本' },
                      { k: 'feature_log_view', l: '操作/溯源日志' },
                      { k: 'enable_location_manage', l: '三级库位管理' },
                    ].map((f) => (
                      <label key={f.k} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={settings[f.k] === '1'}
                          onChange={(e) => setSettings({ ...settings, [f.k]: e.target.checked ? '1' : '0' })}
                        />
                        {f.l}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="form-field full">
                  <label className="form-label">全站公告内容</label>
                  <textarea className="textarea" rows={2} value={settings.notice_content || ''} onChange={(e) => setSettings({ ...settings, notice_content: e.target.value })} />
                </div>
                <div className="form-field full" style={{ alignItems: 'flex-end' }}>
                  <button className="btn btn-primary" type="submit"><Save size={14} /> 保存设置</button>
                </div>
              </form>
            )}

            {/* 2. Platforms */}
            {tab === 'platforms' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <form onSubmit={handleAddPlatform} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input className="input" style={{ width: 150 }} placeholder="平台名称" value={platName} onChange={(e) => setPlatName(e.target.value)} required />
                  <input className="input" style={{ width: 130 }} placeholder="英文代码 (如 lcsc)" value={platCode} onChange={(e) => setPlatCode(e.target.value)} required />
                  <input className="input" style={{ flex: 1, minWidth: 200 }} placeholder="商品跳转模板 https://...{part_no}" value={platUrl} onChange={(e) => setPlatUrl(e.target.value)} />
                  <button className="btn btn-primary" type="submit"><Plus size={14} /> 添加平台</button>
                </form>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>ID</th><th>名称</th><th>代码</th><th>默认</th><th>操作</th></tr></thead>
                    <tbody>
                      {platforms.map((p) => (
                        <tr key={String(p.id)}>
                          <td className="mono">{String(p.id)}</td>
                          <td style={{ fontWeight: 600 }}>{String(p.name)}</td>
                          <td className="mono">{String(p.code)}</td>
                          <td>{Number(p.is_default) === 1 ? <span className="badge badge-green">默认</span> : '-'}</td>
                          <td>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button className="btn btn-ghost btn-sm" onClick={() => apiPost('platform.set_default', { plat_id: p.id }).then(() => load()).catch((e) => toast((e as Error).message, 'error'))}>设为默认</button>
                              <button className="btn btn-danger btn-sm" onClick={() => apiPost('platform.delete', { plat_id: p.id }).then(() => load()).catch((e) => toast((e as Error).message, 'error'))}>删除</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 3. Users & API Keys */}
            {tab === 'users' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div>
                  <div style={{ fontWeight: 700, marginBottom: 8 }}>子用户管理 ({subUsers.length})</div>
                  <form onSubmit={handleCreateSubUser} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                    <input className="input input-sm" style={{ width: 150 }} placeholder="子用户名" value={subName} onChange={(e) => setSubName(e.target.value)} required />
                    <input className="input input-sm" style={{ width: 160 }} type="password" placeholder="初始密码" value={subPw} onChange={(e) => setSubPw(e.target.value)} required />
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      {Object.entries(permLabels).map(([k, label]) => (
                        <label key={k} style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}>
                          <input
                            type="checkbox"
                            checked={subPerms.includes(k)}
                            onChange={(e) => setSubPerms((prev) => e.target.checked ? [...prev, k] : prev.filter((x) => x !== k))}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                    <button className="btn btn-primary btn-sm" type="submit"><Plus size={13} /> 创建子用户</button>
                  </form>
                  <div className="table-wrap">
                    <table className="table">
                      <thead><tr><th>ID</th><th>用户名</th><th>角色</th><th>最近登录</th><th>操作</th></tr></thead>
                      <tbody>
                        {[...users, ...subUsers].map((u) => (
                          <tr key={String(u.id)}>
                            <td className="mono">{String(u.id)}</td>
                            <td style={{ fontWeight: 600 }}>{String(u.username)}</td>
                            <td><span className="badge badge-blue">{String(u.role)}</span></td>
                            <td style={{ fontSize: 12 }}>{String(u.last_login || '-')}</td>
                            <td>
                              {Number(u.id) !== 1 && (
                                <div style={{ display: 'flex', gap: 6 }}>
                                  <button className="btn btn-ghost btn-sm" onClick={() => apiPost<{ new_password: string }>('admin.user_reset_pw', { target_id: u.id }).then((r) => toast(`新密码：${r.new_password}`, 'warning')).catch((e) => toast((e as Error).message, 'error'))}>重置密码</button>
                                  <button className="btn btn-danger btn-sm" onClick={() => apiPost('admin.delete_sub_user', { target_id: u.id }).then(() => load()).catch((e) => toast((e as Error).message, 'error'))}>删除</button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <div style={{ fontWeight: 700, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Key size={15} /> 外部集成 API Keys
                  </div>
                  <form onSubmit={handleCreateApiKey} style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                    <input className="input input-sm" style={{ maxWidth: 220 }} placeholder="密钥名称..." value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} />
                    <button className="btn btn-primary btn-sm" type="submit">生成 API Key</button>
                  </form>
                  <div className="table-wrap">
                    <table className="table">
                      <thead><tr><th>名称</th><th>Key</th><th>最近使用</th><th>操作</th></tr></thead>
                      <tbody>
                        {apiKeys.map((k) => (
                          <tr key={String(k.id)}>
                            <td>{String(k.name)}</td>
                            <td className="mono" style={{ fontSize: 12 }}>{String(k.api_key)}</td>
                            <td style={{ fontSize: 12 }}>{String(k.last_used || '未使用')}</td>
                            <td>
                              <button className="btn btn-danger btn-sm" onClick={() => apiPost('apikey.delete', { id: k.id }).then(() => load())}>删除</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 4. Monitor */}
            {tab === 'monitor' && (
              <div>
                <pre style={{ background: 'var(--surface2)', padding: 14, borderRadius: 6, fontSize: 12, overflow: 'auto', maxHeight: 460 }}>
                  {JSON.stringify(monitorData, null, 2)}
                </pre>
              </div>
            )}

            {/* 5. Backup */}
            {tab === 'backup' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button className="btn btn-primary" onClick={handleBackupServer}>在服务器生成备份</button>
                  <button className="btn btn-ghost" onClick={() => apiDownload('admin.backup_download', { fallbackFilename: 'lcsc_backup.sql' }).catch((e) => toast((e as Error).message, 'error'))}>
                    <Download size={14} /> 导出下载 .sql
                  </button>
                  <label className="btn btn-warning" style={{ cursor: 'pointer' }}>
                    <Upload size={14} /> 上传 .sql 恢复
                    <input type="file" accept=".sql" hidden onChange={(e) => e.target.files?.[0] && handleRestoreUpload(e.target.files[0])} />
                  </label>
                </div>

                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>备份文件</th><th>大小</th><th>创建时间</th><th>操作</th></tr></thead>
                    <tbody>
                      {backupFiles.map((f) => (
                        <tr key={f.filename}>
                          <td className="mono">{f.filename}</td>
                          <td className="mono">{(f.size / 1024).toFixed(1)} KB</td>
                          <td>{f.time}</td>
                          <td>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button className="btn btn-ghost btn-sm" onClick={() => apiPost('backup.restore', { filename: f.filename }).then(() => toast('恢复成功', 'success')).catch((e) => toast((e as Error).message, 'error'))}>恢复</button>
                              <button className="btn btn-danger btn-sm" onClick={() => apiPost('backup.delete', { filename: f.filename }).then(() => load())}><Trash2 size={12} /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 6. Trace */}
            {tab === 'trace' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button className="btn btn-ghost btn-sm" onClick={() => apiDownload('export.trace', { method: 'POST', fallbackFilename: 'trace_log.csv' }).catch((e) => toast((e as Error).message, 'error'))}>
                    <Download size={13} /> 导出溯源日志
                  </button>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>时间</th><th>用户</th><th>动作</th><th>目标</th><th>详情</th><th>IP</th><th>操作</th></tr></thead>
                    <tbody>
                      {traceData.logs.map((l) => (
                        <tr key={String(l.id)}>
                          <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{String(l.created_at)}</td>
                          <td>{String(l.username || `uid:${l.user_id}`)}</td>
                          <td><span className="badge badge-blue">{String(l.action)}</span></td>
                          <td className="mono" style={{ fontSize: 12 }}>{String(l.target_type)}#{String(l.target_id)}</td>
                          <td style={{ fontSize: 12 }}>{String(l.detail || '-')}</td>
                          <td className="mono" style={{ fontSize: 11 }}>{String(l.ip || '-')}</td>
                          <td>
                            {Boolean(l.has_snapshot || l.snapshot_before) && (
                              <button className="btn btn-ghost btn-sm" onClick={() => handleRollbackTrace(Number(l.id))}>
                                <RotateCcw size={12} /> 回滚
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
