import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BrainCircuit,
  FileText,
  Inbox as InboxIcon,
  Mail,
  MessageSquare,
  Search,
  Send,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { FormattedMessage } from '../components/FormattedMessage';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import {
  draftInboxReplyApi,
  retainInboxReplyApi,
  summarizeConversationApi,
} from '../services/apiClient';
import {
  appendAuditLog,
  appendConversationMessage,
  subscribeConversationMessages,
  updateConversationRecord,
} from '../services/firestoreService';
import {
  isBusinessStaffRole,
  type BusinessMembership,
  type ChatMessage,
  type Conversation,
  type Customer,
  type RecalledMemoryItem,
} from '../types/domain';

interface InboxPageProps {
  customers: Customer[];
  conversations: Conversation[];
  teamMembers: BusinessMembership[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNavigate: (route: string) => void;
}

const CHANNELS: Array<'All' | Conversation['channel']> = [
  'All',
  'Web Chat',
  'Email',
  'Portal',
  'API',
];

const CONV_STATUSES: Array<'All' | Conversation['status']> = [
  'All',
  'active',
  'pending_agent',
  'resolved',
  'archived',
];

export function InboxPage({
  customers,
  conversations,
  teamMembers,
  loading,
  onRefresh,
  onNavigate,
}: InboxPageProps) {
  const { firebaseUser, profile, idToken, role, activeBusiness } = useAuth();
  const canEdit = isBusinessStaffRole(role);
  const { notify } = useToast();

  const [channelFilter, setChannelFilter] = useState<'All' | Conversation['channel']>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | Conversation['status']>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedConvId, setSelectedConvId] = useState<string>(conversations[0]?.id || '');

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [summarizing, setSummarizing] = useState(false);

  const [threadSummary, setThreadSummary] = useState<string | null>(null);
  const [priorInteractions, setPriorInteractions] = useState<RecalledMemoryItem[]>([]);
  const [reflectionNote, setReflectionNote] = useState<string | null>(null);
  const [recommendedActions, setRecommendedActions] = useState<string[]>([]);

