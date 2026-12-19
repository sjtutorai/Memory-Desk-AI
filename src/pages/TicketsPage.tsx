import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Plus,
  Search,
  Sparkles,
  Ticket as TicketIcon,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormattedMessage } from '../components/FormattedMessage';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { requestTicketAssistApi } from '../services/apiClient';
import {
  appendAuditLog,
  createSupportTicketRecord,
  deleteSupportTicketRecord,
  updateSupportTicketRecord,
} from '../services/firestoreService';
import {
  ALL_ISSUE_CATEGORIES,
  ALL_TICKET_STATUSES,
  isBusinessOwnerRole,
  isBusinessStaffRole,
  type BusinessMembership,
  type Customer,
  type SupportTicket,
  type TicketPriority,
  type TicketStatus,
} from '../types/domain';
import { validateTicketInput } from '../utils/validation';

interface TicketsPageProps {
  customers: Customer[];
  tickets: SupportTicket[];
  teamMembers: BusinessMembership[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNavigate: (route: string) => void;
}

const PRIORITY_STYLES: Record<TicketPriority, string> = {
  Low: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  Medium: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
  High: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  Critical: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300',
};

const STATUS_STYLES: Record<TicketStatus, string> = {
  New: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
  Open: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
  'In Progress': 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  'Waiting for Customer': 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  Escalated: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300',
  Resolved: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  Closed: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-400',
};

export function TicketsPage({
  customers,
  tickets,
  teamMembers,
  loading,
  onRefresh,
  onNavigate,
}: TicketsPageProps) {
  const { firebaseUser, idToken, role, activeBusiness } = useAuth();
  const { notify } = useToast();

  const [statusFilter, setStatusFilter] = useState<'All' | TicketStatus>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | TicketPriority>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [showModal, setShowModal] = useState(false);

  const [customerId, setCustomerId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<SupportTicket['category']>('Connectivity');
  const [priority, setPriority] = useState<TicketPriority>('Medium');
  const [assignedToUid, setAssignedToUid] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);

  const [assistTarget, setAssistTarget] = useState<SupportTicket | null>(null);
  const [assistLoading, setAssistLoading] = useState(false);
  const [assistResult, setAssistResult] = useState<{
    suggestion: string;
    model: string;
    recalledMemories: Array<{ id: string; text: string; type: string }>;
    reflectionText: string | null;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<SupportTicket | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canEdit = isBusinessStaffRole(role);
  const canDelete = isBusinessOwnerRole(role);

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);
  const agentMap = useMemo(() => {
    const map = new Map<string, BusinessMembership>();
    for (const m of teamMembers) {
      if (m.uid) map.set(m.uid, m);
      map.set(m.id, m);
    }
    return map;
  }, [teamMembers]);

  const activeAgents = useMemo(
    () => teamMembers.filter((m) => m.status === 'active' && m.uid),
    [teamMembers]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== 'All' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'All' && t.priority !== priorityFilter) return false;
      if (!q) return true;
      const cust = customerMap.get(t.customerId);
      return (
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (cust?.fullName || '').toLowerCase().includes(q) ||
        (cust?.email || '').toLowerCase().includes(q) ||
        (cust?.company || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, priorityFilter, searchQuery, customerMap]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !activeBusiness || !canEdit) return;
    const targetCustomerId = customerId || customers[0]?.id || '';
    const err = validateTicketInput({
      customerId: targetCustomerId,
      title,
      description,
    });
    if (err) {
      notify(err, 'error');
      return;
    }

    const cust = customerMap.get(targetCustomerId);
    setSaving(true);
    try {
      const created = await createSupportTicketRecord(firebaseUser.uid, {
        businessId: activeBusiness.id,
        customerId: targetCustomerId,
        customerUid: cust?.customerUid,
        title,
        description,
        category,
        priority,
        status: 'New',
        assignedToUid: assignedToUid || undefined,
        dueDate: dueDate || undefined,
      });

      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'ticket.created',
        resourceType: 'ticket',
        resourceId: created.id,
        summary: `Created ticket "${created.title}" (${created.priority})`,
      });

