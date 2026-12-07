import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Database, Server, ShieldCheck, XCircle } from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CLIENT_HASH_ALG, hashClientPassword } from '../utils/crypto';

interface EnvCheckResult {
  ok: boolean;
  php_version: string;
  php_ok: boolean;
  extensions: Array<{ name: string; required: boolean; ok: boolean }>;
  directories: Array<{ path: string; ok: boolean }>;
}

export const InstallPage: React.FC = () => {
  const { refreshSiteInfo } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [env, setEnv] = useState<EnvCheckResult | null>(null);
  const [loadingEnv, setLoadingEnv] = useState(true);

  const [dbPath, setDbPath] = useState('/var/www/html/data/lcsc.sqlite');
  const [dbTested, setDbTested] = useState(false);

  const [siteTitle, setSiteTitle] = useState('LCSC 硬件资产管理');
  const [edition, setEdition] = useState<'studio' | 'personal'>('personal');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiGet<EnvCheckResult>('install.check_env', undefined, true)
      .then(setEnv)
      .catch((e) => toast((e as Error).message, 'error'))
      .finally(() => setLoadingEnv(false));
  }, [toast]);

  const handleTestDb = async () => {
    try {
      const res = await apiPost<{ connected: boolean; has_existing_db: boolean; db_path?: string }>(
        'install.test_db',
        { db_path: dbPath },
        undefined,
        true,
      );
      if (res.connected) {
        setDbTested(true);
        toast(res.has_existing_db ? 'SQLite 就绪（检测到已有数据表，将自动兼容）' : 'SQLite 数据目录检测通过', 'success');
      }
    } catch (e) {
      setDbTested(false);
      toast((e as Error).message, 'error');
    }
  };

  const handleInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPw) {
      toast('两次输入的密码不一致', 'error');
      return;
    }
    const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((r) => r.test(password)).length;
    if (password.length < 8 || classes < 3) {
      toast('管理员密码至少 8 位且包含大小写字母、数字、特殊字符中的至少 3 类', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      const passwordHash = await hashClientPassword(username, password);
      await apiPost(
        'install.run',
        {
          db_path: dbPath,
          site_title: siteTitle,
          edition,
          username,
          password_hash: passwordHash,
          hash_alg: CLIENT_HASH_ALG,
        },
        undefined,
        true,
      );
      toast('安装成功！请使用管理员账号登录', 'success');
      await refreshSiteInfo();
      navigate('/login', { replace: true });
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div className="card card-pad" style={{ width: '100%', maxWidth: 640 }}>
        <div className="page-head">
          <div>
            <div className="page-title">LCSC 系统初始化安装向导</div>
            <div className="page-sub">步骤 {step} / 3 · 前后端分离部署向导</div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {[1, 2, 3].map((s) => (
              <span key={s} className={`badge ${step === s ? 'badge-blue' : step > s ? 'badge-green' : 'badge-gray'}`}>
                {s === 1 ? '环境检测' : s === 2 ? '数据库' : '站点设置'}
              </span>
            ))}
          </div>
        </div>

        {step === 1 && (
          <div>
            {loadingEnv ? (
              <p>正在检测后端运行环境...</p>
            ) : env ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Server size={16} />
                  <span>PHP 版本：{env.php_version}</span>
                  {env.php_ok ? <CheckCircle2 size={16} color="var(--green)" /> : <XCircle size={16} color="var(--red)" />}
                </div>
                <div>
                  <div className="form-label" style={{ marginBottom: 6 }}>扩展检查</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {env.extensions.map((ext) => (
                      <span key={ext.name} className={`badge ${ext.ok ? 'badge-green' : ext.required ? 'badge-red' : 'badge-yellow'}`}>
                        {ext.name} {ext.ok ? '✓' : ext.required ? '✗ 必需' : '可选'}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="form-label" style={{ marginBottom: 6 }}>可写目录</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {env.directories.map((d) => (
                      <span key={d.path} className={`badge ${d.ok ? 'badge-green' : 'badge-red'}`}>
                        {d.path} {d.ok ? '可写' : '不可写'}
                      </span>
                    ))}
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                  <button className="btn btn-primary" disabled={!env.ok} onClick={() => setStep(2)}>
                    下一步：配置数据库
                  </button>
                </div>
              </div>
            ) : (
              <p style={{ color: 'var(--red)' }}>无法连接后端 API，请检查构建时 .env 中的 VITE_API_BASE_URL</p>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="form-grid">
            <div className="form-field full">
              <label className="form-label">SQLite 数据库文件路径</label>
              <input className="input" value={dbPath} onChange={(e) => setDbPath(e.target.value)} />
              <span style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>
                单容器架构无需外置 MySQL，数据默认保存在挂载卷中的 SQLite 文件。
              </span>
            </div>
            <div className="form-field full" style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
              <button className="btn btn-ghost" onClick={() => setStep(1)}>上一步</button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-ghost" onClick={handleTestDb}>
                  <Database size={14} /> 检查路径
                </button>
                <button className="btn btn-primary" disabled={!dbTested} onClick={() => setStep(3)}>
                  下一步：站点设置
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <form onSubmit={handleInstall} className="form-grid">
            <div className="form-field full">
              <label className="form-label">站点名称</label>
              <input className="input" value={siteTitle} onChange={(e) => setSiteTitle(e.target.value)} required />
            </div>
            <div className="form-field full">
              <label className="form-label">版本形态（安装后锁定）</label>
              <select className="select" value={edition} onChange={(e) => setEdition(e.target.value as 'studio' | 'personal')}>
                <option value="studio">团队版（Studio）— 多用户、成本强制、库存盘点、库位管理</option>
                <option value="personal">个人版（Personal）— 单仓库极简模式</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">管理员用户名（≥3字符）</label>
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} />
            </div>
            <div className="form-field">
              <label className="form-label">管理员密码（≥8位且含3类字符）</label>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
            </div>
            <div className="form-field full">
              <label className="form-label">确认管理员密码</label>
              <input className="input" type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} required />
            </div>
            <div className="form-field full" style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setStep(2)}>上一步</button>
              <button type="submit" className="btn btn-success" disabled={submitting}>
                <ShieldCheck size={15} /> {submitting ? '正在安装...' : '完成安装'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
