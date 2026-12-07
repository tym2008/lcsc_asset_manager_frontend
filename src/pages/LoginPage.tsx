import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Eye, EyeOff, Lock, User } from 'lucide-react';
import { API_BASE_URL, apiAssetUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const LoginPage: React.FC = () => {
  const { siteInfo, login, authError, clearAuthError, theme, toggleTheme } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPw, setShowPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    clearAuthError();
    setSubmitting(true);
    try {
      const ctx = await login(username.trim(), password, rememberMe);
      toast(`欢迎回来，${ctx.user.username}！`, 'success');
      if (ctx.migration_pending) {
        navigate('/migration', { replace: true });
      } else if (ctx.user.must_change_pw) {
        navigate('/change-password', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    } catch (err) {
      setError((err as Error).message || '登录失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: 'var(--bg)',
      }}
    >
      <div className="card" style={{ width: '100%', maxWidth: 400, padding: '32px 28px', boxShadow: 'var(--shadow-lg)' }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          {siteInfo?.site_logo ? (
            <img src={apiAssetUrl(siteInfo.site_logo)} alt="logo" style={{ height: 42, marginBottom: 8 }} />
          ) : (
            <div style={{ display: 'inline-flex', padding: 12, borderRadius: 12, background: 'var(--accent-dim)', color: 'var(--accent)', marginBottom: 10 }}>
              <Box size={28} />
            </div>
          )}
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)' }}>
            {siteInfo?.site_title || 'LCSC 硬件资产管理'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>
            Hardware Asset Management · {siteInfo?.edition_name || '前后端分离版'}
          </div>
        </div>

        {(error || authError) && (
          <div
            style={{
              background: 'var(--red-dim)',
              color: 'var(--red)',
              border: '1px solid var(--red)',
              borderRadius: 6,
              padding: '8px 12px',
              fontSize: 12,
              marginBottom: 14,
            }}
          >
            {error || authError}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="form-field">
            <label className="form-label">用户名</label>
            <div style={{ position: 'relative' }}>
              <User size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text3)' }} />
              <input
                className="input"
                style={{ paddingLeft: 32 }}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoFocus
                autoComplete="username"
                placeholder="请输入用户名"
              />
            </div>
          </div>

          <div className="form-field">
            <label className="form-label">密码</label>
            <div style={{ position: 'relative' }}>
              <Lock size={15} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text3)' }} />
              <input
                className="input"
                style={{ paddingLeft: 32, paddingRight: 36 }}
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="请输入密码"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                style={{
                  position: 'absolute',
                  right: 8,
                  top: 7,
                  background: 'none',
                  border: 'none',
                  color: 'var(--text2)',
                  cursor: 'pointer',
                }}
                title={showPw ? '隐藏密码' : '显示密码'}
              >
                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text2)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
            />
            记住登录状态（30天免重新登录）
          </label>

          <button className="btn btn-primary" type="submit" disabled={submitting} style={{ width: '100%', padding: '10px 16px' }}>
            {submitting ? '正在登录...' : '登录'}
          </button>
        </form>

        <div style={{ marginTop: 18, paddingTop: 12, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: 'var(--text3)' }}>
          <span>API: {API_BASE_URL || '同源代理'}</span>
          <button className="btn btn-ghost btn-sm" onClick={toggleTheme}>
            {theme === 'dark' ? '浅色模式' : '深色模式'}
          </button>
        </div>
      </div>
    </div>
  );
};