      setShowModal(false);
      setTitle('');
      setDescription('');
      setDueDate('');
      setAssignedToUid('');
      notify('Support ticket created.', 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to create ticket.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (ticket: SupportTicket, nextStatus: TicketStatus) => {
    if (!firebaseUser || !activeBusiness || !canEdit) return;
    try {
      await updateSupportTicketRecord(ticket.id, { status: nextStatus });
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'ticket.status_changed',
        resourceType: 'ticket',
        resourceId: ticket.id,
        summary: `Updated ticket "${ticket.title}" status to ${nextStatus}`,
      });
      notify(`Status updated to ${nextStatus}.`, 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to update status.', 'error');
    }
  };

  const handleRunAiAssist = async (ticket: SupportTicket) => {
    if (!idToken || !activeBusiness) return;
    const cust = customerMap.get(ticket.customerId);
    setAssistTarget(ticket);
    setAssistLoading(true);
    setAssistResult(null);
    try {
      const res = await requestTicketAssistApi(idToken, {
        businessId: activeBusiness.id,
        customerId: ticket.customerId,
        customerName: cust?.fullName || 'Customer',
        ticketId: ticket.id,
        ticketTitle: ticket.title,
        ticketDescription: ticket.description,
        ticketStatus: ticket.status,
      });
      setAssistResult(res);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'AI Ticket Assist failed.', 'error');
    } finally {
      setAssistLoading(false);
    }
  };

  const handleDeleteTicket = async () => {
    if (!deleteTarget || !firebaseUser || !activeBusiness || !canDelete) return;
    setDeleting(true);
    try {
      await deleteSupportTicketRecord(deleteTarget.id);
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'ticket.deleted',
        resourceType: 'ticket',
        resourceId: deleteTarget.id,
        summary: `Deleted ticket "${deleteTarget.title}"`,
      });
      setDeleteTarget(null);
      notify('Support ticket deleted.', 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to delete ticket.', 'error');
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
      {/* Header Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <label htmlFor="tickets-search" className="sr-only">
              Search support tickets
            </label>
            <input
              id="tickets-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ticket ID, subject, customer..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | TicketStatus)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
          >
            <option value="All">All Statuses ({tickets.length})</option>
            {ALL_TICKET_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st} ({tickets.filter((t) => t.status === st).length})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'All' | TicketPriority)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
          >
            <option value="All">All Priorities</option>
            {(['Low', 'Medium', 'High', 'Critical'] as TicketPriority[]).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        {canEdit && (
          <button
            type="button"
            disabled={customers.length === 0}
            onClick={() => {
              setCustomerId(customers[0]?.id || '');
              setShowModal(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-400 rounded-lg whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Create Support Ticket
          </button>
        )}
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div
          className={`${
            assistTarget ? 'xl:col-span-8' : 'xl:col-span-12'
          } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs`}
        >
          {loading ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Loading support tickets...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <TicketIcon
                className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                No support tickets match your current filters
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {customers.length === 0
                  ? 'Add or connect a customer first to create support tickets.'
                  : 'Create a ticket manually or allow the AI Support Agent to raise tickets from customer chats.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Ticket ID & Subject</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Priority</th>
                    <th className="py-3 px-4">Assigned Agent</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Created / Updated</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filtered.map((t) => {
                    const cust = customerMap.get(t.customerId);
                    const assignee = t.assignedToUid ? agentMap.get(t.assignedToUid) : undefined;
                    return (
                      <tr
                        key={t.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3.5 px-4 max-w-xs">
                          <button
                            type="button"
                            onClick={() => onNavigate(`/business/tickets/${t.id}`)}
                            className="text-left group"
                          >
                            <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                              {t.id}
                            </p>
                            <p className="font-semibold text-slate-950 dark:text-white group-hover:text-blue-700 dark:group-hover:text-blue-400 truncate max-w-[260px]">
                              {t.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                              {t.description}
                            </p>
                          </button>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {cust?.fullName || t.customerId}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {cust?.email || cust?.company || '—'}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              PRIORITY_STYLES[t.priority]
                            }`}
                          >
                            {t.priority}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300">
                          {assignee ? assignee.name : 'Unassigned'}
                        </td>
                        <td className="py-3.5 px-4">
                          {canEdit ? (
                            <select
                              aria-label={`Status for ${t.title}`}
                              value={t.status}
                              onChange={(e) =>
                                void handleStatusChange(t, e.target.value as TicketStatus)
                              }
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold border border-slate-200 dark:border-slate-700 ${
                                STATUS_STYLES[t.status]
                              }`}
                            >
                              {ALL_TICKET_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                STATUS_STYLES[t.status]
                              }`}
                            >
                              {t.status}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          <div>
                            Created:{' '}
                            {t.createdAt ? new Date(t.createdAt).toLocaleDateString() : '—'}
                          </div>
                          <div>
                            Updated:{' '}
                            {t.updatedAt ? new Date(t.updatedAt).toLocaleDateString() : '—'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleRunAiAssist(t)}
                              title="Get Hindsight AI resolution brief"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors"
                            >
                              <Sparkles className="w-3 h-3" aria-hidden="true" />
                              AI Brief
                            </button>
                            <button
                              type="button"
                              onClick={() => onNavigate(`/business/tickets/${t.id}`)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors"
                            >
                              Open
                              <ArrowRight className="w-3 h-3" aria-hidden="true" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(t)}
                                aria-label={`Delete ticket ${t.title}`}
                                className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Side Hindsight Ticket Assist Drawer */}
        <AnimatePresence>
          {assistTarget && (
            <motion.aside
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.2 }}
              className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit sticky top-24 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400">
                    Hindsight AI Ticket Assist
                  </p>
                  <h2 className="text-sm font-semibold text-slate-950 dark:text-white mt-0.5">
                    {assistTarget.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setAssistTarget(null)}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  Close
                </button>
              </div>

              {assistLoading ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                  Recalling customer memory & generating troubleshooting plan...
                </p>
              ) : assistResult ? (
                <div className="space-y-4 text-xs">
                  <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                    <FormattedMessage text={assistResult.suggestion} />
                  </div>
                  {assistResult.reflectionText && (
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                        Hindsight Pattern Reflection
                      </p>
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {assistResult.reflectionText}
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                      Recalled Customer Facts ({assistResult.recalledMemories.length})
                    </p>
                    {assistResult.recalledMemories.length === 0 ? (
                      <p className="text-slate-500 dark:text-slate-400">
                        No prior Hindsight memories recorded yet for this customer.
                      </p>
                    ) : (
                      <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                        {assistResult.recalledMemories.map((m) => (
                          <li
                            key={m.id}
                            className="p-2 rounded bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300"
                          >
                            {m.text}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : null}
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Create Ticket Modal */}
      <AnimatePresence>
        {showModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-ticket-title"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onSubmit={handleCreateTicket}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl"
            >
              <h2
                id="create-ticket-title"
                className="text-base font-semibold text-slate-950 dark:text-white"
              >
                Create Support Ticket
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="tkt-customer"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Customer *
                  </label>
                  <select
                    id="tkt-customer"
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} ({c.company})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="tkt-assignee"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Assign Support Agent
                  </label>
                  <select
                    id="tkt-assignee"
                    value={assignedToUid}
                    onChange={(e) => setAssignedToUid(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="">Unassigned</option>
                    {activeAgents.map((m) => (
                      <option key={m.id} value={m.uid || ''}>
                        {m.name} ({m.role === 'business_owner' ? 'Owner' : 'Agent'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="tkt-title"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Subject *
                </label>
                <input
                  id="tkt-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Summary of the customer support issue"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="tkt-category"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="tkt-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {ALL_ISSUE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="tkt-priority"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Priority
                  </label>
                  <select
                    id="tkt-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TicketPriority)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {(['Low', 'Medium', 'High', 'Critical'] as TicketPriority[]).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="tkt-due"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Due Date
                  </label>
                  <input
                    id="tkt-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="tkt-desc"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Description *
                </label>
                <textarea
                  id="tkt-desc"
                  rows={4}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe symptoms, troubleshooting steps tried, and expected resolution..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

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
                  {saving ? 'Creating...' : 'Create Ticket'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Support Ticket"
        description={`Permanently delete ticket "${deleteTarget?.title || ''}" (${deleteTarget?.id || ''})? This action cannot be undone.`}
        confirmLabel="Delete Ticket"
        destructive
        loading={deleting}
        onConfirm={() => void handleDeleteTicket()}
        onCancel={() => setDeleteTarget(null)}
      />
    </motion.div>
  );
}
