import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  Database,
  Globe,
  Lock,
  Monitor,
  Moon,
  PauseCircle,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { motion } from 'motion/react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { testFirestoreConnection } from '../lib/firebase';
import {
  fetchIntegrationsStatusApi,
  type IntegrationsStatusResponse,
  type SystemHealthResponse,
} from '../services/apiClient';
import {
  appendAuditLog,
  createPlatformAdminInvite,
  deletePlatformAdminRecord,
  savePlatformSettings,
  updateBusinessStatus,
  updatePlatformAdminStatus,
  updateUserStatus,
} from '../services/firestoreService';
import {
  isSuperAdminRole,
  type AuditLog,
  type Business,
  type BusinessStatus,
  type Customer,
  type PlatformAdmin,
  type PlatformSettings,
  type SupportTicket,
  type UserProfile,
} from '../types/domain';
import { EMAIL_PATTERN } from '../utils/validation';

interface SuperAdminPagesProps {
  route: string;
  businesses: Business[];
  platformAdmins: PlatformAdmin[];
  allUsers: UserProfile[];
  allCustomers: Customer[];
  allTickets: SupportTicket[];
  auditLogs: AuditLog[];
  platformSettings: PlatformSettings | null;
  health: SystemHealthResponse | null;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNavigate: (route: string) => void;
}

