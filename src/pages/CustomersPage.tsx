import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Mail,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import {
  appendAuditLog,
  createBusinessCustomer,
  deleteCustomerRecord,
  updateCustomerRecord,
} from '../services/firestoreService';
import {
  isBusinessOwnerRole,
  isBusinessStaffRole,
  type AccountTier,
  type Customer,
  type CustomerStatus,
} from '../types/domain';
import { validateCustomerInput } from '../utils/validation';

interface CustomersPageProps {
  customers: Customer[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNavigate: (route: string) => void;
}

export function CustomersPage({
  customers,
  loading,
  onRefresh,
  onNavigate,
}: CustomersPageProps) {
  const { firebaseUser, role, activeBusiness } = useAuth();
  const { notify } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<'All' | AccountTier>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | CustomerStatus>('All');
  const [showModal, setShowModal] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [accountTier, setAccountTier] = useState<AccountTier>('Standard');
  const [memoryConsent, setMemoryConsent] = useState(true);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canManage = isBusinessStaffRole(role);
  const canDelete = isBusinessOwnerRole(role);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (tierFilter !== 'All' && c.accountTier !== tierFilter) return false;
      if (statusFilter !== 'All' && (c.status || 'active') !== statusFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.company.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q)
      );
    });
  }, [customers, searchQuery, tierFilter, statusFilter]);

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !activeBusiness || !canManage) return;
    const err = validateCustomerInput({ fullName, email, company, phone });
    if (err) {
      notify(err, 'error');
      return;
    }
    setSaving(true);
    try {
      const created = await createBusinessCustomer(activeBusiness.id, firebaseUser.uid, {
        fullName,
        email,
        company,
        phone,
        accountTier,
        status: 'active',
        memoryConsent,
      });
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'customer.created',
        resourceType: 'customer',
        resourceId: created.id,
        summary: `Added customer ${created.fullName} (${created.company})`,
      });
      setShowModal(false);
      setFullName('');
      setEmail('');
      setCompany('');
      setPhone('');
      setAccountTier('Standard');
      setMemoryConsent(true);
      notify(`Customer ${created.fullName} added.`, 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to create customer.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (cust: Customer, status: CustomerStatus) => {
    if (!firebaseUser || !activeBusiness || !canManage) return;
    try {
      await updateCustomerRecord(cust.id, { status });
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'customer.status_changed',
        resourceType: 'customer',
        resourceId: cust.id,
        summary: `Updated ${cust.fullName} status to ${status}`,
      });
      notify(`Customer status updated to ${status}.`, 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to update status.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !firebaseUser || !activeBusiness || !canDelete) return;
    setDeleting(true);
    try {
      await deleteCustomerRecord(deleteTarget.id);
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'customer.deleted',
        resourceType: 'customer',
        resourceId: deleteTarget.id,
        summary: `Deleted customer ${deleteTarget.fullName}`,
      });
      setDeleteTarget(null);
      notify('Customer removed from business directory.', 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to delete customer.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-6"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <label htmlFor="customers-search" className="sr-only">
              Search customers
            </label>
            <input
              id="customers-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, email, company..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Filter by account tier"
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as 'All' | AccountTier)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
          >
            <option value="All">All Tiers</option>
            <option value="Standard">Standard</option>
            <option value="Growth">Growth</option>
            <option value="Enterprise">Enterprise</option>
          </select>

          <select
            aria-label="Filter by customer status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | CustomerStatus)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
          >
            <option value="All">All Statuses</option>
            <option value="active">Active</option>
            <option value="at_risk">At Risk</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap transition-colors"
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            Add Customer
          </button>
        )}
      </div>

      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Loading customers...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-950 dark:text-white">
            No customers in this business yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Add a customer directly or share your business invite code from Team Management so
            customers can connect from the Customer Portal.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((cust) => (
            <div
              key={cust.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors shadow-xs"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-center shrink-0">
                      {cust.fullName
                        .split(/\s+/)
                        .map((p) => p[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                        {cust.fullName}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                        <Building2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                        {cust.company}
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                    {cust.accountTier}
                  </span>
                </div>

                <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  <p className="flex items-center gap-1.5 truncate">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    {cust.email}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500 truncate">
                    Hindsight Bank: {cust.hindsightBankId}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                {canManage ? (
                  <select
                    aria-label={`Status for ${cust.fullName}`}
                    value={cust.status || 'active'}
                    onChange={(e) =>
                      void handleStatusChange(cust, e.target.value as CustomerStatus)
                    }
                    className="px-2 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded-md bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    <option value="active">Active</option>
                    <option value="at_risk">At Risk</option>
                    <option value="inactive">Inactive</option>
                  </select>
                ) : (
                  <span className="text-[11px] font-medium text-slate-500">
                    {cust.status || 'active'}
                  </span>
                )}

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/business/customers/${cust.id}`)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg transition-colors"
                  >
                    Profile
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(cust)}
                      aria-label={`Delete ${cust.fullName}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Customer Modal */}
      <AnimatePresence>
        {showModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-customer-title"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onSubmit={handleCreateCustomer}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl"
            >
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                <h2
                  id="add-customer-title"
                  className="text-base font-semibold text-slate-950 dark:text-white"
                >
                  Add Customer
                </h2>
              </div>

              <div>
                <label
                  htmlFor="c-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Full Name *
                </label>
                <input
                  id="c-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="c-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Email Address *
                </label>
                <input
                  id="c-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="c-company"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Company *
                  </label>
                  <input
                    id="c-company"
                    type="text"
                    required
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="c-tier"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Account Tier
                  </label>
                  <select
                    id="c-tier"
                    value={accountTier}
                    onChange={(e) => setAccountTier(e.target.value as AccountTier)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="Standard">Standard</option>
                    <option value="Growth">Growth</option>
                    <option value="Enterprise">Enterprise</option>
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="c-phone"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Phone (Optional)
                </label>
                <input
                  id="c-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={memoryConsent}
                  onChange={(e) => setMemoryConsent(e.target.checked)}
                />
                Enable persistent Hindsight memory retention for this customer
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
                >
                  {saving ? 'Adding...' : 'Create Customer'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Customer"
        description={`Remove ${deleteTarget?.fullName || ''} from your business customer directory?`}
        confirmLabel="Delete Customer"
        destructive
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </motion.div>
  );
}
