import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Bot,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Home,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Monitor,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Ticket,
  UserCheck,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import type { SystemHealthResponse } from '../services/apiClient';
import {
  normalizeRole,
  type AppNotification,
  type Customer,
  type PortalType,
  type SupportTicket,
} from '../types/domain';

interface WorkspaceShellProps {
  portal: PortalType;
  currentRoute: string;
  onNavigate: (route: string) => void;
  health: SystemHealthResponse | null;
  pageTitle: string;
  breadcrumb: string;
  customers?: Customer[];
  tickets?: SupportTicket[];
  notifications: AppNotification[];
  onMarkNotificationRead: (id: string) => Promise<void>;
  children: React.ReactNode;
}

interface NavItem {
  route: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const SUPER_ADMIN_NAV: NavItem[] = [
  { route: '/mainadmin/home', label: 'Platform Overview', icon: LayoutDashboard },
  { route: '/mainadmin/approvals', label: 'Business Approvals', icon: Building2 },
  { route: '/mainadmin/businesses', label: 'Businesses & Customers', icon: Users },
  { route: '/mainadmin/admins', label: 'Platform Admins', icon: UserCheck },
  { route: '/mainadmin/security', label: 'Connections & Security', icon: Activity },
  { route: '/mainadmin/settings', label: 'Platform Settings', icon: Settings },
];

// Strictly the 7 requested Business Owner Dashboard modules
const BUSINESS_NAV: NavItem[] = [
  { route: '/business/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { route: '/business/agent', label: 'AI Support Agent', icon: Bot },
  { route: '/business/inbox', label: 'Customer Inbox', icon: Inbox },
  { route: '/business/tickets', label: 'Support Tickets', icon: Ticket },
  { route: '/business/customers', label: 'Customers', icon: Users },
  { route: '/business/team', label: 'Team Management', icon: UserCheck },
  { route: '/business/settings', label: 'Business Settings', icon: Settings },
];

// Strictly the 5 requested Customer Portal modules
const CUSTOMER_NAV: NavItem[] = [
  { route: '/customer/home', label: 'Home', icon: Home },
  { route: '/customer/chat', label: 'AI Support Chat', icon: Bot },
  { route: '/customer/conversations', label: 'My Conversations', icon: MessageSquare },
  { route: '/customer/tickets', label: 'My Support Tickets', icon: Ticket },
  { route: '/customer/profile', label: 'My Profile', icon: UserCircle },
];

export function formatRoleLabel(role?: string | null): string {
  const norm = normalizeRole(role);
  if (norm === 'super_admin') return 'Super Admin';
  if (norm === 'platform_admin') return 'Platform Admin';
  if (norm === 'business_owner') return 'Business Owner';
  if (norm === 'support_agent') return 'Support Agent';
  return 'Customer';
}

function getInitials(name?: string | null): string {
  const clean = (name || 'U').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function WorkspaceShell({
  portal,
  currentRoute,
  onNavigate,
  health,
  pageTitle,
  breadcrumb,
  customers = [],
  tickets = [],
  notifications,
  onMarkNotificationRead,
  children,
}: WorkspaceShellProps) {
  const { profile, firebaseUser, role, activeBusiness, logout, refreshSession } = useAuth();
  const { theme, resolvedTheme, setTheme } = useTheme();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const themeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLogoError(false);
  }, [activeBusiness?.logoUrl]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (themeRef.current && !themeRef.current.contains(target)) {
        setThemeOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setThemeOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const navItems = useMemo(() => {
    if (portal === 'super_admin') return SUPER_ADMIN_NAV;
    if (portal === 'business') return BUSINESS_NAV;
    return CUSTOMER_NAV;
  }, [portal]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return { customers: [], tickets: [] };
    return {
      customers:
        portal === 'business'
          ? customers
              .filter(
                (c) =>
                  c.fullName.toLowerCase().includes(q) ||
                  c.company.toLowerCase().includes(q) ||
                  c.email.toLowerCase().includes(q)
              )
              .slice(0, 4)
          : [],
      tickets: tickets
        .filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.id.toLowerCase().includes(q) ||
            t.category.toLowerCase().includes(q)
        )
        .slice(0, 5),
    };
  }, [globalQuery, customers, tickets, portal]);

  const hasSearchHits =
    searchResults.customers.length > 0 || searchResults.tickets.length > 0;

  const handleNav = (route: string) => {
    onNavigate(route);
    setMobileOpen(false);
    setSearchOpen(false);
    setNotifOpen(false);
    setGlobalQuery('');
  };

  const isRouteActive = (itemRoute: string) => {
    if (currentRoute === itemRoute) return true;
    if (itemRoute === '/business/customers' && currentRoute.startsWith('/business/customers/')) {
      return true;
    }
    if (itemRoute === '/business/tickets' && currentRoute.startsWith('/business/tickets/')) {
      return true;
    }
    return false;
  };

  const brandName =
    portal === 'business' && activeBusiness?.name
      ? activeBusiness.name
      : 'MemoryDesk AI';

  const workspaceSubtitle =
    portal === 'super_admin'
      ? 'Platform Owner Console'
      : portal === 'business'
      ? 'Business Support Workspace'
      : 'Customer Support Portal';

  const quickCtaRoute =
    portal === 'super_admin'
      ? '/mainadmin/approvals'
      : portal === 'business'
      ? '/business/agent'
      : '/customer/chat';

  const quickCtaLabel =
    portal === 'super_admin'
      ? 'Review Approvals'
      : portal === 'business'
      ? 'Open AI Agent'
      : 'Ask AI Support';

  const profileRoute =
    portal === 'super_admin'
      ? '/mainadmin/settings'
      : portal === 'business'
      ? '/business/settings'
      : '/customer/profile';

  const sidebarContent = (isCollapsed: boolean) => (
    <div className="flex flex-col h-full bg-slate-900 dark:bg-slate-950 text-slate-100 border-r border-slate-800">
      <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => handleNav('/')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded min-w-0"
        >
          {portal === 'business' && activeBusiness?.logoUrl && !logoError ? (
            <img
              src={activeBusiness.logoUrl}
              alt={`${activeBusiness.name} logo`}
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="w-8 h-8 rounded-lg object-cover border border-slate-700 bg-slate-800 shrink-0"
            />
          ) : (
            <span className="w-8 h-8 rounded-lg bg-blue-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
              {getInitials(brandName)}
            </span>
          )}
          {!isCollapsed && (
            <div className="min-w-0">
              <span className="text-sm font-bold tracking-tight text-white font-display block truncate">
                {brandName}
              </span>
              <span className="text-[11px] text-slate-400 block truncate">
                {workspaceSubtitle}
              </span>
            </div>
          )}
        </button>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800 shrink-0 transition-colors"
        >
          {isCollapsed ? (
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation drawer"
          className="lg:hidden p-1.5 text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <nav className="flex-1 px-2.5 py-4 space-y-1 overflow-y-auto" aria-label="Primary Sidebar">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(item.route);
          return (
            <button
              key={item.route}
              type="button"
              title={isCollapsed ? item.label : undefined}
              onClick={() => handleNav(item.route)}
              className={`relative w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${
                active
                  ? 'text-white'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              } ${isCollapsed ? 'justify-center' : ''}`}
            >
              {active && (
                <motion.span
                  layoutId={`nav-active-pill-${portal}`}
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 bg-blue-700 rounded-lg shadow-sm"
                />
              )}
              <Icon className="relative z-10 w-4 h-4 shrink-0" aria-hidden="true" />
              {!isCollapsed && <span className="relative z-10 truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800 space-y-2.5">
        {!isCollapsed && (
          <div className="text-[11px] text-slate-400 space-y-1 px-1">
            <div className="flex items-center justify-between gap-2">
              <span>Hindsight</span>
              <span
                className={`font-medium ${
                  health?.hindsight.healthy ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {health?.hindsight.healthy
                  ? `v${health.hindsight.version || '1.3.2'} Ready`
                  : 'Connecting'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Role</span>
              <span className="text-slate-200 font-medium">{formatRoleLabel(role)}</span>
            </div>
          </div>
        )}

        <div className="pt-2.5 border-t border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleNav(profileRoute)}
            className={`flex items-center gap-2 min-w-0 text-left hover:opacity-90 ${
              isCollapsed ? 'mx-auto' : ''
            }`}
          >
            <span className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 text-xs font-semibold text-white flex items-center justify-center shrink-0">
              {getInitials(profile?.displayName || firebaseUser?.displayName || firebaseUser?.email)}
            </span>
            {!isCollapsed && (
              <div className="min-w-0">
                <p className="text-xs font-medium text-white truncate">
                  {profile?.displayName || firebaseUser?.displayName || 'Account User'}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  {profile?.email || firebaseUser?.email || ''}
                </p>
              </div>
            )}
          </button>
          {!isCollapsed && (
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Sign out"
              title="Sign out"
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 shrink-0 transition-colors"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const themeOptions: Array<{
    mode: ThemeMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { mode: 'light', label: 'Light', icon: Sun },
    { mode: 'dark', label: 'Dark', icon: Moon },
    { mode: 'system', label: 'System', icon: Monitor },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {sidebarContent(collapsed)}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
              onClick={() => setMobileOpen(false)}
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-72 max-w-[85vw] h-full z-10"
            >
              {sidebarContent(false)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-lg border border-slate-200 dark:border-slate-700"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{breadcrumb}</p>
              <h1 className="text-base sm:text-lg font-bold text-slate-950 dark:text-white truncate font-display">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Search */}
            {portal !== 'super_admin' && (
              <div ref={searchRef} className="relative hidden md:block w-60 lg:w-72">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <label htmlFor="global-workspace-search" className="sr-only">
                  Search workspace records
                </label>
                <input
                  id="global-workspace-search"
                  type="search"
                  value={globalQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setGlobalQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder={
                    portal === 'business'
                      ? 'Search customers or tickets...'
                      : 'Search your tickets...'
                  }
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />

                <AnimatePresence>
                  {searchOpen && globalQuery.trim().length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={{ duration: 0.14 }}
                      className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-2 z-40 max-h-80 overflow-y-auto text-xs"
                    >
                      {!hasSearchHits ? (
                        <p className="p-3 text-slate-500 dark:text-slate-400 text-center">
                          No matching records found.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {searchResults.customers.length > 0 && (
                            <div>
                              <p className="px-2 py-1 text-[10px] font-semibold uppercase text-slate-400">
                                Customers
                              </p>
                              {searchResults.customers.map((c) => (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => handleNav(`/business/customers/${c.id}`)}
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                                >
                                  <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                    {c.fullName}
                                  </span>
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    {c.company}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                          {searchResults.tickets.length > 0 && (
                            <div>
                              <p className="px-2 py-1 text-[10px] font-semibold uppercase text-slate-400">
                                Support Tickets
                              </p>
                              {searchResults.tickets.map((t) => (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() =>
                                    handleNav(
                                      portal === 'business'
                                        ? `/business/tickets/${t.id}`
                                        : '/customer/tickets'
                                    )
                                  }
                                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2"
                                >
                                  <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                    {t.title}
                                  </span>
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                                    {t.status}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Theme Mode Switcher (Light / Dark / System) */}
            <div ref={themeRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setThemeOpen((v) => !v);
                  setNotifOpen(false);
                }}
                aria-label="Theme mode"
                aria-expanded={themeOpen}
                title={`Theme: ${theme} (${resolvedTheme})`}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {resolvedTheme === 'dark' ? (
                  <Moon className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Sun className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              <AnimatePresence>
                {themeOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.96 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 mt-2 w-40 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-1.5 z-40"
                  >
                    {themeOptions.map((opt) => {
                      const OptIcon = opt.icon;
                      const active = theme === opt.mode;
                      return (
                        <button
                          key={opt.mode}
                          type="button"
                          onClick={() => {
                            setTheme(opt.mode);
                            setThemeOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-2 text-xs rounded-lg transition-colors ${
                            active
                              ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <OptIcon className="w-3.5 h-3.5" aria-hidden="true" />
                            {opt.label}
                          </span>
                          {active && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setThemeOpen(false);
                }}
                aria-label="Toggle notifications"
                aria-expanded={notifOpen}
                className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.96 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg z-40 overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        Notifications ({unreadCount} unread)
                      </span>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        aria-label="Close notifications"
                        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
                        No notifications yet.
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                        {notifications.slice(0, 12).map((n) => (
                          <li key={n.id}>
                            <button
                              type="button"
                              onClick={() => {
                                if (!n.read) void onMarkNotificationRead(n.id);
                                setNotifOpen(false);
                                if (n.linkRoute) handleNav(n.linkRoute);
                              }}
                              className={`w-full text-left px-4 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors ${
                                n.read ? 'opacity-70' : 'bg-blue-50/40 dark:bg-blue-950/30'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {n.title}
                                </span>
                                <span
                                  className={`text-[10px] font-mono shrink-0 ${
                                    n.severity === 'critical'
                                      ? 'text-red-600 dark:text-red-400'
                                      : n.severity === 'warning'
                                      ? 'text-amber-600 dark:text-amber-400'
                                      : 'text-blue-700 dark:text-blue-400'
                                  }`}
                                >
                                  {n.severity}
                                </span>
                              </div>
                              <p className="mt-1 text-slate-600 dark:text-slate-400 line-clamp-2">
                                {n.body}
                              </p>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => handleNav(quickCtaRoute)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap transition-colors"
            >
              {portal === 'super_admin' && <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />}
              {quickCtaLabel}
            </button>
          </div>
        </header>

        {firebaseUser && !firebaseUser.emailVerified && (
          <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-200">
            <span>
              Your email address is not verified yet. Click the verification link sent to{' '}
              <strong>{firebaseUser.email}</strong> (or sign in with Google) to activate workspace access.
            </span>
            <button
              type="button"
              onClick={() => void refreshSession()}
              className="px-3 py-1.5 font-medium bg-amber-900 text-white rounded-md hover:bg-amber-800 whitespace-nowrap"
            >
              I Verified My Email
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
