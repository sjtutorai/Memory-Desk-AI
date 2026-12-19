import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  ListChecks,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { motion } from 'motion/react';
import { FormattedMessage } from '../components/FormattedMessage';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import {
  draftInboxReplyApi,
  executeAIActionApi,
  retainInboxReplyApi,
  sendChatTurnApi,
  summarizeConversationApi,
} from '../services/apiClient';
import {
  appendAuditLog,
  appendConversationMessage,
  createConversationRecord,
  createSupportTicketRecord,
  subscribeConversationMessages,
} from '../services/firestoreService';
import {
  isBusinessStaffRole,
  type ChatMessage,
  type Conversation,
  type Customer,
  type MemoryActivityTelemetry,
  type ProposedAIAction,
} from '../types/domain';

interface SupportChatPageProps {
  customers: Customer[];
  conversations: Conversation[];
  initialCustomerId?: string;
  initialConversationId?: string;
  onRefresh: () => Promise<void>;
  onNavigate: (route: string) => void;
}

export function SupportChatPage({
  customers,
  conversations,
  initialCustomerId,
  initialConversationId,
  onRefresh,
  onNavigate,
}: SupportChatPageProps) {
  const { firebaseUser, profile, idToken, role, activeBusiness } = useAuth();
  const canOperate = isBusinessStaffRole(role);
  const { notify } = useToast();

  const [selectedCustomerId, setSelectedCustomerId] = useState(
    initialCustomerId || customers[0]?.id || ''
  );
  const [selectedConvId, setSelectedConvId] = useState(initialConversationId || '');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [convSummary, setConvSummary] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const [telemetry, setTelemetry] = useState<MemoryActivityTelemetry | null>(null);
  const [proposedActions, setProposedActions] = useState<ProposedAIAction[]>([]);
  const [executedActionMap, setExecutedActionMap] = useState<Record<string, string>>({});
  const [executingActionId, setExecutingActionId] = useState<string | null>(null);
  const [toolsCalled, setToolsCalled] = useState<string[]>([]);
  const [recommendedNextActions, setRecommendedNextActions] = useState<string[]>([]);
  const [reasoningSummary, setReasoningSummary] = useState<string>('');
  const [injectionWarning, setInjectionWarning] = useState(false);

  // Human-reviewed AI suggested response draft
  const [draftingReply, setDraftingReply] = useState(false);
  const [suggestedDraft, setSuggestedDraft] = useState('');
  const [sendingSuggested, setSendingSuggested] = useState(false);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || customers[0] || null,
    [customers, selectedCustomerId]
  );

  const customerConvs = useMemo(
    () =>
      selectedCustomer
        ? conversations.filter((c) => c.customerId === selectedCustomer.id)
        : [],
    [conversations, selectedCustomer]
  );

  const activeConv = useMemo(
    () => customerConvs.find((c) => c.id === selectedConvId) || null,
    [customerConvs, selectedConvId]
  );

  useEffect(() => {
    if (initialCustomerId && customers.some((c) => c.id === initialCustomerId)) {
      setSelectedCustomerId(initialCustomerId);
    } else if (!selectedCustomerId && customers.length > 0) {
      setSelectedCustomerId(customers[0].id);
    }
  }, [customers, selectedCustomerId, initialCustomerId]);

  useEffect(() => {
    if (customerConvs.length > 0) {
      if (!customerConvs.some((c) => c.id === selectedConvId)) {
        setSelectedConvId(customerConvs[0].id);
      }
    } else {
      setSelectedConvId('');
      setMessages([]);
    }
  }, [customerConvs, selectedConvId]);

  useEffect(() => {
    setConvSummary(null);
    setSuggestedDraft('');
  }, [selectedConvId]);

  // Real-time Firestore listener for live conversation messages
  useEffect(() => {
    if (!selectedConvId) {
      setMessages([]);
      return;
    }
    setLoadingMessages(true);
    const unsub = subscribeConversationMessages(
      selectedConvId,
      (msgs) => {
        setMessages(msgs);
        setLoadingMessages(false);
      },
      (err) => {
        setLoadingMessages(false);
        notify(err, 'error');
      }
    );
    return () => unsub();
  }, [selectedConvId, notify]);

  const handleNewConversation = async () => {
    if (!selectedCustomer || !firebaseUser || !activeBusiness || !canOperate) return;
    try {
      const conv = await createConversationRecord({
        businessId: activeBusiness.id,
        customerId: selectedCustomer.id,
        customerUid: selectedCustomer.customerUid,
        ownerUid: firebaseUser.uid,
        assignedToUid: firebaseUser.uid,
        title: `Support Session — ${new Date().toLocaleDateString()}`,
        channel: 'Web Chat',
      });
      await onRefresh();
      setSelectedConvId(conv.id);
      setMessages([]);
      setTelemetry(null);
      setProposedActions([]);
      setToolsCalled([]);
      setRecommendedNextActions([]);
      setReasoningSummary('');
      setConvSummary(null);
      setSuggestedDraft('');
      notify('Started new conversation session.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create conversation.', 'error');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !selectedCustomer || !firebaseUser || !activeBusiness || !canOperate) {
      return;
    }

    const textToSend = inputText.trim();
    setInputText('');
    setSending(true);
    setInjectionWarning(false);

    try {
      let convId = selectedConvId;
      let currentCount = messages.length;
      if (!convId) {
        const newConv = await createConversationRecord({
          businessId: activeBusiness.id,
          customerId: selectedCustomer.id,
          customerUid: selectedCustomer.customerUid,
          ownerUid: firebaseUser.uid,
          assignedToUid: firebaseUser.uid,
          title: textToSend.slice(0, 80),
          channel: 'Web Chat',
        });
        convId = newConv.id;
        setSelectedConvId(convId);
        currentCount = 0;
      }

      const token = idToken || (await firebaseUser.getIdToken());
      await appendConversationMessage({
        conversationId: convId,
        businessId: activeBusiness.id,
        customerId: selectedCustomer.id,
        customerUid: selectedCustomer.customerUid,
        senderType: 'customer',
        senderUid: selectedCustomer.customerUid || firebaseUser.uid,
        senderName: selectedCustomer.fullName,
        content: textToSend,
        retainedToHindsight: selectedCustomer.memoryConsent,
        nextMessageCount: currentCount + 1,
      });

      const aiRes = await sendChatTurnApi(token, {
        businessId: activeBusiness.id,
        customerId: selectedCustomer.id,
        customerUid: selectedCustomer.customerUid,
        customerName: selectedCustomer.fullName,
        conversationId: convId,
        message: textToSend,
        memoryConsent: selectedCustomer.memoryConsent,
        recentTranscript: messages.slice(-6).map((m) => ({
          sender: m.senderType,
          content: m.content,
        })),
      });

      if (aiRes.injectionDetected) {
        setInjectionWarning(true);
      }

      await appendConversationMessage({
        conversationId: convId,
        businessId: activeBusiness.id,
        customerId: selectedCustomer.id,
        customerUid: selectedCustomer.customerUid,
        senderType: 'ai_agent',
        senderUid: firebaseUser.uid,
        senderName: `${activeBusiness.name} AI Agent`,
        content: aiRes.reply,
        recalledMemoriesCount: aiRes.telemetry.recalledCount,
        retainedToHindsight: selectedCustomer.memoryConsent,
        model: aiRes.model,
        nextMessageCount: currentCount + 2,
      });

      setTelemetry(aiRes.telemetry);
      setProposedActions(aiRes.proposedActions || []);
      setToolsCalled(aiRes.toolsCalled || []);
      setRecommendedNextActions(aiRes.recommendedNextActions || []);
      setReasoningSummary(aiRes.reasoningSummary || '');
      setSuggestedDraft(aiRes.reply);
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to process AI support turn.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDraftResponse = async () => {
    if (!selectedCustomer || !selectedConvId || !firebaseUser || !activeBusiness) return;
    setDraftingReply(true);
    try {
      const token = idToken || (await firebaseUser.getIdToken());
      const res = await draftInboxReplyApi(token, {
        businessId: activeBusiness.id,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.fullName,
        conversationId: selectedConvId,
        conversationTitle: activeConv?.title || 'Support Conversation',
        messages: messages.map((m) => ({ sender: m.senderType, content: m.content })),
      });
      setSuggestedDraft(res.suggestedReply);
      setConvSummary(res.summary);
      setRecommendedNextActions(res.recommendedActions || []);
      setTelemetry((prev) => ({
        bankId: prev?.bankId || selectedCustomer.hindsightBankId,
        recalledCount: res.recalledMemories.length,
        recalledMemories: res.recalledMemories,
        entities: prev?.entities || [],
        reflectionText: res.reflectionText,
        retainedDocumentId: prev?.retainedDocumentId || null,
      }));
      notify('Suggested agent response drafted from Hindsight context.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to draft response.', 'error');
    } finally {
      setDraftingReply(false);
    }
  };

  const handleSendReviewedResponse = async () => {
    if (
      !selectedCustomer ||
      !selectedConvId ||
      !firebaseUser ||
      !activeBusiness ||
      !suggestedDraft.trim() ||
      !canOperate
    ) {
      return;
    }
    setSendingSuggested(true);
    try {
      const token = idToken || (await firebaseUser.getIdToken());
      const text = suggestedDraft.trim();
      await appendConversationMessage({
        conversationId: selectedConvId,
        businessId: activeBusiness.id,
        customerId: selectedCustomer.id,
        customerUid: selectedCustomer.customerUid,
        senderType: 'human_agent',
        senderUid: firebaseUser.uid,
        senderName: profile?.displayName || firebaseUser.displayName || 'Support Agent',
        content: text,
        retainedToHindsight: selectedCustomer.memoryConsent,
        nextMessageCount: (activeConv?.messageCount || messages.length) + 1,
        nextStatus: 'active',
      });
      if (selectedCustomer.memoryConsent) {
        await retainInboxReplyApi(token, {
          businessId: activeBusiness.id,
          customerId: selectedCustomer.id,
          customerName: selectedCustomer.fullName,
          conversationId: selectedConvId,
          content: text,
        }).catch(() => {});
      }
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'agent_reviewed_reply_sent',
        resourceType: 'conversation',
        resourceId: selectedConvId,
        summary: `Approved and sent reviewed response to ${selectedCustomer.fullName}`,
      });
      setSuggestedDraft('');
      notify('Reviewed response sent to customer conversation.', 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to send reviewed response.', 'error');
    } finally {
      setSendingSuggested(false);
    }
  };

  const handleConfirmAction = async (proposal: ProposedAIAction) => {
    if (!firebaseUser || !canOperate) return;
    setExecutingActionId(proposal.actionId);
    try {
      const token = idToken || (await firebaseUser.getIdToken());
      const res = await executeAIActionApi(token, {
        toolName: proposal.toolName,
        args: proposal.args,
      });
      setExecutedActionMap((prev) => ({
        ...prev,
        [proposal.actionId]: res.summary,
      }));
      notify(res.summary, 'success');
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to execute confirmed AI action.', 'error');
    } finally {
      setExecutingActionId(null);
    }
  };

  const handleSummarizeConversation = async () => {
    if (!selectedCustomer || !selectedConvId || !firebaseUser || !activeBusiness || messages.length === 0) {
      return;
    }
    setSummarizing(true);
    try {
      const token = idToken || (await firebaseUser.getIdToken());
      const res = await summarizeConversationApi(token, {
        businessId: activeBusiness.id,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.fullName,
        conversationId: selectedConvId,
        conversationTitle: activeConv?.title || 'Support Conversation',
        messages: messages.map((m) => ({ sender: m.senderType, content: m.content })),
      });
      setConvSummary(res.summary);
      notify('Generated AI conversation summary.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to summarize conversation.', 'error');
    } finally {
      setSummarizing(false);
    }
  };

  const handleEscalateToHuman = async () => {
    if (!selectedCustomer || !firebaseUser || !activeBusiness || !canOperate) return;
    setEscalating(true);
    try {
      const lastCustomerMsg =
        [...messages].reverse().find((m) => m.senderType === 'customer')?.content ||
        'Customer issue escalated from AI Support Agent.';
      const ticket = await createSupportTicketRecord(firebaseUser.uid, {
        businessId: activeBusiness.id,
        customerId: selectedCustomer.id,
        customerUid: selectedCustomer.customerUid,
        conversationId: selectedConvId || undefined,
        title: `Escalated Case — ${selectedCustomer.fullName}`,
        description: lastCustomerMsg,
        category: 'Other',
        priority: 'High',
        status: 'Escalated',
        assignedToUid: firebaseUser.uid,
        internalNotes: telemetry?.reflectionText
          ? `Hindsight Reflection Context:\n${telemetry.reflectionText}`
          : 'Escalated from AI Support Agent console.',
      });
      await appendAuditLog({
        businessId: activeBusiness.id,
        actorUid: firebaseUser.uid,
        actorEmail: firebaseUser.email || '',
        action: 'human_escalation_created',
        resourceType: 'ticket',
        resourceId: ticket.id,
        summary: `Escalated conversation for ${selectedCustomer.fullName} to ticket ${ticket.id}`,
      });
      notify('Conversation escalated to Support Tickets.', 'success');
      await onRefresh();
      onNavigate(`/business/tickets/${ticket.id}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Escalation failed.', 'error');
    } finally {
      setEscalating(false);
    }
  };

  const handleCopyMessage = async (msgId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(msgId);
      window.setTimeout(() => setCopiedMsgId(null), 1500);
    } catch {
      notify('Unable to copy text to clipboard.', 'error');
    }
  };

  if (customers.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-12 text-center">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          No customers in this business yet
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Add a customer in the Customers module or let customers connect with your invite code (
          {activeBusiness?.inviteCode}) to start using AI Support Agent.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/business/customers')}
          className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
        >
          Go to Customers
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Live Transcript, Action Confirmation & Human-Reviewed Draft */}
      <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col min-h-[680px]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Select customer"
              value={selectedCustomer?.id || ''}
              onChange={(e) => {
                setSelectedCustomerId(e.target.value);
                setSelectedConvId('');
                setTelemetry(null);
                setProposedActions([]);
                setToolsCalled([]);
                setRecommendedNextActions([]);
                setSuggestedDraft('');
              }}
              className="px-3 py-2 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} ({c.company})
                </option>
              ))}
            </select>

            <select
              aria-label="Select conversation"
              value={selectedConvId}
              onChange={(e) => setSelectedConvId(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 max-w-[230px]"
            >
              {customerConvs.length === 0 ? (
                <option value="">New Conversation</option>
              ) : (
                customerConvs.map((conv) => (
                  <option key={conv.id} value={conv.id}>
                    {conv.title}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {messages.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => void handleDraftResponse()}
                  disabled={draftingReply}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-lg whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  {draftingReply ? 'Drafting...' : 'Draft Response'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSummarizeConversation()}
                  disabled={summarizing}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  {summarizing ? 'Summarizing...' : 'Summarize'}
                </button>
              </>
            )}
            {canOperate && (
              <>
                <button
                  type="button"
                  onClick={() => void handleNewConversation()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  New Chat
                </button>
                <button
                  type="button"
                  onClick={() => void handleEscalateToHuman()}
                  disabled={escalating}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-950/70 rounded-lg whitespace-nowrap"
                >
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  {escalating ? 'Escalating...' : 'Escalate'}
                </button>
              </>
            )}
          </div>
        </div>

        {injectionWarning && (
          <div className="px-5 py-2.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 flex items-center gap-2 text-xs text-red-900 dark:text-red-300">
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
            <span>
              Prompt-injection pattern detected in customer message and neutralized before Gemini &amp;
              Hindsight execution.
            </span>
          </div>
        )}

        {convSummary && (
          <div className="px-5 py-3 bg-blue-50/70 dark:bg-blue-950/30 border-b border-blue-200 dark:border-blue-900 text-xs">
            <p className="font-semibold text-blue-950 dark:text-blue-300 mb-1">
              AI Conversation Summary
            </p>
            <div className="text-slate-800 dark:text-slate-200">
              <FormattedMessage text={convSummary} />
            </div>
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[430px]">
          {loadingMessages ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="py-16 text-center text-slate-500 dark:text-slate-400">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Assist {selectedCustomer?.fullName}
              </p>
              <p className="mt-1 text-xs max-w-md mx-auto">
                Enter a customer complaint or question below. MemoryDesk recalls facts from
                isolated bank <span className="font-mono">{selectedCustomer?.hindsightBankId}</span>{' '}
                and drafts grounded responses and ticket actions.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isCustomer = msg.senderType === 'customer';
              const isHuman = msg.senderType === 'human_agent';
              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16 }}
                  className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                      isCustomer
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                        : isHuman
                        ? 'bg-emerald-700 text-white'
                        : 'bg-blue-700 text-white'
                    }`}
                  >
                    <FormattedMessage text={msg.content} inverted={!isCustomer} />
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] font-mono text-slate-400">
                    <span>
                      {isCustomer
                        ? selectedCustomer?.fullName
                        : isHuman
                        ? msg.senderName || 'Human Support Agent'
                        : 'AI Support Agent'}
                      {msg.createdAt
                        ? ` · ${new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''}
                      {msg.senderType === 'ai_agent' && msg.recalledMemoriesCount !== undefined
                        ? ` · recalled ${msg.recalledMemoriesCount}`
                        : ''}
                    </span>
                    {!isCustomer && (
                      <button
                        type="button"
                        onClick={() => void handleCopyMessage(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        {copiedMsgId === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-500" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        )}
                        {copiedMsgId === msg.id ? 'Copied' : 'Copy'}
                      </button>
                    )}
                  </div>
                </motion.div>
              );
            })
          )}

          {sending && (
            <div className="flex items-center gap-2.5 text-xs text-blue-700 dark:text-blue-400 font-medium">
              <span className="typing-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span>Recalling Hindsight memory &amp; analyzing with Gemini...</span>
            </div>
          )}
        </div>

        {/* AI Proposed Backend Tool Actions */}
        {proposedActions.length > 0 && (
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 space-y-2.5">
            <p className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
              Authorized AI Ticket Actions (Confirmation Required)
            </p>
            <div className="space-y-2">
              {proposedActions.map((act) => {
                const doneSummary = executedActionMap[act.actionId];
                const isRunning = executingActionId === act.actionId;
                return (
                  <div
                    key={act.actionId}
                    className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white">{act.label}</p>
                      <p className="text-slate-600 dark:text-slate-400 mt-0.5">{act.reason}</p>
                    </div>
                    {doneSummary ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold shrink-0">
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        {doneSummary}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => void handleConfirmAction(act)}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg whitespace-nowrap shrink-0"
                      >
                        {isRunning ? 'Executing...' : 'Confirm & Execute'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Human Review & Send Suggested Response */}
        {suggestedDraft && (
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-emerald-900 dark:text-emerald-300">
                Review &amp; Send Suggested Agent Response
              </span>
              <button
                type="button"
                onClick={() => setSuggestedDraft('')}
                className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Dismiss
              </button>
            </div>
            <textarea
              rows={3}
              aria-label="Review suggested response before sending"
              value={suggestedDraft}
              onChange={(e) => setSuggestedDraft(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-emerald-300 dark:border-emerald-800 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={sendingSuggested || !suggestedDraft.trim()}
                onClick={() => void handleSendReviewedResponse()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                {sendingSuggested ? 'Sending...' : 'Approve & Send to Customer Inbox'}
              </button>
            </div>
          </div>
        )}

        {/* Message Composer */}
        <form onSubmit={handleSend} className="p-4 border-t border-slate-200 dark:border-slate-800 flex gap-3">
          <label htmlFor="support-chat-input" className="sr-only">
            Customer message or support prompt
          </label>
          <input
            id="support-chat-input"
            type="text"
            disabled={!canOperate}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={`Enter message or inquiry for ${selectedCustomer?.fullName || 'customer'}...`}
            className="flex-1 px-4 py-2.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={!canOperate || sending || !inputText.trim()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 dark:disabled:bg-slate-700 rounded-lg whitespace-nowrap"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            {sending ? 'Processing...' : 'Ask AI'}
          </button>
        </form>
      </div>

      {/* Right Column: Hindsight Recall Context + Next Actions + AI Reasoning */}
      <aside className="lg:col-span-4 space-y-5">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
                <BrainCircuit className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                Hindsight Recall Context
              </h2>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate max-w-[210px]">
                {selectedCustomer?.hindsightBankId}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-blue-700 dark:text-blue-400 font-semibold">
              {telemetry ? `${telemetry.recalledCount} recalled` : 'Idle'}
            </span>
          </div>

          {!selectedCustomer?.memoryConsent && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200">
              Memory retention is disabled for this customer (opt-out).
            </div>
          )}

          {!telemetry ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Send a message or click Draft Response to inspect live Hindsight recalled facts,
              reflection synthesis, and recommended next actions.
            </p>
          ) : (
            <div className="space-y-4 text-xs">
              {telemetry.recallLatencyMs !== undefined && (
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums space-y-1">
                  <div>recall_latency: {telemetry.recallLatencyMs ?? 0} ms</div>
                  <div>retain_latency: {telemetry.retainLatencyMs ?? 0} ms</div>
                </div>
              )}

              {telemetry.reflectionText && (
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white mb-1.5">
                    Hindsight Reflection
                  </p>
                  <div className="p-3 rounded-lg bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-slate-800 dark:text-slate-200">
                    <FormattedMessage text={telemetry.reflectionText} />
                  </div>
                </div>
              )}

              <div>
                <p className="font-semibold text-slate-900 dark:text-white mb-1.5">
                  Prior Recalled Interactions ({telemetry.recalledMemories.length})
                </p>
                {telemetry.recalledMemories.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">
                    No prior facts matched yet for this customer.
                  </p>
                ) : (
                  <ul className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                    {telemetry.recalledMemories.map((m) => (
                      <li
                        key={m.id}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50"
                      >
                        <span className="font-mono text-[10px] text-blue-700 dark:text-blue-400 block mb-0.5">
                          {m.type}
                        </span>
                        <span className="text-slate-800 dark:text-slate-200 leading-snug block">
                          {m.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Recommended Next Actions & Reasoning */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs">
          <div>
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              Recommended Next Actions
            </h3>
            {recommendedNextActions.length === 0 ? (
              <p className="mt-1.5 text-slate-500 dark:text-slate-400">
                Action recommendations appear after Gemini analyzes the conversation and customer
                memory.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 list-disc list-inside text-slate-700 dark:text-slate-300">
                {recommendedNextActions.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
              AI Reasoning &amp; Tools
            </h3>
            <p className="mt-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
              {reasoningSummary || 'Gemini reasoning & tool execution summary appears after each turn.'}
            </p>
            {toolsCalled.length > 0 && (
              <p className="mt-2 font-mono text-[11px] text-blue-700 dark:text-blue-400">
                Tools called: {toolsCalled.join(', ')}
              </p>
            )}
          </div>
        </section>
      </aside>
    </div>
  );
}
