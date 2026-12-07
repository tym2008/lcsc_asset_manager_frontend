import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Archive,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Database,
  Download,
  FileSearch,
  Home,
  KeyRound,
  Layers,
  List,
  LogOut,
  MapPin,
  Menu,
  Monitor,
  Moon,
  PieChart,
  QrCode,
  Settings,
  Sun,
  Tags,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiAssetUrl } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface NavItem {
  key: string;
  label: string;
  path: string;
  icon: React.ReactNode;
  show: boolean;
}

interface OpenTab {
  path: string;
  title: string;
  fixed?: boolean;
}

export const StudioLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { context, theme, toggleTheme, logout, hasPerm, hasFeature, canViewCost } = useAuth();
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('lcsc_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState<boolean>(() => location.pathname.startsWith('/admin'));
  const [tabs, setTabs] = useState<OpenTab[]>([{ path: '/', title: '工作台', fixed: true }]);

  const isPrimary = Boolean(context?.user.is_primary);

  const navGroups = useMemo(() => {
    const groups: Array<{ title: string; isToggle?: boolean; items: NavItem[] }> = [
      {
        title: '物料库',
        items: [
          { key: 'parts', label: '物料列表', path: '/parts', icon: <Box size={16} />, show: hasFeature('parts') },
          { key: 'categories', label: '分类管理', path: '/categories', icon: <Tags size={16} />, show: hasFeature('categories') },
          { key: 'locations', label: '库位管理', path: '/locations', icon: <MapPin size={16} />, show: hasFeature('location_manage') },
        ],
      },
      {
        title: '库存管理',
        items: [
          { key: 'scan', label: '出入库管理', path: '/scan', icon: <QrCode size={16} />, show: hasFeature('scan') && hasPerm('can_scan') },
          { key: 'stock', label: '流水中心', path: '/stock', icon: <List size={16} />, show: hasFeature('manual_stock') },
          { key: 'stale', label: '呆滞物料', path: '/stale', icon: <Archive size={16} />, show: hasFeature('warning_low_stock') },
          { key: 'checklist', label: '库存盘点', path: '/checklist', icon: <ClipboardCheck size={16} />, show: hasFeature('checklist') && hasPerm('can_edit') },
        ],
      },
      {
        title: '项目 BOM',
        items: [
          { key: 'bom', label: 'BOM 项目', path: '/bom', icon: <Layers size={16} />, show: hasFeature('bom_basic') && hasPerm('can_export') },
        ],
      },
      {
        title: '数据中心',
        items: [
          { key: 'import', label: '导入中心', path: '/import', icon: <Upload size={16} />, show: hasFeature('import') && hasPerm('can_import') },
          { key: 'export', label: '导出中心', path: '/export', icon: <Download size={16} />, show: hasFeature('export_simple') },
          { key: 'assets', label: '资产总览', path: '/assets', icon: <PieChart size={16} />, show: hasFeature('feature_asset_stats') && canViewCost() },
          { key: 'data_health', label: '数据质量', path: '/data-health', icon: <Activity size={16} />, show: hasFeature('parts') },
          { key: 'pending', label: '待处理中心', path: '/pending', icon: <FileSearch size={16} />, show: hasFeature('parts') },
        ],
      },
    ];

    if (isPrimary) {
      groups.push({
        title: '系统设置',
        isToggle: true,
        items: [
          { key: 'admin-settings', label: '网站设置', path: '/admin?tab=settings', icon: <Settings size={15} />, show: true },
          { key: 'admin-platforms', label: '平台管理', path: '/admin?tab=platforms', icon: <QrCode size={15} />, show: true },
          { key: 'admin-users', label: '用户管理', path: '/admin?tab=users', icon: <Users size={15} />, show: hasFeature('multi_user') },
          { key: 'admin-monitor', label: '系统监控', path: '/admin?tab=monitor', icon: <Monitor size={15} />, show: hasFeature('multi_user') },
          { key: 'admin-backup', label: '数据备份', path: '/admin?tab=backup', icon: <Database size={15} />, show: true },
          { key: 'admin-trace', label: '溯源日志', path: '/admin?tab=trace', icon: <FileSearch size={15} />, show: hasFeature('feature_log_view') },
        ],
      });
    }

    return groups
      .map((g) => ({ ...g, items: g.items.filter((i) => i.show) }))
      .filter((g) => g.items.length > 0);
  }, [isPrimary, hasFeature, hasPerm, canViewCost]);

  const allItems = useMemo(() => {
    const flat: NavItem[] = [
      { key: 'home', label: '工作台', path: '/', icon: <Home size={16} />, show: true },
      { key: 'pw', label: '修改密码', path: '/change-password', icon: <KeyRound size={16} />, show: true },
      { key: 'print', label: '标签打印', path: '/print', icon: <QrCode size={16} />, show: true },
    ];
    navGroups.forEach((g) => flat.push(...g.items));
    return flat;
  }, [navGroups]);

  const currentFull = location.pathname + location.search;

  // Sync active route into tab list
  useEffect(() => {
    if (location.pathname.startsWith('/admin')) {
      setAdminOpen(true);
    }
    const matched = allItems.find((i) => {
      if (i.path.includes('?')) return currentFull === i.path;
      return location.pathname === i.path;
    });
    const title = matched?.label || (location.pathname === '/admin' ? '网站设置' : '页面');
    const tabPath = location.pathname === '/admin' && !location.search ? '/admin?tab=settings' : currentFull;

    setTabs((prev) => {
      if (prev.some((t) => t.path === tabPath)) return prev;
      return [...prev, { path: tabPath, title }];
    });
  }, [location.pathname, location.search, currentFull, allItems]);

  // Idle timeout warning
  useEffect(() => {
    const timeoutSec = Math.max(300, context?.site?.session_timeout || 1800);
    let timer: number | undefined;
    const reset = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        toast('长时间未操作，请确认会话状态或重新登录', 'warning');
      }, Math.max(60, Math.floor(timeoutSec * 0.9)) * 1000);
    };
    const events = ['mousemove', 'keydown', 'click', 'touchstart'];
    events.forEach((ev) => document.addEventListener(ev, reset, { passive: true }));
    reset();
    return () => {
      if (timer) window.clearTimeout(timer);
      events.forEach((ev) => document.removeEventListener(ev, reset));
    };
  }, [context?.site?.session_timeout, toast]);

  const toggleCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem('lcsc_sidebar_collapsed', next ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const closeTab = (path: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const idx = tabs.findIndex((t) => t.path === path);
    if (idx < 0 || tabs[idx].fixed) return;
    const nextTabs = tabs.filter((t) => t.path !== path);
    setTabs(nextTabs);
    if (currentFull === path || (location.pathname === '/admin' && !location.search && path === '/admin?tab=settings')) {
      const target = nextTabs[Math.max(0, idx - 1)] || nextTabs[0];
      navigate(target.path);
    }
  };

  const handleNav = (path: string) => {
    setMobileOpen(false);
    navigate(path);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const activeTabPath = location.pathname === '/admin' && !location.search ? '/admin?tab=settings' : currentFull;

  return (
    <div className="studio-shell">
      {mobileOpen && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 350 }}
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside className={`studio-sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="studio-brand" title={context?.site.title}>
          {context?.site.logo ? (
            <img src={apiAssetUrl(context.site.logo)} alt="logo" />
          ) : (
            <Box size={20} />
          )}
          <span>{context?.site.title || 'LCSC 资产管理'}</span>
        </div>

        <nav className="studio-nav">
          <div
            className={`studio-nav-item ${location.pathname === '/' ? 'active' : ''}`}
            onClick={() => handleNav('/')}
            title="工作台"
          >
            <Home size={16} />
            <span>工作台</span>
          </div>

          {navGroups.map((group) => {
            const isOpen = !group.isToggle || adminOpen || collapsed;
            return (
              <React.Fragment key={group.title}>
                <div
                  className="studio-nav-group"
                  style={group.isToggle ? { cursor: 'pointer' } : undefined}
                  onClick={group.isToggle ? () => setAdminOpen((v) => !v) : undefined}
                >
                  <span>{group.title}</span>
                  {group.isToggle && (
                    <ChevronDown
                      size={13}
                      style={{ transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)', transition: 'transform .15s' }}
                    />
                  )}
                </div>
                {isOpen &&
                  group.items.map((item) => {
                    const isActive = item.path.includes('?')
                      ? activeTabPath === item.path
                      : location.pathname === item.path;
                    return (
                      <div
                        key={item.key}
                        className={`studio-nav-item ${isActive ? 'active' : ''}`}
                        onClick={() => handleNav(item.path)}
                        title={item.label}
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </div>
                    );
                  })}
              </React.Fragment>
            );
          })}
        </nav>

        <div className="studio-sidebar-foot">
          <button className="btn btn-ghost btn-sm" onClick={toggleCollapse} title="收起/展开侧边栏">
            {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={toggleTheme} title="切换明暗主题">
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => handleNav('/change-password')} title="修改密码">
            <KeyRound size={14} />
          </button>
          <button className="btn btn-danger btn-sm" onClick={handleLogout} title="退出登录">
            <LogOut size={14} />
          </button>
        </div>
      </aside>

      <div className="studio-main">
        <header className="studio-topbar no-print">
          <button className="btn btn-ghost btn-sm mobile-menu-btn" onClick={() => setMobileOpen(true)}>
            <Menu size={16} />
          </button>

          <div className="studio-tabbar">
            {tabs.map((tab) => {
              const isAct = activeTabPath === tab.path;
              return (
                <div
                  key={tab.path}
                  className={`studio-tab ${isAct ? 'active' : ''}`}
                  onClick={() => navigate(tab.path)}
                >
                  <span>{tab.title}</span>
                  {!tab.fixed && (
                    <X
                      size={12}
                      style={{ opacity: 0.7 }}
                      onClick={(e) => closeTab(tab.path, e)}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            <span className="badge badge-blue">{context?.edition.name}</span>
            <span style={{ fontSize: 12, color: 'var(--text2)' }}>
              {context?.user.username}
            </span>
          </div>
        </header>

        <main className="studio-content">{children}</main>
      </div>

      {/* Mobile bottom tabbar */}
      <nav className="mobile-nav no-print">
        <div className={`mobile-nav-item ${location.pathname === '/' ? 'active' : ''}`} onClick={() => handleNav('/')}>
          <Home size={18} />
          <span>工作台</span>
        </div>
        {hasFeature('scan') && hasPerm('can_scan') && (
          <div className={`mobile-nav-item ${location.pathname === '/scan' ? 'active' : ''}`} onClick={() => handleNav('/scan')}>
            <QrCode size={18} />
            <span>扫码</span>
          </div>
        )}
        <div className={`mobile-nav-item ${location.pathname === '/parts' ? 'active' : ''}`} onClick={() => handleNav('/parts')}>
          <Box size={18} />
          <span>物料</span>
        </div>
        <div className={`mobile-nav-item ${location.pathname === '/stock' ? 'active' : ''}`} onClick={() => handleNav('/stock')}>
          <List size={18} />
          <span>流水</span>
        </div>
      </nav>
    </div>
  );
};