  const customerMap = useMemo(() => {
    const map = new Map<string, Customer>();
    for (const c of customers) map.set(c.id, c);
    return map;
  }, [customers]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (channelFilter !== 'All' && conv.channel !== channelFilter) return false;
      if (statusFilter !== 'All' && conv.status !== statusFilter) return false;
      if (!q) return true;
      const cust = customerMap.get(conv.customerId);
      return (
        conv.title.toLowerCase().includes(q) ||
        conv.id.toLowerCase().includes(q) ||
        (cust?.fullName || '').toLowerCase().includes(q) ||
        (cust?.email || '').toLowerCase().includes(q) ||
        (cust?.company || '').toLowerCase().includes(q)
      );
    });
  }, [conversations, channelFilter, statusFilter, searchQuery, customerMap]);

  useEffect(() => {
    if (!selectedConvId && filteredConversations.length > 0) {
      setSelectedConvId(filteredConversations[0].id);
    } else if (
      selectedConvId &&
      !conversations.some((c) => c.id === selectedConvId) &&
      filteredConversations.length > 0
    ) {
      setSelectedConvId(filteredConversations[0].id);
    }
  }, [selectedConvId, conversations, filteredConversations]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) || null,
    [conversations, selectedConvId]
  );

  const activeCustomer = useMemo(
    () => (activeConversation ? customerMap.get(activeConversation.customerId) || null : null),
    [activeConversation, customerMap]
  );

  useEffect(() => {
    setThreadSummary(null);
    setPriorInteractions([]);
    setReflectionNote(null);
    setRecommendedActions([]);
  }, [selectedConvId]);

  // Real-time message subscription for live customer inbox updates
  useEffect(() => {
    if (!activeConversation) {
      setMessages([]);
      return;
    }
    setLoadingMessages(true);
    const unsub = subscribeConversationMessages(
      activeConversation.id,
      (list) => {
        setMessages(list);
        setLoadingMessages(false);
      },
      () => {
        setMessages([]);
        setLoadingMessages(false);
      }
    );
    return () => unsub();
  }, [activeConversation]);

  const handleUpdateConversation = async (
    updates: Partial<Pick<Conversation, 'status' | 'assignedToUid'>>,
    auditAction: string
  ) => {
    if (!activeConversation || !firebaseUser || !activeBusiness || !canEdit) return;
    try {
      await updateConversationRecord(activeConversation.id, updates);
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: auditAction,
        resourceType: 'conversation',
        resourceId: activeConversation.id,
        summary: `Updated conversation ${activeConversation.id}: ${JSON.stringify(updates)}`,
      });
      notify('Conversation updated.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to update conversation.', 'error');
    }
  };

  const handleSendHumanReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !activeConversation ||
      !activeCustomer ||
      !firebaseUser ||
      !activeBusiness ||
      !replyText.trim() ||
      !canEdit
    ) {
      return;
    }
    setSendingReply(true);
    const content = replyText.trim();
    try {
      await appendConversationMessage({
        conversationId: activeConversation.id,
        businessId: activeBusiness.id,
        customerId: activeCustomer.id,
        customerUid: activeCustomer.customerUid,
        senderType: 'human_agent',
        senderUid: firebaseUser.uid,
        senderName: profile?.displayName || firebaseUser.displayName || 'Support Agent',
        content,
        retainedToHindsight: activeCustomer.memoryConsent,
        nextMessageCount: (activeConversation.messageCount || messages.length) + 1,
        nextStatus: 'active',
      });

      if (idToken && activeCustomer.memoryConsent) {
        await retainInboxReplyApi(idToken, {
          businessId: activeBusiness.id,
          customerId: activeCustomer.id,
          customerName: activeCustomer.fullName,
          conversationId: activeConversation.id,
          content,
        }).catch(() => {});
      }

      setReplyText('');
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'inbox_reply_sent',
        resourceType: 'conversation',
        resourceId: activeConversation.id,
        summary: `Sent agent reply in ${activeConversation.channel} thread ${activeConversation.id}`,
      });
      notify('Reply sent to customer.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to send reply.', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  const handleGenerateSuggestedReply = async () => {
    if (!activeConversation || !activeCustomer || !firebaseUser || !activeBusiness || !canEdit) {
      return;
    }
    setGeneratingAi(true);
    try {
      const token = idToken || (await firebaseUser.getIdToken());
      const res = await draftInboxReplyApi(token, {
        businessId: activeBusiness.id,
        customerId: activeCustomer.id,
        customerName: activeCustomer.fullName,
        conversationId: activeConversation.id,
        conversationTitle: activeConversation.title,
        messages: messages.map((m) => ({ sender: m.senderType, content: m.content })),
      });
      setReplyText(res.suggestedReply);
      setThreadSummary(res.summary);
      setPriorInteractions(res.recalledMemories || []);
      setReflectionNote(res.reflectionText);
      setRecommendedActions(res.recommendedActions || []);
      notify(
        `Drafted reply with ${res.recalledMemories.length} prior Hindsight interactions loaded.`,
        'info'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'AI draft generation failed.', 'error');
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleSummarize = async () => {
    if (!activeConversation || !activeCustomer || !firebaseUser || !activeBusiness || !canEdit) {
      return;
    }
    setSummarizing(true);
    try {
      const token = idToken || (await firebaseUser.getIdToken());
      const res = await summarizeConversationApi(token, {
        businessId: activeBusiness.id,
        customerId: activeCustomer.id,
        customerName: activeCustomer.fullName,
        conversationId: activeConversation.id,
        conversationTitle: activeConversation.title,
        messages: messages.map((m) => ({ sender: m.senderType, content: m.content })),
      });
      setThreadSummary(res.summary);
      notify('Conversation summary generated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to summarize thread.', 'error');
    } finally {
      setSummarizing(false);
    }
  };

  const renderChannelIcon = (channel: Conversation['channel']) => {
    if (channel === 'Email') return <Mail className="w-3.5 h-3.5" aria-hidden="true" />;
    return <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />;
  };

  const activeStaff = useMemo(
    () => teamMembers.filter((tm) => tm.status === 'active' || tm.uid),
    [teamMembers]
  );

  return (
    <div className="space-y-5">
      {/* Live Inbox Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
          <InboxIcon className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-slate-950 dark:text-white">
            Customer Inbox · Real-Time Updates
          </span>
          <span className="text-slate-400">·</span>
          <span>{conversations.length} total conversation(s)</span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/business/agent')}
          className="text-blue-700 dark:text-blue-400 font-semibold hover:underline"
        >
          Open AI Support Agent
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Thread Queue */}
        <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search customer conversations"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer, email, or subject..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Filter by channel"
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value as 'All' | Conversation['channel'])}
                className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                {CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All Channels' : c}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'All' | Conversation['status'])}
                className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                {CONV_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s === 'All' ? 'All Statuses' : s.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="p-4 space-y-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-16 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
              ))}
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No conversations match the selected filters.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
              {filteredConversations.map((conv) => {
                const cust = customerMap.get(conv.customerId);
                const selected = conv.id === activeConversation?.id;
                return (
                  <li key={conv.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedConvId(conv.id)}
                      className={`w-full text-left px-4 py-3.5 transition-colors ${
                        selected
                          ? 'bg-blue-50/70 dark:bg-blue-950/40 border-l-2 border-l-blue-700'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                          {renderChannelIcon(conv.channel)}
                          {conv.channel}
                        </span>
                        <span
                          className={`font-semibold ${
                            conv.status === 'pending_agent'
                              ? 'text-amber-700 dark:text-amber-400'
                              : conv.status === 'resolved'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-blue-700 dark:text-blue-400'
                          }`}
                        >
                          {conv.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-semibold text-slate-950 dark:text-white truncate">
                        {conv.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {cust ? `${cust.fullName} · ${cust.company}` : conv.customerId} ·{' '}
                        <span className="tabular-nums">{conv.messageCount}</span> msgs
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right Conversation Detail & Prior Context */}
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col min-h-[600px]">
          {!activeConversation ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-xs text-slate-500 dark:text-slate-400">
              <AlertCircle className="w-6 h-6 text-slate-400 mb-2" aria-hidden="true" />
              <p>Select a customer conversation or start one in AI Support Agent.</p>
              <button
                type="button"
                onClick={() => onNavigate('/business/agent')}
                className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                Open AI Support Agent
              </button>
            </div>
          ) : (
            <>
              <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {activeConversation.id} · {activeConversation.channel}
                    </p>
                    <h2 className="text-base font-bold text-slate-950 dark:text-white font-display">
                      {activeConversation.title}
                    </h2>
                    {activeCustomer && (
                      <button
                        type="button"
                        onClick={() => onNavigate(`/business/customers/${activeCustomer.id}`)}
                        className="mt-1 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                      >
                        {activeCustomer.fullName} ({activeCustomer.email})
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Conversation status"
                      disabled={!canEdit}
                      value={activeConversation.status}
                      onChange={(e) =>
                        void handleUpdateConversation(
                          { status: e.target.value as Conversation['status'] },
                          'inbox_status_updated'
                        )
                      }
                      className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      <option value="active">Active</option>
                      <option value="pending_agent">Pending Agent</option>
                      <option value="resolved">Resolved</option>
                      <option value="archived">Archived</option>
                    </select>

                    <div className="inline-flex items-center gap-1">
                      <UserCheck className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                      <select
                        aria-label="Assign conversation"
                        disabled={!canEdit}
                        value={activeConversation.assignedToUid || ''}
                        onChange={(e) =>
                          void handleUpdateConversation(
                            { assignedToUid: e.target.value },
                            'inbox_reassigned'
                          )
                        }
                        className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      >
                        <option value="">Unassigned</option>
                        {activeStaff.map((tm) => (
                          <option key={tm.id} value={tm.uid || tm.id}>
                            {tm.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        disabled={summarizing || messages.length === 0}
                        onClick={() => void handleSummarize()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        {summarizing ? 'Summarizing...' : 'Summarize'}
                      </button>
                    )}
                  </div>
                </div>

                {threadSummary && (
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300">
                    <span className="font-semibold text-slate-950 dark:text-white block mb-1">
                      AI Summary
                    </span>
                    <FormattedMessage text={threadSummary} />
                  </div>
                )}

                {(priorInteractions.length > 0 || reflectionNote) && (
                  <div className="p-3 rounded-lg bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs space-y-2">
                    <p className="font-semibold text-blue-950 dark:text-blue-300 flex items-center gap-1.5">
                      <BrainCircuit className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                      Previous Relevant Interactions ({priorInteractions.length})
                    </p>
                    {reflectionNote && (
                      <p className="text-slate-700 dark:text-slate-300">{reflectionNote}</p>
                    )}
                    {priorInteractions.length > 0 && (
                      <ul className="space-y-1 list-disc list-inside text-slate-700 dark:text-slate-300">
                        {priorInteractions.slice(0, 4).map((mem) => (
                          <li key={mem.id}>{mem.text}</li>
                        ))}
                      </ul>
                    )}
                    {recommendedActions.length > 0 && (
                      <p className="text-[11px] font-medium text-blue-800 dark:text-blue-300">
                        Next actions: {recommendedActions.join(' · ')}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Message Feed */}
              <div className="flex-1 p-5 space-y-3 max-h-[380px] overflow-y-auto">
                {loadingMessages ? (
                  <div className="h-24 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />
                ) : messages.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No messages recorded in this thread yet.
                  </p>
                ) : (
                  messages.map((m) => (
                    <motion.div
                      key={m.id}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`p-3.5 rounded-lg border text-xs ${
                        m.senderType === 'customer'
                          ? 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                          : m.senderType === 'ai_agent'
                          ? 'bg-blue-50/60 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900'
                          : 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400 mb-1">
                        <span>
                          {m.senderType === 'customer'
                            ? activeCustomer?.fullName || m.senderName || 'Customer'
                            : m.senderType === 'ai_agent'
                            ? `AI Agent (${m.recalledMemoriesCount ?? 0} Hindsight memories)`
                            : m.senderName || 'Human Support Agent'}
                        </span>
                        <span>{m.createdAt ? new Date(m.createdAt).toLocaleString() : ''}</span>
                      </div>
                      <div className="text-slate-800 dark:text-slate-200">
                        <FormattedMessage text={m.content} />
                      </div>
                    </motion.div>
                  ))
                )}
              </div>

              {/* Human Reply Composer + AI Hindsight Draft */}
              {canEdit && (
                <form
                  onSubmit={handleSendHumanReply}
                  className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
                >
                  <textarea
                    rows={3}
                    aria-label="Reply to customer conversation"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Write a reply or click 'Draft AI Reply & Recall History' to review an AI-suggested response..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={generatingAi}
                      onClick={() => void handleGenerateSuggestedReply()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/30"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      {generatingAi ? 'Recalling Hindsight...' : 'Draft AI Reply & Recall History'}
                    </button>

                    <button
                      type="submit"
                      disabled={sendingReply || !replyText.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-800 disabled:bg-slate-300 rounded-lg"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      {sendingReply ? 'Sending...' : 'Send Reply to Customer'}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
