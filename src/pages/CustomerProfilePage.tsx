import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Building2,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  ShieldAlert,
  Ticket,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { deleteCustomerMemoryBankApi } from '../services/apiClient';
import {
  appendAuditLog,
  createCustomerNoteRecord,
  deleteCustomerNoteRecord,
  listCustomerNotes,
  updateCustomerRecord,
} from '../services/firestoreService';
import {
  isBusinessOwnerRole,
  isBusinessStaffRole,
  type Conversation,
  type Customer,
  type CustomerNote,
  type SupportTicket,
} from '../types/domain';

interface CustomerProfilePageProps {
  customerId: string;
  customers: Customer[];
  conversations: Conversation[];
  tickets: SupportTicket[];
  onRefresh: () => Promise<void>;
  onNavigate: (route: string) => void;
}

export function CustomerProfilePage({
  customerId,
  customers,
  conversations,
  tickets,
  onRefresh,
  onNavigate,
}: CustomerProfilePageProps) {
  const { firebaseUser, profile, idToken, role, activeBusiness } = useAuth();
  const { notify } = useToast();

  const customer = useMemo(
    () => customers.find((c) => c.id === customerId) || null,
    [customers, customerId]
  );

  const customerConversations = useMemo(
    () => conversations.filter((c) => c.customerId === customerId),
    [conversations, customerId]
  );

  const customerTickets = useMemo(
    () => tickets.filter((t) => t.customerId === customerId),
    [tickets, customerId]
  );

  const [notes, setNotes] = useState<CustomerNote[]>([]);
  const [noteContent, setNoteContent] = useState('');
  const [noteCategory, setNoteCategory] = useState<CustomerNote['category']>('general');
  const [savingNote, setSavingNote] = useState(false);

  const [confirmPurgeOpen, setConfirmPurgeOpen] = useState(false);
  const [purging, setPurging] = useState(false);

  const canEdit = isBusinessStaffRole(role);
  const canPurge = isBusinessOwnerRole(role);

  useEffect(() => {
    if (!activeBusiness || !customer) return;
    void listCustomerNotes(activeBusiness.id, customer.id)
      .then(setNotes)
      .catch(() => {});
  }, [activeBusiness, customer]);

  if (!customer) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-slate-950 dark:text-white">
          Customer record not found
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/business/customers')}
          className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
        >
          Back to Customers
        </button>
      </div>
    );
  }

  const handleToggleMemoryConsent = async () => {
    if (!firebaseUser || !activeBusiness || !canEdit) return;
    const next = !customer.memoryConsent;
    try {
      await updateCustomerRecord(customer.id, { memoryConsent: next });
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'customer.memory_consent_updated',
        resourceType: 'customer',
        resourceId: customer.id,
        summary: `${next ? 'Enabled' : 'Paused'} Hindsight retention for ${customer.fullName}`,
      });
      notify(`Hindsight memory retention ${next ? 'enabled' : 'paused'}.`, 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to update consent.', 'error');
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !activeBusiness || !noteContent.trim() || !canEdit) return;
    setSavingNote(true);
    try {
      const created = await createCustomerNoteRecord({
        businessId: activeBusiness.id,
        customerId: customer.id,
        authorUid: firebaseUser.uid,
        authorName: profile?.displayName || firebaseUser.displayName || 'Support Agent',
        content: noteContent.trim(),
        category: noteCategory,
      });
      setNotes((prev) => [created, ...prev]);
      setNoteContent('');
      notify('Internal customer note saved.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to save note.', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      await deleteCustomerNoteRecord(noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
      notify('Note deleted.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to delete note.', 'error');
    }
  };

  const handlePurgeMemoryBank = async () => {
    if (!idToken || !activeBusiness || !firebaseUser || !canPurge) return;
    setPurging(true);
    try {
      await deleteCustomerMemoryBankApi(idToken, activeBusiness.id, customer.id);
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'customer.hindsight_bank_purged',
        resourceType: 'customer',
        resourceId: customer.id,
        summary: `Purged isolated Hindsight bank ${customer.hindsightBankId}`,
      });
      setConfirmPurgeOpen(false);
      notify('Customer Hindsight memory bank permanently purged.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to purge memory bank.', 'error');
    } finally {
      setPurging(false);
    }
  };

  const initials = customer.fullName
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('/business/customers')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Customers
        </button>

        <button
          type="button"
          onClick={() => onNavigate(`/business/agent?customer=${encodeURIComponent(customer.id)}`)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
        >
          <Bot className="w-3.5 h-3.5" aria-hidden="true" />
          Open in AI Support Agent
        </button>
      </div>

      {/* Customer Identity Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="flex items-start gap-4">
          <span className="w-14 h-14 rounded-full bg-blue-700 text-white text-lg font-bold flex items-center justify-center shrink-0">
            {initials || 'C'}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-slate-950 dark:text-white font-display">
                {customer.fullName}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                {customer.accountTier}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                {customer.status || 'active'}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                {customer.company}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                {customer.email}
              </span>
              {customer.phone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  {customer.phone}
                </span>
              )}
            </div>
            <p className="mt-2 text-[11px] font-mono text-slate-400 dark:text-slate-500">
              Isolated Hindsight Memory Bank: {customer.hindsightBankId}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canEdit && (
            <button
              type="button"
              onClick={() => void handleToggleMemoryConsent()}
              className="px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {customer.memoryConsent ? 'Pause Hindsight Retention' : 'Enable Hindsight Retention'}
            </button>
          )}
          {canPurge && (
            <button
              type="button"
              onClick={() => setConfirmPurgeOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/50"
            >
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              Purge Hindsight Bank
            </button>
          )}
        </div>
      </div>

      {/* Content Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Conversations & Tickets */}
        <div className="xl:col-span-7 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                Conversations ({customerConversations.length})
              </h3>
            </div>
            {customerConversations.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                No conversations started with this customer yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {customerConversations.map((c) => (
                  <li key={c.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {c.title}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 truncate">
                        {c.channel} • {c.status} • {c.messageCount} messages
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(
                          `/business/agent?customer=${encodeURIComponent(
                            customer.id
                          )}&conv=${encodeURIComponent(c.id)}`
                        )
                      }
                      className="px-2.5 py-1.5 font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-900 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/40 shrink-0"
                    >
                      Open Thread
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <Ticket className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Support Tickets ({customerTickets.length})
            </h3>
            {customerTickets.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                No support tickets logged for this customer yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {customerTickets.map((t) => (
                  <li key={t.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {t.title}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {t.id} • {t.priority} • {t.status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/business/tickets/${t.id}`)}
                      className="px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      View Ticket
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Internal Context Notes */}
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 h-fit">
          <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
            Team Context Notes ({notes.length})
          </h3>

          {canEdit && (
            <form onSubmit={handleAddNote} className="space-y-2.5">
              <div className="flex items-center gap-2">
                <select
                  aria-label="Note category"
                  value={noteCategory}
                  onChange={(e) => setNoteCategory(e.target.value as CustomerNote['category'])}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="general">General</option>
                  <option value="preference">Preference</option>
                  <option value="escalation">Escalation</option>
                  <option value="billing">Billing</option>
                </select>
              </div>
              <textarea
                rows={3}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="Add internal customer context for your support team..."
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={savingNote || !noteContent.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Save Internal Note
              </button>
            </form>
          )}

          {notes.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No internal context notes recorded yet.
            </p>
          ) : (
            <ul className="space-y-2.5 max-h-96 overflow-y-auto">
              {notes.map((n) => (
                <li
                  key={n.id}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {n.authorName} •{' '}
                      <span className="uppercase text-[10px] text-blue-700 dark:text-blue-400">
                        {n.category}
                      </span>
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteNote(n.id)}
                        aria-label="Delete note"
                        className="text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {n.content}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmPurgeOpen}
        title="Purge Customer Hindsight Bank"
        description={`This will permanently delete all long-term Hindsight memories stored in ${customer.hindsightBankId}. Business tickets and operational records remain intact.`}
        confirmLabel="Purge Hindsight Bank"
        destructive
        loading={purging}
        onConfirm={() => void handlePurgeMemoryBank()}
        onCancel={() => setConfirmPurgeOpen(false)}
      />
    </motion.div>
  );
}