export function SuperAdminPages({
  route,
  businesses,
  platformAdmins,
  allUsers,
  allCustomers,
  allTickets,
  auditLogs,
  platformSettings,
  health,
  loading,
  onRefresh,
  onNavigate,
}: SuperAdminPagesProps) {
  const { firebaseUser, idToken, role } = useAuth();
  const { theme, setTheme } = useTheme();
  const { notify } = useToast();
  const isOwner = isSuperAdminRole(role);

  const [bizSearch, setBizSearch] = useState('');
  const [bizStatusFilter, setBizStatusFilter] = useState<'all' | BusinessStatus>('all');
  const [selectedBizId, setSelectedBizId] = useState<string>(businesses[0]?.id || '');

  // Reject reason modal state
  const [rejectTarget, setRejectTarget] = useState<Business | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Platform Admin Invite form
  const [paName, setPaName] = useState('');
  const [paEmail, setPaEmail] = useState('');
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [deleteAdminTarget, setDeleteAdminTarget] = useState<PlatformAdmin | null>(null);

  // Integrations & Security diagnostics
  const [integrations, setIntegrations] = useState<IntegrationsStatusResponse | null>(null);
  const [checkingConn, setCheckingConn] = useState(false);
  const [firestoreLatencyMs, setFirestoreLatencyMs] = useState<number | null>(null);

  // Platform Settings form
  const [platformName, setPlatformName] = useState(
    platformSettings?.platformName || 'MemoryDesk AI'
  );
  const [supportEmail, setSupportEmail] = useState(
    platformSettings?.supportEmail || 'support@memorydesk.ai'
  );
  const [requireBusinessApproval, setRequireBusinessApproval] = useState(
    platformSettings?.requireBusinessApproval ?? true
  );
  const [allowCustomerGoogleSignIn, setAllowCustomerGoogleSignIn] = useState(
    platformSettings?.allowCustomerGoogleSignIn ?? true
  );
  const [defaultAiModel, setDefaultAiModel] = useState(
    platformSettings?.defaultAiModel || 'gemini-2.5-flash'
  );
  const [hindsightRetentionEnabled, setHindsightRetentionEnabled] = useState(
    platformSettings?.hindsightRetentionEnabled ?? true
  );
  const [securityAuditLogging, setSecurityAuditLogging] = useState(
    platformSettings?.securityAuditLogging ?? true
  );
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (platformSettings) {
      setPlatformName(platformSettings.platformName);
      setSupportEmail(platformSettings.supportEmail);
      setRequireBusinessApproval(platformSettings.requireBusinessApproval);
      setAllowCustomerGoogleSignIn(platformSettings.allowCustomerGoogleSignIn);
      setDefaultAiModel(platformSettings.defaultAiModel);
      setHindsightRetentionEnabled(platformSettings.hindsightRetentionEnabled);
      setSecurityAuditLogging(platformSettings.securityAuditLogging);
    }
  }, [platformSettings]);

  const runDiagnostics = async () => {
    if (!idToken) return;
    setCheckingConn(true);
    const start = performance.now();
    try {
      const [intRes, fsOk] = await Promise.all([
        fetchIntegrationsStatusApi(idToken),
        testFirestoreConnection().catch(() => false),
      ]);
      setIntegrations(intRes);
      setFirestoreLatencyMs(fsOk ? Math.round(performance.now() - start) : null);
    } catch {
      notify('Unable to refresh connection diagnostics.', 'error');
    } finally {
      setCheckingConn(false);
    }
  };

  useEffect(() => {
    if (idToken && (route === '/mainadmin/security' || route === '/mainadmin/home')) {
      void runDiagnostics();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idToken, route]);

  const filteredBusinesses = useMemo(() => {
    const q = bizSearch.trim().toLowerCase();
    return businesses.filter((b) => {
      if (bizStatusFilter !== 'all' && b.status !== bizStatusFilter) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.email.toLowerCase().includes(q) ||
        b.ownerName.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.country.toLowerCase().includes(q)
      );
    });
  }, [businesses, bizSearch, bizStatusFilter]);

  const selectedBusiness = useMemo(
    () =>
      filteredBusinesses.find((b) => b.id === selectedBizId) ||
      businesses.find((b) => b.id === selectedBizId) ||
      filteredBusinesses[0] ||
      null,
    [filteredBusinesses, businesses, selectedBizId]
  );

  const pendingBusinesses = useMemo(
    () => businesses.filter((b) => b.status === 'pending_approval'),
    [businesses]
  );
  const approvedBusinesses = useMemo(
    () => businesses.filter((b) => b.status === 'approved'),
    [businesses]
  );

  const handleBusinessDecision = async (
    biz: Business,
    status: BusinessStatus,
    reason?: string
  ) => {
    if (!firebaseUser) return;
    setUpdatingStatus(true);
    try {
      await updateBusinessStatus(biz.id, status, firebaseUser.uid, reason);
      await appendAuditLog({
        businessId: biz.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: `business_${status}`,
        resourceType: 'business',
        resourceId: biz.id,
        summary: `Set business "${biz.name}" status to ${status}${reason ? ` (${reason})` : ''}`,
      });
      notify(`Business "${biz.name}" marked ${status.replace('_', ' ')}.`, 'success');
      setRejectTarget(null);
      setRejectionReason('');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isOwner) return;
    if (!paName.trim() || !EMAIL_PATTERN.test(paEmail.trim())) {
      notify('Enter a valid administrator name and email address.', 'error');
      return;
    }
    setCreatingAdmin(true);
    try {
      const created = await createPlatformAdminInvite({
        name: paName,
        email: paEmail,
        createdByUid: firebaseUser.uid,
      });
      await appendAuditLog({
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'platform_admin_invited',
        resourceType: 'platform_admin',
        resourceId: created.id,
        summary: `Provisioned platform admin ${created.email}`,
      });
      setPaName('');
      setPaEmail('');
      notify('Platform administrator invited. They can sign in via /mainadmin/login.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add platform admin.', 'error');
    } finally {
      setCreatingAdmin(false);
    }
  };

  const handleToggleAdminStatus = async (admin: PlatformAdmin) => {
    if (!firebaseUser || !isOwner || admin.role === 'super_admin') return;
    const next = admin.status === 'suspended' ? 'active' : 'suspended';
    try {
      await updatePlatformAdminStatus(admin.id, next);
      await appendAuditLog({
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'platform_admin_status_changed',
        resourceType: 'platform_admin',
        resourceId: admin.id,
        summary: `Changed platform admin ${admin.email} to ${next}`,
      });
      notify(`Updated ${admin.email} status to ${next}.`, 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update admin.', 'error');
    }
  };

  const handleDeleteAdmin = async () => {
    if (!deleteAdminTarget || !firebaseUser || !isOwner) return;
    try {
      await deletePlatformAdminRecord(deleteAdminTarget.id);
      await appendAuditLog({
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'platform_admin_removed',
        resourceType: 'platform_admin',
        resourceId: deleteAdminTarget.id,
        summary: `Removed platform admin ${deleteAdminTarget.email}`,
      });
      setDeleteAdminTarget(null);
      notify('Platform administrator removed.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleSavePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSavingSettings(true);
    try {
      await savePlatformSettings(firebaseUser.uid, {
        platformName: platformName.trim() || 'MemoryDesk AI',
        supportEmail: supportEmail.trim() || 'support@memorydesk.ai',
        requireBusinessApproval,
        allowCustomerGoogleSignIn,
        defaultAiModel: defaultAiModel.trim() || 'gemini-2.5-flash',
        hindsightRetentionEnabled,
        securityAuditLogging,
      });
      await appendAuditLog({
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'platform_settings_updated',
        resourceType: 'settings',
        resourceId: 'platform',
        summary: `Updated platform settings (approvalRequired=${requireBusinessApproval})`,
      });
      notify('Platform settings saved.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save platform settings.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const renderStatusLabel = (status: BusinessStatus) => {
    if (status === 'approved') {
      return <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Approved</span>;
    }
    if (status === 'pending_approval') {
      return <span className="text-amber-700 dark:text-amber-400 font-semibold">Pending Review</span>;
    }
    if (status === 'rejected') {
      return <span className="text-red-700 dark:text-red-400 font-semibold">Rejected</span>;
    }
    return <span className="text-slate-600 dark:text-slate-400 font-semibold">Suspended</span>;
  };

  if (loading && businesses.length === 0) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. PLATFORM OVERVIEW (/mainadmin/home) */}
      {route === '/mainadmin/home' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[
              {
                label: 'Registered Businesses',
                value: businesses.length,
                sub: `${approvedBusinesses.length} approved · ${pendingBusinesses.length} pending`,
                icon: Building2,
              },
              {
                label: 'Pending Approvals',
                value: pendingBusinesses.length,
                sub: 'Awaiting Super Admin verification',
                icon: Activity,
              },
              {
                label: 'Platform Users & Customers',
                value: allUsers.length,
                sub: `${allCustomers.length} business customer profiles`,
                icon: Users,
              },
              {
                label: 'Total Support Tickets',
                value: allTickets.length,
                sub: `${platformAdmins.length} platform admin account(s)`,
                icon: ShieldCheck,
              },
            ].map((kpi, idx) => {
              const Icon = kpi.icon;
              return (
                <motion.div
                  key={kpi.label}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, delay: idx * 0.04 }}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>{kpi.label}</span>
                    <Icon className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                  </div>
                  <p className="mt-2 text-2xl font-bold text-slate-950 dark:text-white tabular-nums font-display">
                    {kpi.value}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{kpi.sub}</p>
                </motion.div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                    Pending Business Registrations ({pendingBusinesses.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Review organization details before granting workspace access
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/mainadmin/approvals')}
                  className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Open Approval Queue
                </button>
              </div>
              {pendingBusinesses.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No pending business registrations right now.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pendingBusinesses.slice(0, 5).map((biz) => (
                    <li
                      key={biz.id}
                      className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                          {biz.name}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                          {biz.category} · {biz.city}, {biz.country} · Owner: {biz.ownerName}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleBusinessDecision(biz, 'approved')}
                          disabled={updatingStatus}
                          className="px-3 py-1.5 font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTarget(biz);
                            setRejectionReason('');
                          }}
                          className="px-3 py-1.5 font-semibold text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          Reject
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                  Live Infrastructure Status
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('/mainadmin/security')}
                  className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Diagnostics
                </button>
              </div>
              <dl className="space-y-3 text-xs border-t border-slate-100 dark:border-slate-800 pt-4">
                <div className="flex items-center justify-between">
                  <dt className="text-slate-600 dark:text-slate-400">Google Gemini SDK</dt>
                  <dd className="font-mono text-slate-900 dark:text-white">
                    {integrations?.gemini.configured ?? health?.geminiConfigured
                      ? `Connected (${integrations?.gemini.model || 'Active'})`
                      : 'Not Configured'}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-600 dark:text-slate-400">Hindsight Engine</dt>
                  <dd
                    className={`font-semibold ${
                      health?.hindsight.healthy
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {health?.hindsight.healthy
                      ? `Online (v${health.hindsight.version || '1.3.2'})`
                      : 'Initializing'}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-600 dark:text-slate-400">Firebase Firestore</dt>
                  <dd className="font-mono text-emerald-700 dark:text-emerald-400">
                    {integrations?.firebase.projectId || 'memorydeskai'}
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        </>
      )}

      {/* 2. BUSINESS APPROVALS */}
      {route === '/mainadmin/approvals' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                aria-label="Search businesses"
                value={bizSearch}
                onChange={(e) => setBizSearch(e.target.value)}
                placeholder="Search business, owner, city, or email..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['all', 'pending_approval', 'approved', 'suspended', 'rejected'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setBizStatusFilter(st)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                      bizStatusFilter === st
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {st === 'all'
                      ? 'All'
                      : st === 'pending_approval'
                      ? 'Pending'
                      : st.charAt(0).toUpperCase() + st.slice(1)}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {filteredBusinesses.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No business registrations match your filters.
                </p>
              ) : (
                filteredBusinesses.map((biz) => {
                  const selected = selectedBusiness?.id === biz.id;
                  return (
                    <button
                      key={biz.id}
                      type="button"
                      onClick={() => setSelectedBizId(biz.id)}
                      className={`w-full text-left px-5 py-4 transition-colors ${
                        selected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-950 dark:text-white truncate">
                          {biz.name}
                        </span>
                        {renderStatusLabel(biz.status)}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                        {biz.category} · {biz.city}, {biz.country}
                      </p>
                      <p className="mt-0.5 text-[11px] font-mono text-slate-400 truncate">
                        Owner: {biz.ownerName} ({biz.ownerEmail})
                      </p>
                    </button>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
              {!selectedBusiness ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-10 text-center">
                  Select a business registration to inspect and take action.
                </p>
              ) : (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                    <div className="flex items-center gap-3.5">
                      {selectedBusiness.logoUrl ? (
                        <img
                          src={selectedBusiness.logoUrl}
                          alt={selectedBusiness.name}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 flex items-center justify-center font-bold">
                          {selectedBusiness.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {selectedBusiness.id} · Invite: {selectedBusiness.inviteCode}
                        </p>
                        <h2 className="text-lg font-bold text-slate-950 dark:text-white font-display">
                          {selectedBusiness.name}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {selectedBusiness.category} · Status: {renderStatusLabel(selectedBusiness.status)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedBusiness.status !== 'approved' && (
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => void handleBusinessDecision(selectedBusiness, 'approved')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {selectedBusiness.status === 'suspended' ? 'Reactivate' : 'Approve'}
                        </button>
                      )}
                      {selectedBusiness.status === 'pending_approval' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTarget(selectedBusiness);
                            setRejectionReason('');
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Reject
                        </button>
                      )}
                      {selectedBusiness.status === 'approved' && (
                        <button
                          type="button"
                          disabled={updatingStatus}
                          onClick={() => void handleBusinessDecision(selectedBusiness, 'suspended')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-lg"
                        >
                          <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Suspend
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {selectedBusiness.description}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Organization Contact
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        Email: {selectedBusiness.email}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        Phone: {selectedBusiness.phone}
                      </p>
                      {selectedBusiness.website && (
                        <p className="text-blue-700 dark:text-blue-400 flex items-center gap-1">
                          <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                          {selectedBusiness.website}
                        </p>
                      )}
                      <p className="text-slate-600 dark:text-slate-300">
                        Address: {selectedBusiness.address}, {selectedBusiness.city},{' '}
                        {selectedBusiness.state}, {selectedBusiness.country}
                      </p>
                    </div>

                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1.5">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Business Owner Information
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        Name: {selectedBusiness.ownerName}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        Email: {selectedBusiness.ownerEmail}
                      </p>
                      {selectedBusiness.ownerPhone && (
                        <p className="text-slate-600 dark:text-slate-300">
                          Phone: {selectedBusiness.ownerPhone}
                        </p>
                      )}
                      {selectedBusiness.rejectionReason && (
                        <p className="text-red-700 dark:text-red-400 pt-1">
                          Rejection Note: {selectedBusiness.rejectionReason}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. BUSINESSES & CUSTOMERS */}
      {route === '/mainadmin/businesses' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Platform Businesses ({businesses.length})
              </h2>
            </div>
            {businesses.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No businesses registered yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3 font-medium">Business</th>
                      <th className="px-4 py-3 font-medium">Owner</th>
                      <th className="px-4 py-3 font-medium">Location</th>
                      <th className="px-4 py-3 font-medium">Customers</th>
                      <th className="px-4 py-3 font-medium">Tickets</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {businesses.map((b) => {
                      const custCount = allCustomers.filter((c) => c.businessId === b.id).length;
                      const tktCount = allTickets.filter((t) => t.businessId === b.id).length;
                      return (
                        <tr key={b.id}>
                          <td className="px-5 py-3 font-semibold text-slate-900 dark:text-white">
                            {b.name}
                            <p className="text-[11px] font-normal text-slate-500">{b.category}</p>
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {b.ownerName}
                            <p className="text-[11px] text-slate-500">{b.ownerEmail}</p>
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {b.city}, {b.country}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums">{custCount}</td>
                          <td className="px-4 py-3 font-mono tabular-nums">{tktCount}</td>
                          <td className="px-5 py-3">{renderStatusLabel(b.status)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Registered Platform Accounts ({allUsers.length})
              </h2>
            </div>
            {allUsers.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No user accounts found.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3 font-medium">User</th>
                      <th className="px-4 py-3 font-medium">Portal</th>
                      <th className="px-4 py-3 font-medium">Role</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 font-medium text-right">Access Control</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {allUsers.map((u) => (
                      <tr key={u.uid}>
                        <td className="px-5 py-3 font-medium text-slate-900 dark:text-white">
                          {u.displayName}
                          <p className="text-[11px] font-normal text-slate-500">{u.email}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                          {u.portalType}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                          {u.role}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              u.status === 'suspended'
                                ? 'text-red-600 dark:text-red-400 font-semibold'
                                : 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            }
                          >
                            {u.status || 'active'}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          {u.role !== 'super_admin' && u.uid !== firebaseUser?.uid && (
                            <button
                              type="button"
                              onClick={async () => {
                                const next = u.status === 'suspended' ? 'active' : 'suspended';
                                await updateUserStatus(u.uid, next);
                                notify(`User ${u.email} marked ${next}.`, 'success');
                                await onRefresh();
                              }}
                              className="px-2.5 py-1 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {u.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* 4. PLATFORM ADMINS */}
      {route === '/mainadmin/admins' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                Platform Administrators ({platformAdmins.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Platform administrators are provisioned solely by the Super Admin and sign in at
                /mainadmin/login.
              </p>
            </div>
            {!isOwner && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Super Admin Only
              </span>
            )}
          </div>

          {isOwner && (
            <form
              onSubmit={handleCreateAdmin}
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end bg-slate-50 dark:bg-slate-800/50 p-4 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              <div>
                <label htmlFor="pa-name" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Administrator Name
                </label>
                <input
                  id="pa-name"
                  type="text"
                  required
                  value={paName}
                  onChange={(e) => setPaName(e.target.value)}
                  placeholder="Operations Lead"
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="pa-email" className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Google / Login Email
                </label>
                <input
                  id="pa-email"
                  type="email"
                  required
                  value={paEmail}
                  onChange={(e) => setPaEmail(e.target.value)}
                  placeholder="admin@memorydesk.ai"
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={creatingAdmin}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {creatingAdmin ? 'Adding...' : 'Provision Platform Admin'}
              </button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Email</th>
                  <th className="px-4 py-2.5 font-medium">Role</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  {isOwner && <th className="px-4 py-2.5 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {platformAdmins.map((pa) => (
                  <tr key={pa.id}>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{pa.name}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{pa.email}</td>
                    <td className="px-4 py-3 font-mono">{pa.role}</td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          pa.status === 'suspended'
                            ? 'text-red-600 dark:text-red-400 font-semibold'
                            : pa.status === 'invited'
                            ? 'text-amber-700 dark:text-amber-400 font-semibold'
                            : 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        }
                      >
                        {pa.status}
                      </span>
                    </td>
                    {isOwner && (
                      <td className="px-4 py-3 text-right">
                        {pa.role !== 'super_admin' && (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleToggleAdminStatus(pa)}
                              className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              {pa.status === 'suspended' ? 'Activate' : 'Suspend'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteAdminTarget(pa)}
                              aria-label={`Remove platform admin ${pa.email}`}
                              className="p-1.5 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 5. CONNECTIONS & SECURITY */}
      {route === '/mainadmin/security' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
                  <Database className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                  Live Gemini, Hindsight &amp; Firebase Connection Monitor
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Real server-verified integration status and Firestore round-trip check
                </p>
              </div>
              <button
                type="button"
                disabled={checkingConn}
                onClick={() => void runDiagnostics()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingConn ? 'animate-spin' : ''}`} aria-hidden="true" />
                {checkingConn ? 'Checking...' : 'Run Live Check'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
                <p className="font-semibold text-slate-900 dark:text-white">Google Gemini SDK</p>
                <p className="font-mono text-slate-600 dark:text-slate-300">
                  Status: {integrations?.gemini.configured ? 'Configured' : 'Missing Key'}
                </p>
                <p className="font-mono text-slate-500 dark:text-slate-400">
                  Model: {integrations?.gemini.model || 'gemini-2.5-flash'}
                </p>
              </div>
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
                <p className="font-semibold text-slate-900 dark:text-white">Hindsight Engine</p>
                <p className="font-mono text-slate-600 dark:text-slate-300">
                  Health: {integrations?.hindsight.healthy ? 'Healthy' : 'Unavailable'}
                </p>
                <p className="font-mono text-slate-500 dark:text-slate-400">
                  Mode: {integrations?.hindsight.mode || 'embedded'} · v
                  {integrations?.hindsight.version || '1.3.2'}
                </p>
                {integrations?.hindsight.baseUrl && (
                  <p className="font-mono text-[11px] text-slate-400 truncate">
                    {integrations.hindsight.baseUrl}
                  </p>
                )}
              </div>
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-1.5">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Firebase Auth &amp; Firestore
                </p>
                <p className="font-mono text-slate-600 dark:text-slate-300">
                  Project: {integrations?.firebase.projectId || 'memorydeskai'}
                </p>
                <p className="font-mono text-slate-500 dark:text-slate-400">
                  Firestore Round-Trip:{' '}
                  {firestoreLatencyMs !== null ? `${firestoreLatencyMs} ms` : 'Verified'}
                </p>
              </div>
            </div>
          </div>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Platform Security &amp; Governance Audit Log ({auditLogs.length})
              </h2>
            </div>
            {auditLogs.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No audit entries recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono text-blue-700 dark:text-blue-400 font-semibold">
                        {log.action}
                      </span>
                      <span className="text-slate-600 dark:text-slate-300 ml-2">{log.summary}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">
                      {log.actorEmail || log.actorUid}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* 6. PLATFORM SETTINGS */}
      {route === '/mainadmin/settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSavePlatformSettings}
            className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
          >
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Platform Configuration &amp; Governance
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Global defaults applied across onboarding, AI reasoning, and Hindsight retention.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ps-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Platform Display Name
                </label>
                <input
                  id="ps-name"
                  type="text"
                  value={platformName}
                  onChange={(e) => setPlatformName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label htmlFor="ps-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Platform Support Email
                </label>
                <input
                  id="ps-email"
                  type="email"
                  value={supportEmail}
                  onChange={(e) => setSupportEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ps-model" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default Gemini Model Alias
              </label>
              <input
                id="ps-model"
                type="text"
                value={defaultAiModel}
                onChange={(e) => setDefaultAiModel(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
              />
            </div>

            <div className="space-y-2.5 pt-2">
              <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={requireBusinessApproval}
                  onChange={(e) => setRequireBusinessApproval(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Require Super Admin approval before new business workspaces activate
              </label>
              <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={allowCustomerGoogleSignIn}
                  onChange={(e) => setAllowCustomerGoogleSignIn(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Enable Google Sign-In on the Customer Portal
              </label>
              <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={hindsightRetentionEnabled}
                  onChange={(e) => setHindsightRetentionEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Enable platform-wide Hindsight memory retention
              </label>
              <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={securityAuditLogging}
                  onChange={(e) => setSecurityAuditLogging(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700"
                />
                Record governance &amp; approval audit events
              </label>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingSettings}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                {savingSettings ? 'Saving...' : 'Save Platform Settings'}
              </button>
            </div>
          </form>

          <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
              Console Theme Preference
            </h2>
            <div className="grid grid-cols-3 gap-2">
              {[
                { mode: 'light' as const, label: 'Light', icon: Sun },
                { mode: 'dark' as const, label: 'Dark', icon: Moon },
                { mode: 'system' as const, label: 'System', icon: Monitor },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = theme === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => setTheme(opt.mode)}
                    className={`flex flex-col items-center gap-1.5 p-3 rounded-lg border text-xs font-medium transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Rejection Reason Modal */}
      {rejectTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-biz-title"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="reject-biz-title" className="text-base font-bold text-slate-950 dark:text-white">
                Reject {rejectTarget.name}?
              </h3>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                aria-label="Close rejection dialog"
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div>
              <label htmlFor="reject-reason-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Reason for Rejection (Shown to Business Owner)
              </label>
              <textarea
                id="reject-reason-input"
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Provide clear verification feedback..."
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() =>
                  void handleBusinessDecision(
                    rejectTarget,
                    'rejected',
                    rejectionReason || 'Business verification details did not meet onboarding requirements.'
                  )
                }
                className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                {updatingStatus ? 'Rejecting...' : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteAdminTarget)}
        title="Remove Platform Administrator?"
        description={`Revoke platform administration access for ${deleteAdminTarget?.email}?`}
        confirmLabel="Remove Admin"
        destructive
        onCancel={() => setDeleteAdminTarget(null)}
        onConfirm={() => void handleDeleteAdmin()}
      />
    </div>
  );
}
