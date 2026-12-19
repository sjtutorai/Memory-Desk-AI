import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { Mail, RefreshCw } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { WorkspaceShell } from './components/WorkspaceShell';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AuthPages, BusinessApprovalGate, type AuthScreenMode } from './pages/AuthPages';
import { CustomerPortalPages } from './pages/CustomerPortalPages';
import { CustomerProfilePage } from './pages/CustomerProfilePage';
import { CustomersPage } from './pages/CustomersPage';
import { DashboardPage } from './pages/DashboardPage';
import { InboxPage } from './pages/InboxPage';
import { LandingPage } from './pages/LandingPage';
import { SettingsPage } from './pages/SettingsPage';
import { SuperAdminPages } from './pages/SuperAdminPages';
import { SupportChatPage } from './pages/SupportChatPage';
import { TeamManagementPage } from './pages/TeamManagementPage';
import { TicketDetailPage } from './pages/TicketDetailPage';
import { TicketsPage } from './pages/TicketsPage';
import { fetchSystemHealth, type SystemHealthResponse } from './services/apiClient';
import {
  getBusinessSettings,
  getPlatformSettings,
  listAllBusinesses,
  listAllCustomersForAdmin,
  listAllTicketsForAdmin,
  listAllUsers,
  listApprovedBusinesses,
  listBusinessAIActivityLogs,
  listBusinessAuditLogs,
  listBusinessCustomers,
  listBusinessTeamMembers,
  listCustomerConnections,
  listCustomerOwnRecords,
  listNotifications,
  listPlatformAdmins,
  listPlatformAuditLogs,
  markNotificationRead,
  subscribeBusinessConversations,
  subscribeBusinessTickets,
  subscribeCustomerConversations,
  subscribeCustomerTickets,
} from './services/firestoreService';
import type {
  AIActivityLog,
  AppNotification,
  AuditLog,
  Business,
  BusinessMembership,
  BusinessSettings,
  Conversation,
  Customer,
  CustomerConnection,
  PlatformAdmin,
  PlatformSettings,
  SupportTicket,
  UserProfile,
} from './types/domain';

