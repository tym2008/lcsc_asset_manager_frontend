import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { apiPost } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CLIENT_HASH_ALG, hashClientPassword } from '../utils/crypto';

export const ChangePasswordPage: React.FC = () => {
  const { context, refreshContext } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [saving, setSaving] = useState(false);

  const strengthClasses = [
    /[a-z]/.test(newPw),
    /[A-Z]/.test(newPw),
    /[0-9]/.test(newPw),
    /[^a-zA-Z0-9]/.test(newPw),
  ].filter(Boolean).length;
  const isStrong = newPw.length >= 8 && strengthClasses >= 3;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw !== confirmPw) {
      toast('两次输入的新密码不一致', 'error');
      return;
    }
    if (!isStrong) {
      toast('新密码至少 8 位且包含大小写字母、数字、特殊字符中的至少 3 种', 'warning');
      return;
    }
    setSaving(true);
    try {
      const uname = context?.user.username || '';
      const [oldHash, newHash] = await Promise.all([
        hashClientPassword(uname, oldPw),
        hashClientPassword(uname, newPw),
      ]);
      await apiPost('account.change_password', {
        old_password_hash: oldHash,
        new_password_hash: newHash,
        confirm_hash: newHash,
        hash_alg: CLIENT_HASH_ALG,
      });
      toast('密码已更新', 'success');
      await refreshContext();
      navigate('/');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: 460, margin: '24px auto' }}>
      <div className="card card-pad">
        <div className="page-head">
          <div>
            <div className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <KeyRound size={18} /> 修改密码
            </div>
            <div className="page-sub">
              当前账号：{context?.user.username}
              {context?.user.must_change_pw ? '（首次登录需修改初始密码）' : ''}
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-field">
            <label className="form-label">当前密码</label>
            <input className="input" type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} required />
          </div>
          <div className="form-field">
            <label className="form-label">新密码</label>
            <input className="input" type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} required />
            <div style={{ fontSize: 11, color: isStrong ? 'var(--green)' : 'var(--text2)' }}>
              要求：至少 8 位，包含大小写字母、数字、特殊符号中的 3 类（当前满足 {strengthClasses} 类）
            </div>
          </div>
          <div className="form-field">
            <label className="form-label">确认新密码</label>
            <input className="input" type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} required />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
            <button type="button" className="btn btn-ghost" onClick={() => navigate(-1)}>
              返回
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? '保存中...' : '确认修改'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
