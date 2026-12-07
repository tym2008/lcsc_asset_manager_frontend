import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiGet,
  apiPost,
  clearStoredToken,
  getStoredToken,
  registerApiHooks,
  setStoredToken,
} from '../api/client';
import { CLIENT_HASH_ALG, hashClientPassword } from '../utils/crypto';

export interface AuthUser {
  id: number;
  username: string;
  role: 'admin' | 'user';
  parent_id: number | null;
  is_admin: boolean;
  is_primary: boolean;
  must_change_pw: boolean;
  workspace_id: number;
}

export interface SiteInfo {
  installed: boolean;
  app_version: string;
  site_title?: string;
  site_logo?: string;
  theme_default?: string;
  edition?: string;
  edition_name?: string;
  db_error?: string;
}

export interface AuthContextData {
  user: AuthUser;
  permissions: string[];
  edition: {
    key: 'personal' | 'studio';
    name: string;
    locked: boolean;
    is_personal: boolean;
    is_studio: boolean;
  };
  features: Record<string, boolean>;
  site: {
    title: string;
    logo: string;
    theme_default: string;
    session_timeout: number;
    default_low_stock: number;
    parts_show_images: boolean;
    label_template: string;
    label_qr_content: string;
    app_version: string;
  };
  migration_pending: boolean;
  notices: {
    global?: { content: string } | null;
    sub?: { content: string } | null;
  };
}

interface AuthContextValue {
  loading: boolean;
  installed: boolean | null;
  siteInfo: SiteInfo | null;
  context: AuthContextData | null;
  theme: 'light' | 'dark';
  authError: string | null;
  toggleTheme: () => void;
  applyTheme: (t: 'light' | 'dark') => void;
  login: (username: string, password: string, rememberMe: boolean) => Promise<AuthContextData>;
  logout: () => Promise<void>;
  refreshContext: () => Promise<void>;
  refreshSiteInfo: () => Promise<SiteInfo>;
  hasPerm: (perm: string) => boolean;
  hasFeature: (feature: string) => boolean;
  canViewCost: () => boolean;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [installed, setInstalled] = useState<boolean | null>(null);
  const [siteInfo, setSiteInfo] = useState<SiteInfo | null>(null);
  const [context, setContext] = useState<AuthContextData | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('lcsc_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore
    }
    return 'light';
  });

  const applyTheme = useCallback((t: 'light' | 'dark') => {
    setTheme(t);
    document.documentElement.setAttribute('data-theme', t);
    try {
      localStorage.setItem('lcsc_theme', t);
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, applyTheme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const refreshSiteInfo = useCallback(async () => {
    const info = await apiGet<SiteInfo>('auth.site_info', undefined, true);
    setSiteInfo(info);
    setInstalled(info.installed);
    if (info.site_title) {
      document.title = info.site_title;
    }
    try {
      if (!localStorage.getItem('lcsc_theme') && (info.theme_default === 'dark' || info.theme_default === 'light')) {
        applyTheme(info.theme_default);
      }
    } catch {
      // ignore
    }
    return info;
  }, [applyTheme]);

  const refreshContext = useCallback(async () => {
    const me = await apiGet<AuthContextData>('auth.me');
    setContext(me);
    setInstalled(true);
    setAuthError(null);
    if (me.site?.title) {
      document.title = me.site.title;
    }
  }, []);

  useEffect(() => {
    registerApiHooks({
      onUnauthorized: (msg) => {
        clearStoredToken();
        setContext(null);
        setAuthError(msg || '登录已失效，请重新登录');
      },
      onUninstalled: () => {
        clearStoredToken();
        setContext(null);
        setInstalled(false);
      },
      onMigrationPending: () => {
        setContext((prev) => (prev ? { ...prev, migration_pending: true } : prev));
      },
    });
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const info = await refreshSiteInfo();
        if (!alive) return;
        if (info.installed && getStoredToken()) {
          try {
            await refreshContext();
          } catch {
            clearStoredToken();
            setContext(null);
          }
        }
      } catch (e) {
        if (alive) {
          setSiteInfo({ installed: true, app_version: '1.2.0', db_error: (e as Error).message });
          setInstalled(true);
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [refreshSiteInfo, refreshContext]);

  const login = useCallback(async (username: string, password: string, rememberMe: boolean) => {
    const passwordHash = await hashClientPassword(username, password);
    const res = await apiPost<{
      token: string;
      expires_at: number;
      context: AuthContextData;
    }>('auth.login', {
      username,
      password_hash: passwordHash,
      hash_alg: CLIENT_HASH_ALG,
      remember_me: rememberMe ? '1' : '0',
    }, undefined, true);
    setStoredToken(res.token, res.expires_at);
    setContext(res.context);
    setInstalled(true);
    setAuthError(null);
    if (res.context.site?.title) {
      document.title = res.context.site.title;
    }
    return res.context;
  }, []);

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) {
        await apiPost('auth.logout', {}, undefined, true);
      }
    } catch {
      // ignore logout API failure
    } finally {
      clearStoredToken();
      setContext(null);
    }
  }, []);

  const hasPerm = useCallback(
    (perm: string) => {
      if (!context) return false;
      if (context.user.is_admin) return true;
      return context.permissions.includes(perm);
    },
    [context],
  );

  const hasFeature = useCallback(
    (feature: string) => {
      if (!context) return false;
      return Boolean(context.features[feature]);
    },
    [context],
  );

  const canViewCost = useCallback(() => {
    return Boolean(context?.features?.feature_cost_view);
  }, [context]);

  return (
    <AuthContext.Provider
      value={{
        loading,
        installed,
        siteInfo,
        context,
        theme,
        authError,
        toggleTheme,
        applyTheme,
        login,
        logout,
        refreshContext,
        refreshSiteInfo,
        hasPerm,
        hasFeature,
        canViewCost,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