function normalizeFullPath(rawPath: string): string {
  const [pathOnly, search] = rawPath.split('?');
  const cleaned = pathOnly.length > 1 ? pathOnly.replace(/\/+$/, '') : pathOnly;
  let target = cleaned || '/';
  if (target === '/login') target = '/customer/login';
  else if (target === '/register') target = '/customer/register';
  else if (target === '/demo' || target === '/demo-live') target = '/';
  else if (target === '/mainadmin' || target === '/admin' || target === '/admin/login') {
    target = '/mainadmin/login';
  } else if (target === '/admin/overview') {
    target = '/mainadmin/home';
  } else if (target.startsWith('/admin/')) {
    target = target.replace(/^\/admin\//, '/mainadmin/');
  }
  return search ? `${target}?${search}` : target;
}

const PUBLIC_AUTH_ROUTES: Record<string, AuthScreenMode> = {
  '/mainadmin/login': 'admin-login',
  '/business/login': 'business-login',
  '/business/register': 'business-register',
  '/customer/login': 'customer-login',
  '/customer/register': 'customer-register',
  '/forgot-password': 'forgot',
};

const SUPER_ADMIN_ROUTES = new Set([
  '/mainadmin/home',
  '/mainadmin/approvals',
  '/mainadmin/businesses',
  '/mainadmin/admins',
  '/mainadmin/security',
  '/mainadmin/settings',
]);

const BUSINESS_ROUTES = new Set([
  '/business/dashboard',
  '/business/agent',
  '/business/inbox',
  '/business/tickets',
  '/business/customers',
  '/business/team',
  '/business/settings',
]);

const CUSTOMER_ROUTES = new Set([
  '/customer/home',
  '/customer/chat',
  '/customer/conversations',
  '/customer/tickets',
  '/customer/profile',
]);

function getBusinessPageMeta(pathOnly: string): { title: string; breadcrumb: string } {
  if (pathOnly === '/business/dashboard') {
    return { title: 'Dashboard', breadcrumb: 'Business Workspace / Dashboard' };
  }
  if (pathOnly === '/business/agent') {
    return { title: 'AI Support Agent', breadcrumb: 'Business Workspace / AI Support Agent' };
  }
  if (pathOnly === '/business/inbox') {
    return { title: 'Customer Inbox', breadcrumb: 'Business Workspace / Customer Inbox' };
  }
  if (pathOnly === '/business/tickets') {
    return { title: 'Support Tickets', breadcrumb: 'Business Workspace / Support Tickets' };
  }
  if (pathOnly.startsWith('/business/tickets/')) {
    return { title: 'Ticket Details', breadcrumb: 'Business Workspace / Support Tickets / Details' };
  }
  if (pathOnly === '/business/customers') {
    return { title: 'Customers', breadcrumb: 'Business Workspace / Customers' };
  }
  if (pathOnly.startsWith('/business/customers/')) {
    return { title: 'Customer Profile', breadcrumb: 'Business Workspace / Customers / Profile' };
  }
  if (pathOnly === '/business/team') {
    return { title: 'Team Management', breadcrumb: 'Business Workspace / Team Management' };
  }
  return { title: 'Business Settings', breadcrumb: 'Business Workspace / Business Settings' };
}

function getSuperAdminPageMeta(pathOnly: string): { title: string; breadcrumb: string } {
  if (pathOnly === '/mainadmin/approvals') {
    return { title: 'Business Approvals', breadcrumb: 'Main Admin / Business Approvals' };
  }
  if (pathOnly === '/mainadmin/businesses') {
    return { title: 'Businesses & Customers', breadcrumb: 'Main Admin / Businesses & Customers' };
  }
  if (pathOnly === '/mainadmin/admins') {
    return { title: 'Platform Admins', breadcrumb: 'Main Admin / Platform Admins' };
  }
  if (pathOnly === '/mainadmin/security') {
    return { title: 'Connections & Security', breadcrumb: 'Main Admin / Connections & Security' };
  }
  if (pathOnly === '/mainadmin/settings') {
    return { title: 'Platform Settings', breadcrumb: 'Main Admin / Platform Settings' };
  }
  return { title: 'Platform Overview', breadcrumb: 'Main Admin / Home' };
}

function getCustomerPageMeta(pathOnly: string): { title: string; breadcrumb: string } {
  if (pathOnly === '/customer/chat') {
    return { title: 'AI Support Chat', breadcrumb: 'Customer Portal / AI Support Chat' };
  }
  if (pathOnly === '/customer/conversations') {
    return { title: 'My Conversations', breadcrumb: 'Customer Portal / My Conversations' };
  }
  if (pathOnly === '/customer/tickets') {
    return { title: 'My Support Tickets', breadcrumb: 'Customer Portal / My Support Tickets' };
  }
  if (pathOnly === '/customer/profile') {
    return { title: 'My Profile', breadcrumb: 'Customer Portal / My Profile' };
  }
  return { title: 'Customer Home', breadcrumb: 'Customer Portal / Home' };
}

function AppRouter() {
  const { authReady, firebaseUser, portalType, activeBusiness, logout, refreshSession } = useAuth();

  const [fullRoute, setFullRoute] = useState<string>(() =>
    normalizeFullPath(`${window.location.pathname}${window.location.search}`)
  );
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  // Shared Notifications
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // Super Admin Data
  const [allBusinesses, setAllBusinesses] = useState<Business[]>([]);
  const [platformAdmins, setPlatformAdmins] = useState<PlatformAdmin[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [adminCustomers, setAdminCustomers] = useState<Customer[]>([]);
  const [adminTickets, setAdminTickets] = useState<SupportTicket[]>([]);
  const [platformAuditLogs, setPlatformAuditLogs] = useState<AuditLog[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings | null>(null);

  // Business Data
  const [bizCustomers, setBizCustomers] = useState<Customer[]>([]);
  const [bizConversations, setBizConversations] = useState<Conversation[]>([]);
  const [bizTickets, setBizTickets] = useState<SupportTicket[]>([]);
  const [bizTeamMembers, setBizTeamMembers] = useState<BusinessMembership[]>([]);
  const [bizAiLogs, setBizAiLogs] = useState<AIActivityLog[]>([]);
  const [bizAuditLogs, setBizAuditLogs] = useState<AuditLog[]>([]);
  const [bizSettings, setBizSettings] = useState<BusinessSettings | null>(null);

  // Customer Portal Data
  const [custConnections, setCustConnections] = useState<CustomerConnection[]>([]);
  const [approvedBusinesses, setApprovedBusinesses] = useState<Business[]>([]);
  const [custRecords, setCustRecords] = useState<Customer[]>([]);
  const [custConversations, setCustConversations] = useState<Conversation[]>([]);
  const [custTickets, setCustTickets] = useState<SupportTicket[]>([]);

  const navigate = useCallback((nextPath: string) => {
    const normalized = normalizeFullPath(nextPath);
    if (`${window.location.pathname}${window.location.search}` !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setFullRoute(normalized);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setFullRoute(normalizeFullPath(`${window.location.pathname}${window.location.search}`));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const h = await fetchSystemHealth();
      setHealth(h);
    } catch {
      // ignore transient startup polling error
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    const timer = window.setInterval(() => {
      void refreshHealth();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [refreshHealth]);

  const loadPortalData = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    setLoadingData(true);
    try {
      if (portalType === 'super_admin') {
        const [bizList, adminsList, usersList, custList, tktList, logsList, pSettings, notifs] =
          await Promise.all([
            listAllBusinesses().catch(() => []),
            listPlatformAdmins().catch(() => []),
            listAllUsers().catch(() => []),
            listAllCustomersForAdmin().catch(() => []),
            listAllTicketsForAdmin().catch(() => []),
            listPlatformAuditLogs().catch(() => []),
            getPlatformSettings().catch(() => null),
            listNotifications(firebaseUser.uid).catch(() => []),
          ]);
        setAllBusinesses(bizList);
        setPlatformAdmins(adminsList);
        setAllUsers(usersList);
        setAdminCustomers(custList);
        setAdminTickets(tktList);
        setPlatformAuditLogs(logsList);
        setPlatformSettings(pSettings);
        setNotifications(notifs);
      } else if (portalType === 'business' && activeBusiness?.status === 'approved') {
        const [custList, teamList, aiLogs, audits, settingsDoc, notifs] = await Promise.all([
          listBusinessCustomers(activeBusiness.id).catch(() => []),
          listBusinessTeamMembers(activeBusiness.id).catch(() => []),
          listBusinessAIActivityLogs(activeBusiness.id).catch(() => []),
          listBusinessAuditLogs(activeBusiness.id).catch(() => []),
          getBusinessSettings(activeBusiness.id).catch(() => null),
          listNotifications(firebaseUser.uid, activeBusiness.id).catch(() => []),
        ]);
        setBizCustomers(custList);
        setBizTeamMembers(teamList);
        setBizAiLogs(aiLogs);
        setBizAuditLogs(audits);
        setBizSettings(settingsDoc);
        setNotifications(notifs);
      } else if (portalType === 'customer') {
        const [conns, approved, ownCusts, notifs] = await Promise.all([
          listCustomerConnections(firebaseUser.uid).catch(() => []),
          listApprovedBusinesses().catch(() => []),
          listCustomerOwnRecords(firebaseUser.uid).catch(() => []),
          listNotifications(firebaseUser.uid).catch(() => []),
        ]);
        setCustConnections(conns);
        setApprovedBusinesses(approved);
        setCustRecords(ownCusts);
        setNotifications(notifs);
      }
    } finally {
      setLoadingData(false);
    }
  }, [firebaseUser, portalType, activeBusiness]);

  useEffect(() => {
    void loadPortalData();
  }, [loadPortalData]);

  // Real-time Firestore subscriptions for Business & Customer portals
  useEffect(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;

    if (portalType === 'business' && activeBusiness?.status === 'approved') {
      const unsubConvs = subscribeBusinessConversations(activeBusiness.id, setBizConversations);
      const unsubTickets = subscribeBusinessTickets(activeBusiness.id, setBizTickets);
      return () => {
        unsubConvs();
        unsubTickets();
      };
    }

    if (portalType === 'customer') {
      const unsubConvs = subscribeCustomerConversations(firebaseUser.uid, setCustConversations);
      const unsubTickets = subscribeCustomerTickets(firebaseUser.uid, setCustTickets);
      return () => {
        unsubConvs();
        unsubTickets();
      };
    }

    return undefined;
  }, [firebaseUser, portalType, activeBusiness]);

  const handleMarkNotificationRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    await markNotificationRead(id).catch(() => {});
  };

  const [pathOnly, searchStr] = useMemo(() => {
    const [p, s] = fullRoute.split('?');
    return [p || '/', s || ''];
  }, [fullRoute]);

  const searchParams = useMemo(() => new URLSearchParams(searchStr), [searchStr]);

  // Auto-redirect authenticated users hitting public auth screens to their active portal
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    if (pathOnly in PUBLIC_AUTH_ROUTES) {
      if (portalType === 'super_admin') navigate('/mainadmin/home');
      else if (portalType === 'business') navigate('/business/dashboard');
      else navigate('/customer/home');
    }
  }, [authReady, firebaseUser, pathOnly, portalType, navigate]);

  // Landing Page
  if (pathOnly === '/') {
    return (
      <LandingPage
        onNavigate={navigate}
        isAuthenticated={Boolean(firebaseUser)}
        activePortal={portalType}
        health={health}
      />
    );
  }

  // Public Auth Pages
  if (pathOnly in PUBLIC_AUTH_ROUTES) {
    return <AuthPages mode={PUBLIC_AUTH_ROUTES[pathOnly]} onNavigate={navigate} />;
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Initializing MemoryDesk AI session...
        </div>
      </div>
    );
  }

  // Unauthenticated redirect to portal-specific login
  if (!firebaseUser) {
    if (pathOnly.startsWith('/mainadmin') || pathOnly.startsWith('/admin')) {
      return <AuthPages mode="admin-login" onNavigate={navigate} />;
    }
    if (pathOnly.startsWith('/business')) {
      return <AuthPages mode="business-login" onNavigate={navigate} />;
    }
    return <AuthPages mode="customer-login" onNavigate={navigate} />;
  }

  // Portal 1: Super Admin (/mainadmin/*)
  if (portalType === 'super_admin') {
    const activeRoute = SUPER_ADMIN_ROUTES.has(pathOnly) ? pathOnly : '/mainadmin/home';
    const meta = getSuperAdminPageMeta(activeRoute);
    return (
      <WorkspaceShell
        portal="super_admin"
        currentRoute={activeRoute}
        onNavigate={navigate}
        health={health}
        pageTitle={meta.title}
        breadcrumb={meta.breadcrumb}
        notifications={notifications}
        onMarkNotificationRead={handleMarkNotificationRead}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeRoute}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
          >
            <SuperAdminPages
              route={activeRoute}
              businesses={allBusinesses}
              platformAdmins={platformAdmins}
              allUsers={allUsers}
              allCustomers={adminCustomers}
              allTickets={adminTickets}
              auditLogs={platformAuditLogs}
              platformSettings={platformSettings}
              health={health}
              loading={loadingData}
              onRefresh={loadPortalData}
              onNavigate={navigate}
            />
          </motion.div>
        </AnimatePresence>
      </WorkspaceShell>
    );
  }

  // Portal 2: Business Owner & Support Agent
  if (portalType === 'business') {
    if (!firebaseUser.emailVerified || !activeBusiness || activeBusiness.status !== 'approved') {
      return <BusinessApprovalGate business={activeBusiness} onNavigate={navigate} />;
    }

    const isCustomerDetail = pathOnly.startsWith('/business/customers/');
    const isTicketDetail = pathOnly.startsWith('/business/tickets/');
    const activeRoute =
      BUSINESS_ROUTES.has(pathOnly) || isCustomerDetail || isTicketDetail
        ? pathOnly
        : '/business/dashboard';

    const meta = getBusinessPageMeta(activeRoute);

    return (
      <WorkspaceShell
        portal="business"
        currentRoute={activeRoute}
        onNavigate={navigate}
        health={health}
        pageTitle={meta.title}
        breadcrumb={meta.breadcrumb}
        customers={bizCustomers}
        tickets={bizTickets}
        notifications={notifications}
        onMarkNotificationRead={handleMarkNotificationRead}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeRoute}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
          >
            {activeRoute === '/business/dashboard' && (
              <DashboardPage
                customers={bizCustomers}
                conversations={bizConversations}
                tickets={bizTickets}
                aiActivityLogs={bizAiLogs}
                teamMembers={bizTeamMembers}
                loading={loadingData}
                health={health}
                onNavigate={navigate}
              />
            )}

            {activeRoute === '/business/agent' && (
              <SupportChatPage
                customers={bizCustomers}
                conversations={bizConversations}
                initialCustomerId={searchParams.get('customer') || undefined}
                initialConversationId={searchParams.get('conv') || undefined}
                onRefresh={loadPortalData}
                onNavigate={navigate}
              />
            )}

            {activeRoute === '/business/inbox' && (
              <InboxPage
                customers={bizCustomers}
                conversations={bizConversations}
                teamMembers={bizTeamMembers}
                loading={loadingData}
                onRefresh={loadPortalData}
                onNavigate={navigate}
              />
            )}

            {activeRoute === '/business/tickets' && (
              <TicketsPage
                customers={bizCustomers}
                tickets={bizTickets}
                teamMembers={bizTeamMembers}
                loading={loadingData}
                onRefresh={loadPortalData}
                onNavigate={navigate}
              />
            )}

            {isTicketDetail && (
              <TicketDetailPage
                ticketId={activeRoute.replace('/business/tickets/', '')}
                tickets={bizTickets}
                customers={bizCustomers}
                teamMembers={bizTeamMembers}
                onRefresh={loadPortalData}
                onNavigate={navigate}
              />
            )}

            {activeRoute === '/business/customers' && (
              <CustomersPage
                customers={bizCustomers}
                loading={loadingData}
                onRefresh={loadPortalData}
                onNavigate={navigate}
              />
            )}

            {isCustomerDetail && (
              <CustomerProfilePage
                customerId={activeRoute.replace('/business/customers/', '')}
                customers={bizCustomers}
                conversations={bizConversations}
                tickets={bizTickets}
                onRefresh={loadPortalData}
                onNavigate={navigate}
              />
            )}

            {activeRoute === '/business/team' && (
              <TeamManagementPage
                teamMembers={bizTeamMembers}
                loading={loadingData}
                onRefresh={loadPortalData}
              />
            )}

            {activeRoute === '/business/settings' && (
              <SettingsPage
                settings={bizSettings}
                auditLogs={bizAuditLogs}
                onRefresh={loadPortalData}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </WorkspaceShell>
    );
  }

  // Portal 3: Customer
  if (!firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen hero-ambient-glow flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-5 shadow-sm">
          <div className="w-11 h-11 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center">
            <Mail className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-950 dark:text-white font-display">
              Verify your email to enter the Customer Portal
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              We sent a verification link to <strong>{firebaseUser.email}</strong>. Click the link
              in your inbox, then refresh below.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void refreshSession()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              I Verified My Email
            </button>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/'))}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeCustomerRoute = CUSTOMER_ROUTES.has(pathOnly) ? pathOnly : '/customer/home';
  const customerMeta = getCustomerPageMeta(activeCustomerRoute);

  return (
    <WorkspaceShell
      portal="customer"
      currentRoute={activeCustomerRoute}
      onNavigate={navigate}
      health={health}
      pageTitle={customerMeta.title}
      breadcrumb={customerMeta.breadcrumb}
      tickets={custTickets}
      notifications={notifications}
      onMarkNotificationRead={handleMarkNotificationRead}
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={activeCustomerRoute}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
        >
          <CustomerPortalPages
            route={activeCustomerRoute}
            connections={custConnections}
            approvedBusinesses={approvedBusinesses}
            customerRecords={custRecords}
            conversations={custConversations}
            tickets={custTickets}
            loading={loadingData}
            onRefresh={loadPortalData}
            onNavigate={navigate}
          />
        </motion.div>
      </AnimatePresence>
    </WorkspaceShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <AppRouter />
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </MotionConfig>
    </ErrorBoundary>
  );
}
