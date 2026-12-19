import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  MessageSquarePlus,
  Sparkles,
  Star,
  UserCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { FormattedMessage } from '../components/FormattedMessage';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { requestTicketAssistApi } from '../services/apiClient';
import {
  appendAuditLog,
  appendTicketComment,
  listTicketComments,
  updateSupportTicketRecord,
} from '../services/firestoreService';
import {
  ALL_TICKET_STATUSES,
  isBusinessStaffRole,
  type BusinessMembership,
  type Customer,
  type SupportTicket,
  type TicketComment,
  type TicketPriority,
  type TicketStatus,
} from '../types/domain';

interface TicketDetailPageProps {
  ticketId: string;
  tickets: SupportTicket[];
  customers: Customer[];
  teamMembers: BusinessMembership[];
  onRefresh: () => Promise<void>;
  onNavigate: (route: string) => void;
}

export function TicketDetailPage({
  ticketId,
  tickets,
  customers,
  teamMembers,
  onRefresh,
  onNavigate,
}: TicketDetailPageProps) {
  const { firebaseUser, profile, idToken, role, activeBusiness } = useAuth();
  const { notify } = useToast();

  const ticket = useMemo(() => tickets.find((t) => t.id === ticketId) || null, [tickets, ticketId]);
  const customer = useMemo(
    () => (ticket ? customers.find((c) => c.id === ticket.customerId) || null : null),
    [customers, ticket]
  );

  const activeAgents = useMemo(
    () => teamMembers.filter((m) => m.status === 'active' && m.uid),
    [teamMembers]
  );

  const [comments, setComments] = useState<TicketComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [commentVisibility, setCommentVisibility] = useState<'public' | 'internal'>('public');
  const [internalNotesDraft, setInternalNotesDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const [assistLoading, setAssistLoading] = useState(false);
  const [assistData, setAssistData] = useState<{
    suggestion: string;
    model: string;
    recalledMemories: Array<{ id: string; text: string; type: string }>;
    reflectionText: string | null;
  } | null>(null);

  const [csatRating, setCsatRating] = useState<number>(5);
  const [csatComment, setCsatComment] = useState('');

  const canEdit = isBusinessStaffRole(role);

  useEffect(() => {
    setInternalNotesDraft(ticket?.internalNotes || '');
    if (ticket?.satisfactionRating) {
      setCsatRating(ticket.satisfactionRating);
      setCsatComment(ticket.satisfactionComment || '');
    }
  }, [ticket]);

  useEffect(() => {
    if (!ticket) return;
    void listTicketComments(ticket.id, false)
      .then(setComments)
      .catch(() => {});
  }, [ticket]);

  if (!ticket) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-slate-950 dark:text-white">
          Support ticket not found
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/business/tickets')}
          className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
        >
          Back to Support Tickets
        </button>
      </div>
    );
  }

  const handleFieldUpdate = async (
    updates: Partial<
      Pick<SupportTicket, 'status' | 'priority' | 'assignedToUid' | 'dueDate' | 'internalNotes'>
    >,
    auditLabel: string
  ) => {
    if (!firebaseUser || !activeBusiness || !canEdit) return;
    setSaving(true);
    try {
      await updateSupportTicketRecord(ticket.id, updates);
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'ticket.updated',
        resourceType: 'ticket',
        resourceId: ticket.id,
        summary: auditLabel,
      });
      notify('Ticket updated.', 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to update ticket.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !activeBusiness || !commentText.trim() || !canEdit) return;
    setSaving(true);
    try {
      const added = await appendTicketComment({
        businessId: activeBusiness.id,
        ticketId: ticket.id,
        customerId: ticket.customerId,
        customerUid: ticket.customerUid || customer?.customerUid,
        authorUid: firebaseUser.uid,
        authorName: profile?.displayName || firebaseUser.displayName || 'Support Agent',
        authorRole: role,
        visibility: commentVisibility,
        content: commentText.trim(),
      });
      setComments((prev) => [...prev, added]);
      setCommentText('');
      notify(
        commentVisibility === 'public' ? 'Public reply posted to ticket.' : 'Internal note added.',
        'success'
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to add comment.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunAssist = async () => {
    if (!idToken || !activeBusiness) return;
    setAssistLoading(true);
    try {
      const res = await requestTicketAssistApi(idToken, {
        businessId: activeBusiness.id,
        customerId: ticket.customerId,
        customerName: customer?.fullName || 'Customer',
        ticketId: ticket.id,
        ticketTitle: ticket.title,
        ticketDescription: ticket.description,
        ticketStatus: ticket.status,
      });
      setAssistData(res);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'AI Assist failed.', 'error');
    } finally {
      setAssistLoading(false);
    }
  };

  const handleSaveCsat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !activeBusiness) return;
    setSaving(true);
    try {
      await updateSupportTicketRecord(ticket.id, {
        satisfactionRating: csatRating,
        satisfactionComment: csatComment.trim(),
      });
      notify('Customer satisfaction rating recorded.', 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to save CSAT.', 'error');
    } finally {
      setSaving(false);
    }
  };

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
          onClick={() => onNavigate('/business/tickets')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Support Tickets
        </button>

        <button
          type="button"
          onClick={() => void handleRunAssist()}
          disabled={assistLoading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          {assistLoading ? 'Analyzing History...' : 'Run Hindsight AI Assist'}
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Main Column */}
        <div className="xl:col-span-8 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-mono text-slate-400 dark:text-slate-500">
                  Ticket ID: {ticket.id}
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-950 dark:text-white font-display">
                  {ticket.title}
                </h2>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300">
                {ticket.status}
              </span>
            </div>

            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
              {ticket.description}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Category</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {ticket.category}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Priority</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {ticket.priority}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Created</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {ticket.createdAt ? new Date(ticket.createdAt).toLocaleString() : '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Last Updated</span>
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {ticket.updatedAt ? new Date(ticket.updatedAt).toLocaleString() : '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Hindsight AI Assist Result */}
          {assistData && (
            <div className="bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-800 dark:text-blue-300">
                  Hindsight AI Resolution Recommendation
                </p>
                <span className="text-[11px] font-mono text-blue-700 dark:text-blue-400">
                  {assistData.model}
                </span>
              </div>
              <div className="text-xs text-slate-800 dark:text-slate-200">
                <FormattedMessage text={assistData.suggestion} />
              </div>
              {assistData.reflectionText && (
                <div className="p-3 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-blue-100 dark:border-blue-900 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white mb-1">
                    Hindsight Pattern Reflection
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    {assistData.reflectionText}
                  </p>
                </div>
              )}
              {assistData.recalledMemories.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                    Recalled Customer Memories ({assistData.recalledMemories.length})
                  </p>
                  <ul className="space-y-1.5">
                    {assistData.recalledMemories.map((m) => (
                      <li
                        key={m.id}
                        className="text-xs p-2 rounded bg-white/80 dark:bg-slate-900/80 border border-blue-100 dark:border-blue-900 text-slate-700 dark:text-slate-300"
                      >
                        {m.text}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Ticket Comments & Timeline */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
              Ticket Updates & Internal Discussion ({comments.length})
            </h3>

            {comments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No comments posted on this ticket yet.
              </p>
            ) : (
              <ul className="space-y-3">
                {comments.map((cmt) => (
                  <li
                    key={cmt.id}
                    className={`p-3.5 rounded-lg border text-xs ${
                      cmt.visibility === 'internal'
                        ? 'bg-amber-50/60 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900'
                        : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {cmt.authorName}
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span
                          className={`px-2 py-0.5 rounded-full font-medium ${
                            cmt.visibility === 'internal'
                              ? 'bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-200'
                              : 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          {cmt.visibility === 'internal' ? 'Internal Note' : 'Public Reply'}
                        </span>
                        <span className="text-slate-400">
                          {cmt.createdAt ? new Date(cmt.createdAt).toLocaleString() : ''}
                        </span>
                      </div>
                    </div>
                    <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {cmt.content}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            {canEdit && (
              <form
                onSubmit={handlePostComment}
                className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-center gap-3">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Visibility:
                  </label>
                  <button
                    type="button"
                    onClick={() => setCommentVisibility('public')}
                    className={`px-2.5 py-1 text-xs rounded-md border ${
                      commentVisibility === 'public'
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Public Reply (Visible to Customer)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommentVisibility('internal')}
                    className={`px-2.5 py-1 text-xs rounded-md border ${
                      commentVisibility === 'internal'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Internal Team Note
                  </button>
                </div>

                <textarea
                  rows={3}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={
                    commentVisibility === 'public'
                      ? 'Write an update visible to the customer...'
                      : 'Write an internal troubleshooting note for your team...'
                  }
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving || !commentText.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    Post {commentVisibility === 'public' ? 'Public Update' : 'Internal Note'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        {/* Right Column: Customer Info, Controls & CSAT */}
        <div className="xl:col-span-4 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Customer Information
            </h3>
            {customer ? (
              <div className="space-y-1.5 text-xs">
                <p className="text-sm font-semibold text-slate-950 dark:text-white">
                  {customer.fullName}
                </p>
                <p className="text-slate-600 dark:text-slate-300">{customer.email}</p>
                <p className="text-slate-500 dark:text-slate-400">
                  {customer.company} • Tier: {customer.accountTier}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate(`/business/customers/${customer.id}`)}
                  className="mt-2 inline-block text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                >
                  View Full Customer Profile →
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Customer ID: {ticket.customerId}
              </p>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Workflow Controls
            </h3>

            <div>
              <label
                htmlFor="detail-status"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Ticket Status
              </label>
              <select
                id="detail-status"
                disabled={!canEdit || saving}
                value={ticket.status}
                onChange={(e) =>
                  void handleFieldUpdate(
                    { status: e.target.value as TicketStatus },
                    `Changed ticket "${ticket.title}" status to ${e.target.value}`
                  )
                }
                className="w-full px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                {ALL_TICKET_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="detail-priority"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Priority
              </label>
              <select
                id="detail-priority"
                disabled={!canEdit || saving}
                value={ticket.priority}
                onChange={(e) =>
                  void handleFieldUpdate(
                    { priority: e.target.value as TicketPriority },
                    `Changed ticket "${ticket.title}" priority to ${e.target.value}`
                  )
                }
                className="w-full px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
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
                htmlFor="detail-assignee"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Assigned Agent
              </label>
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                <select
                  id="detail-assignee"
                  disabled={!canEdit || saving}
                  value={ticket.assignedToUid || ''}
                  onChange={(e) =>
                    void handleFieldUpdate(
                      { assignedToUid: e.target.value },
                      `Assigned ticket "${ticket.title}"`
                    )
                  }
                  className="w-full px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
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
                htmlFor="detail-due"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Target Resolution Date
              </label>
              <input
                id="detail-due"
                type="date"
                disabled={!canEdit || saving}
                value={ticket.dueDate || ''}
                onChange={(e) =>
                  void handleFieldUpdate(
                    { dueDate: e.target.value },
                    `Updated due date on "${ticket.title}"`
                  )
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="detail-notes"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Pinned Internal Summary
              </label>
              <textarea
                id="detail-notes"
                rows={3}
                disabled={!canEdit || saving}
                value={internalNotesDraft}
                onChange={(e) => setInternalNotesDraft(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
              {canEdit && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    void handleFieldUpdate(
                      { internalNotes: internalNotesDraft },
                      `Updated internal notes on "${ticket.title}"`
                    )
                  }
                  className="mt-2 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Save Internal Notes
                </button>
              )}
            </div>
          </div>

          {/* CSAT Recording */}
          <form
            onSubmit={handleSaveCsat}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
          >
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Customer Satisfaction (CSAT)
            </h3>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((score) => (
                <button
                  key={score}
                  type="button"
                  onClick={() => setCsatRating(score)}
                  aria-label={`Rate ${score} stars`}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Star
                    className={`w-5 h-5 ${
                      score <= csatRating
                        ? 'text-amber-500 fill-amber-500'
                        : 'text-slate-300 dark:text-slate-600'
                    }`}
                  />
                </button>
              ))}
              <span className="ml-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                {csatRating} / 5
              </span>
            </div>
            <textarea
              rows={2}
              value={csatComment}
              onChange={(e) => setCsatComment(e.target.value)}
              placeholder="Optional customer feedback..."
              className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Record Satisfaction Rating
            </button>
          </form>
        </div>
      </div>
    </motion.div>
  );
}
