import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Building2,
  CheckCircle2,
  KeyRound,
  Link2Off,
  MessageSquare,
  MessageSquarePlus,
  Monitor,
  Moon,
  Plus,
  Search,
  Send,
  Star,
  Sun,
  Ticket,
  UserCircle,
  Wrench,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormattedMessage } from '../components/FormattedMessage';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import { executeAIActionApi, sendChatTurnApi } from '../services/apiClient';
import {
  appendConversationMessage,
  appendTicketComment,
  connectCustomerToBusiness,
  createConversationRecord,
  createSupportTicketRecord,
  disconnectCustomerBusiness,
  findBusinessByInviteCode,
  listTicketComments,
  subscribeConversationMessages,
  updateSupportTicketRecord,
} from '../services/firestoreService';
import {
  ALL_ISSUE_CATEGORIES,
  type Business,
  type ChatMessage,
  type Conversation,
  type Customer,
  type CustomerConnection,
  type ProposedAIAction,
  type SupportTicket,
  type TicketComment,
  type TicketPriority,
} from '../types/domain';
import { validateTicketInput } from '../utils/validation';

interface CustomerPortalPagesProps {
  route: string;
  connections: CustomerConnection[];
  approvedBusinesses: Business[];
  customerRecords: Customer[];
  conversations: Conversation[];
  tickets: SupportTicket[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onNavigate: (route: string) => void;
}

export function CustomerPortalPages({
  route,
  connections,
  approvedBusinesses,
  customerRecords,
  conversations,
  tickets,
  loading,
  onRefresh,
  onNavigate,
}: CustomerPortalPagesProps) {
  const { firebaseUser, profile, idToken, updateMyProfile } = useAuth();
  const { theme, setTheme } = useTheme();
  const { notify } = useToast();

  // Business Connection State
  const [directorySearch, setDirectorySearch] = useState('');
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [connectingBizId, setConnectingBizId] = useState<string | null>(null);
  const [joiningCode, setJoiningCode] = useState(false);
  const [disconnectTarget, setDisconnectTarget] = useState<CustomerConnection | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  // AI Chat & Conversations State
  const [selectedBizId, setSelectedBizId] = useState('');
  const [selectedConvId, setSelectedConvId] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [proposedActions, setProposedActions] = useState<ProposedAIAction[]>([]);
  const [executingActionId, setExecutingActionId] = useState<string | null>(null);
  const [convSearch, setConvSearch] = useState('');

  // Support Tickets State
  const [showNewTicketModal, setShowNewTicketModal] = useState(false);
  const [ticketBizId, setTicketBizId] = useState('');
  const [ticketTitle, setTicketTitle] = useState('');
  const [ticketDesc, setTicketDesc] = useState('');
  const [ticketCat, setTicketCat] = useState<SupportTicket['category']>('Connectivity');
  const [ticketPriority, setTicketPriority] = useState<TicketPriority>('Medium');
  const [creatingTicket, setCreatingTicket] = useState(false);

  const [selectedTicketId, setSelectedTicketId] = useState('');
  const [ticketComments, setTicketComments] = useState<TicketComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [csatScore, setCsatScore] = useState(5);
  const [csatNote, setCsatNote] = useState('');
  const [savingCsat, setSavingCsat] = useState(false);

  // Profile State
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    setDisplayName(profile?.displayName || '');
    setPhone(profile?.phone || '');
  }, [profile]);

  const connectedBizIds = useMemo(
    () => new Set(connections.map((c) => c.businessId)),
    [connections]
  );

  const activeConnection = useMemo(() => {
    if (selectedBizId) {
      const hit = connections.find((c) => c.businessId === selectedBizId);
      if (hit) return hit;
    }
    return connections[0] || null;
  }, [connections, selectedBizId]);

  useEffect(() => {
    if (!selectedBizId && connections[0]) {
      setSelectedBizId(connections[0].businessId);
    }
  }, [connections, selectedBizId]);

  useEffect(() => {
    if (!ticketBizId && connections[0]) {
      setTicketBizId(connections[0].businessId);
    }
  }, [connections, ticketBizId]);

  const activeCustomerRecord = useMemo(() => {
    if (!activeConnection) return null;
    return (
      customerRecords.find(
        (r) => r.id === activeConnection.customerId || r.businessId === activeConnection.businessId
      ) || null
    );
  }, [activeConnection, customerRecords]);

  const bizConversations = useMemo(() => {
    if (!activeConnection) return conversations;
    return conversations.filter((c) => c.businessId === activeConnection.businessId);
  }, [conversations, activeConnection]);

  useEffect(() => {
    if (route === '/customer/chat') {
      if (bizConversations.length > 0 && !bizConversations.some((c) => c.id === selectedConvId)) {
        setSelectedConvId(bizConversations[0].id);
      } else if (bizConversations.length === 0) {
        setSelectedConvId('');
      }
    } else if (route === '/customer/conversations') {
      if (conversations.length > 0 && !conversations.some((c) => c.id === selectedConvId)) {
        setSelectedConvId(conversations[0].id);
      }
    }
  }, [route, bizConversations, conversations, selectedConvId]);

  useEffect(() => {
    if (!selectedConvId) {
      setMessages([]);
      return;
    }
    setLoadingMessages(true);
    const unsubscribe = subscribeConversationMessages(
      selectedConvId,
      (items) => {
        setMessages(items);
        setLoadingMessages(false);
      },
      () => {
        setLoadingMessages(false);
      }
    );
    return unsubscribe;
  }, [selectedConvId]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t.id === selectedTicketId) || tickets[0] || null,
    [tickets, selectedTicketId]
  );

  useEffect(() => {
    if (!selectedTicket) {
      setTicketComments([]);
      return;
    }
    if (selectedTicket.satisfactionRating) {
      setCsatScore(selectedTicket.satisfactionRating);
      setCsatNote(selectedTicket.satisfactionComment || '');
    } else {
      setCsatScore(5);
      setCsatNote('');
    }
    // Strictly pass publicOnly = true to satisfy Firestore customer read rules
    void listTicketComments(selectedTicket.id, true)
      .then(setTicketComments)
      .catch(() => setTicketComments([]));
  }, [selectedTicket]);

  const businessLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of connections) map.set(c.businessId, c.businessName);
    for (const b of approvedBusinesses) map.set(b.id, b.name);
    return map;
  }, [connections, approvedBusinesses]);

  const filteredDirectory = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    return approvedBusinesses.filter((b) => {
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.country.toLowerCase().includes(q)
      );
    });
  }, [approvedBusinesses, directorySearch]);

  const handleConnectBusiness = async (
    business: Business,
    connectionType: 'directory' | 'invite_code'
  ) => {
    if (!firebaseUser) return;
    setConnectingBizId(business.id);
    try {
      await connectCustomerToBusiness({
        business,
        customerUid: firebaseUser.uid,
        customerName:
          profile?.displayName ||
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'Customer',
        customerEmail: firebaseUser.email || '',
        connectionType,
      });
      notify(`Connected to ${business.name}.`, 'success');
      setSelectedBizId(business.id);
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to connect to business.', 'error');
    } finally {
      setConnectingBizId(null);
    }
  };

  const handleJoinByInviteCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCodeInput.trim()) return;
    setJoiningCode(true);
    try {
      const biz = await findBusinessByInviteCode(inviteCodeInput);
      if (!biz) {
        notify('No approved business matches that invite code.', 'error');
        return;
      }
      await handleConnectBusiness(biz, 'invite_code');
      setInviteCodeInput('');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Invite code lookup failed.', 'error');
    } finally {
      setJoiningCode(false);
    }
  };

  const handleDisconnect = async () => {
    if (!disconnectTarget) return;
    setDisconnecting(true);
    try {
      await disconnectCustomerBusiness(disconnectTarget.id);
      notify(`Disconnected from ${disconnectTarget.businessName}.`, 'success');
      setDisconnectTarget(null);
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to disconnect.', 'error');
    } finally {
      setDisconnecting(false);
    }
  };

  const handleStartNewChat = async () => {
    if (!firebaseUser || !activeConnection) return;
    try {
      const created = await createConversationRecord({
        businessId: activeConnection.businessId,
        customerId: activeConnection.customerId,
        customerUid: firebaseUser.uid,
        ownerUid: firebaseUser.uid,
        title: `${activeConnection.businessName} Support Chat`,
        channel: 'Portal',
      });
      setSelectedConvId(created.id);
      setProposedActions([]);
      await onRefresh();
      notify('New support conversation started.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not start conversation.', 'error');
    }
  };

  const handleSendChat = async (e: React.FormEvent, useAi = true) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !firebaseUser || !idToken) return;

    const targetConv = selectedConvId
      ? conversations.find((c) => c.id === selectedConvId) || null
      : null;
    const bizId = targetConv?.businessId || activeConnection?.businessId;
    const custId = targetConv?.customerId || activeConnection?.customerId;
    if (!bizId || !custId) {
      notify('Please connect to a business first.', 'error');
      return;
    }

    setSendingChat(true);
    setChatInput('');
    try {
      let convId = targetConv?.id || '';
      let baseCount = messages.length;
      if (!convId) {
        const created = await createConversationRecord({
          businessId: bizId,
          customerId: custId,
          customerUid: firebaseUser.uid,
          ownerUid: firebaseUser.uid,
          title: text.slice(0, 80),
          channel: 'Portal',
        });
        convId = created.id;
        setSelectedConvId(convId);
        baseCount = 0;
      }

      const senderName =
        profile?.displayName || firebaseUser.displayName || firebaseUser.email || 'Customer';

      await appendConversationMessage({
        conversationId: convId,
        businessId: bizId,
        customerId: custId,
        customerUid: firebaseUser.uid,
        senderType: 'customer',
        senderUid: firebaseUser.uid,
        senderName,
        content: text,
        nextMessageCount: baseCount + 1,
      });

      if (useAi) {
        const recentTranscript = messages.slice(-6).map((m) => ({
          sender: m.senderName || m.senderType,
          content: m.content,
        }));

        const aiRes = await sendChatTurnApi(idToken, {
          businessId: bizId,
          customerId: custId,
          customerUid: firebaseUser.uid,
          customerName: senderName,
          conversationId: convId,
          message: text,
          memoryConsent: activeCustomerRecord?.memoryConsent ?? true,
          recentTranscript,
        });

        await appendConversationMessage({
          conversationId: convId,
          businessId: bizId,
          customerId: custId,
          customerUid: firebaseUser.uid,
          senderType: 'ai_agent',
          senderName: `${businessLookup.get(bizId) || 'Business'} AI Support`,
          content: aiRes.reply,
          recalledMemoriesCount: aiRes.telemetry.recalledCount,
          retainedToHindsight: Boolean(aiRes.telemetry.retainedDocumentId),
          model: aiRes.model,
          nextMessageCount: baseCount + 2,
        });

        setProposedActions(aiRes.proposedActions || []);
      }

      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Message delivery failed.', 'error');
    } finally {
      setSendingChat(false);
    }
  };

  const handleConfirmAction = async (action: ProposedAIAction) => {
    if (!idToken) return;
    setExecutingActionId(action.actionId);
    try {
      const res = await executeAIActionApi(idToken, {
        toolName: action.toolName,
        args: action.args,
      });
      setProposedActions((prev) => prev.filter((a) => a.actionId !== action.actionId));
      notify(res.summary, 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to execute action.', 'error');
    } finally {
      setExecutingActionId(null);
    }
  };

  const handleCreateSupportRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const conn = connections.find((c) => c.businessId === ticketBizId) || connections[0];
    if (!conn) {
      notify('Connect to a business before submitting a support request.', 'error');
      return;
    }

    const err = validateTicketInput({
      customerId: conn.customerId,
      title: ticketTitle,
      description: ticketDesc,
    });
    if (err) {
      notify(err, 'error');
      return;
    }

    setCreatingTicket(true);
    try {
      const created = await createSupportTicketRecord(firebaseUser.uid, {
        businessId: conn.businessId,
        customerId: conn.customerId,
        customerUid: firebaseUser.uid,
        title: ticketTitle,
        description: ticketDesc,
        category: ticketCat,
        priority: ticketPriority,
        status: 'New',
      });
      setShowNewTicketModal(false);
      setTicketTitle('');
      setTicketDesc('');
      setSelectedTicketId(created.id);
      notify(`Support request ${created.id} submitted.`, 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to submit support request.', 'error');
    } finally {
      setCreatingTicket(false);
    }
  };

  const handlePostPublicComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !selectedTicket || !commentText.trim()) return;
    setPostingComment(true);
    try {
      const added = await appendTicketComment({
        businessId: selectedTicket.businessId,
        ticketId: selectedTicket.id,
        customerId: selectedTicket.customerId,
        customerUid: firebaseUser.uid,
        authorUid: firebaseUser.uid,
        authorName: profile?.displayName || firebaseUser.displayName || 'Customer',
        authorRole: 'customer',
        visibility: 'public',
        content: commentText.trim(),
      });
      setTicketComments((prev) => [...prev, added]);
      setCommentText('');
      notify('Reply added to support ticket.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to post reply.', 'error');
    } finally {
      setPostingComment(false);
    }
  };

  const handleSubmitCsat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;
    setSavingCsat(true);
    try {
      await updateSupportTicketRecord(selectedTicket.id, {
        satisfactionRating: csatScore,
        satisfactionComment: csatNote.trim(),
      });
      notify('Thank you for rating your support experience.', 'success');
      await onRefresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save rating.', 'error');
    } finally {
      setSavingCsat(false);
    }
  };

  const handleSaveCustomerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      notify('Full name is required.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      await updateMyProfile({ displayName, phone });
      notify('Customer profile updated.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  // ==================== 1. CUSTOMER HOME ====================
  if (route === '/customer/home') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="space-y-6"
      >
        {/* Summary Banner */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-950 dark:text-white font-display">
              Welcome back, {profile?.displayName || firebaseUser?.displayName || 'Customer'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Connect to approved businesses below, chat with their AI Support Agent powered by
              Hindsight memory, or track your open support requests.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('/customer/chat')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <Bot className="w-3.5 h-3.5" aria-hidden="true" />
              AI Support Chat
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/customer/tickets')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Ticket className="w-3.5 h-3.5" aria-hidden="true" />
              My Support Tickets ({tickets.length})
            </button>
          </div>
        </div>

        {/* Invite Code + Connected Businesses */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-5 space-y-6">
            <form
              onSubmit={handleJoinByInviteCode}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                  Connect via Business Invite Code
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Received an invite code from a business support team? Enter it to link your
                account instantly.
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value)}
                  placeholder="e.g. NORT-4X9K2A"
                  className="flex-1 px-3 py-2 text-xs font-mono uppercase border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={joiningCode || !inviteCodeInput.trim()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
                >
                  {joiningCode ? 'Joining...' : 'Connect'}
                </button>
              </div>
            </form>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                Connected Businesses ({connections.length})
              </h3>
              {loading ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">Loading connections...</p>
              ) : connections.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  You have not connected to any businesses yet. Pick an approved business from the
                  directory or use an invite code.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {connections.map((conn) => (
                    <li
                      key={conn.id}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-950 dark:text-white truncate">
                          {conn.businessName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Connected via {conn.connectionType.replace('_', ' ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBizId(conn.businessId);
                            onNavigate('/customer/chat');
                          }}
                          className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md"
                        >
                          Chat
                        </button>
                        <button
                          type="button"
                          onClick={() => setDisconnectTarget(conn)}
                          aria-label={`Disconnect from ${conn.businessName}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-md"
                        >
                          <Link2Off className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Approved Business Directory */}
          <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                  Approved Business Directory ({approvedBusinesses.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Discover verified organizations active on MemoryDesk AI.
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={directorySearch}
                  onChange={(e) => setDirectorySearch(e.target.value)}
                  placeholder="Search businesses..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {filteredDirectory.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                No approved businesses match your search yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredDirectory.map((biz) => {
                  const isConnected = connectedBizIds.has(biz.id);
                  return (
                    <div
                      key={biz.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start gap-3">
                          {biz.logoUrl ? (
                            <img
                              src={biz.logoUrl}
                              alt={`${biz.name} logo`}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <span className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-bold flex items-center justify-center shrink-0">
                              <Building2 className="w-4 h-4" aria-hidden="true" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-950 dark:text-white truncate">
                              {biz.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {biz.category} • {biz.city}, {biz.country}
                            </p>
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                          {biz.description}
                        </p>
                      </div>

                      {isConnected ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBizId(biz.id);
                            onNavigate('/customer/chat');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Connected — Open Chat
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={connectingBizId === biz.id}
                          onClick={() => void handleConnectBusiness(biz, 'directory')}
                          className="inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
                        >
                          {connectingBizId === biz.id ? 'Connecting...' : 'Connect Business'}
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <ConfirmDialog
          open={Boolean(disconnectTarget)}
          title="Disconnect from Business"
          description={`Disconnect your account from ${disconnectTarget?.businessName || ''}?`}
          confirmLabel="Disconnect"
          destructive
          loading={disconnecting}
          onConfirm={() => void handleDisconnect()}
          onCancel={() => setDisconnectTarget(null)}
        />
      </motion.div>
    );
  }

  // ==================== 2. AI SUPPORT CHAT ====================
  if (route === '/customer/chat') {
    if (connections.length === 0) {
      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <Bot className="w-9 h-9 text-slate-300 dark:text-slate-600 mx-auto" aria-hidden="true" />
          <h2 className="text-base font-semibold text-slate-950 dark:text-white">
            Connect to a business to start chatting
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Choose an approved business from your Home directory or enter an invite code to chat
            with their persistent Hindsight-powered AI Support Agent.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/customer/home')}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            Find a Business
          </button>
        </div>
      );
    }

    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="grid grid-cols-1 xl:grid-cols-12 gap-6"
      >
        {/* Business & Thread Picker */}
        <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4 h-fit">
          <div>
            <label
              htmlFor="cust-chat-biz"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Connected Business
            </label>
            <select
              id="cust-chat-biz"
              value={activeConnection?.businessId || ''}
              onChange={(e) => {
                setSelectedBizId(e.target.value);
                setSelectedConvId('');
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              {connections.map((c) => (
                <option key={c.id} value={c.businessId}>
                  {c.businessName}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => void handleStartNewChat()}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
            New Support Conversation
          </button>

          <div className="space-y-1.5 max-h-80 overflow-y-auto">
            {bizConversations.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                Send your first message to begin a support thread.
              </p>
            ) : (
              bizConversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedConvId(c.id)}
                  className={`w-full text-left p-3 rounded-lg border text-xs transition-colors ${
                    c.id === selectedConvId
                      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <p className="font-semibold text-slate-950 dark:text-white truncate">{c.title}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {c.lastMessagePreview || 'No messages yet'}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Live AI Chat Window */}
        <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col h-[640px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                {activeConnection?.businessName} — AI Support Agent
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Remembers your past issues & troubleshooting context automatically via Hindsight
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {loadingMessages ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-8">
                Loading messages...
              </p>
            ) : messages.length === 0 ? (
              <div className="text-center py-12 space-y-2">
                <Bot className="w-8 h-8 text-blue-700/60 mx-auto" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  Ask anything about your account or issue
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Every interaction is remembered securely for this business so you never have to
                  repeat yourself.
                </p>
              </div>
            ) : (
              messages.map((m) => {
                const isCustomerMsg = m.senderType === 'customer';
                return (
                  <div
                    key={m.id}
                    className={`flex ${isCustomerMsg ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-xl px-4 py-3 text-xs ${
                        isCustomerMsg
                          ? 'bg-blue-700 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <p
                        className={`text-[10px] font-semibold mb-1 ${
                          isCustomerMsg ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {m.senderName ||
                          (isCustomerMsg
                            ? 'You'
                            : m.senderType === 'human_agent'
                            ? 'Human Support Agent'
                            : 'AI Support Agent')}
                      </p>
                      <FormattedMessage text={m.content} inverted={isCustomerMsg} />
                    </div>
                  </div>
                );
              })
            )}

            {proposedActions.length > 0 && (
              <div className="space-y-2 pt-2">
                {proposedActions.map((act) => (
                  <div
                    key={act.actionId}
                    className="p-3.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-blue-950 dark:text-blue-200 flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                        {act.label}
                      </p>
                      <p className="text-blue-800 dark:text-blue-300 mt-0.5">{act.reason}</p>
                    </div>
                    <button
                      type="button"
                      disabled={executingActionId === act.actionId}
                      onClick={() => void handleConfirmAction(act)}
                      className="px-3 py-1.5 font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md shrink-0"
                    >
                      {executingActionId === act.actionId ? 'Creating...' : 'Confirm'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => void handleSendChat(e, true)}
            className="p-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={`Message ${activeConnection?.businessName || 'support'}...`}
              className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={sendingChat || !chatInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              {sendingChat ? 'Sending...' : 'Send'}
            </button>
          </form>
        </div>
      </motion.div>
    );
  }

  // ==================== 3. MY CONVERSATIONS ====================
  if (route === '/customer/conversations') {
    const filteredConvs = conversations.filter((c) => {
      const q = convSearch.trim().toLowerCase();
      if (!q) return true;
      const bizName = businessLookup.get(c.businessId) || '';
      return (
        c.title.toLowerCase().includes(q) ||
        bizName.toLowerCase().includes(q) ||
        (c.lastMessagePreview || '').toLowerCase().includes(q)
      );
    });
    const activeConv = conversations.find((c) => c.id === selectedConvId) || filteredConvs[0] || null;

    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="grid grid-cols-1 xl:grid-cols-12 gap-6"
      >
        <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 h-fit">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={convSearch}
              onChange={(e) => setConvSearch(e.target.value)}
              placeholder="Search your conversations..."
              className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          {filteredConvs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              No conversations yet. Start a chat in AI Support Chat.
            </p>
          ) : (
            <ul className="space-y-1.5 max-h-[520px] overflow-y-auto">
              {filteredConvs.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedConvId(c.id)}
                    className={`w-full text-left p-3 rounded-lg border text-xs transition-colors ${
                      c.id === activeConv?.id
                        ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-950 dark:text-white truncate">
                        {c.title}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                        {c.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-blue-700 dark:text-blue-400 mt-0.5">
                      {businessLookup.get(c.businessId) || c.businessId}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {c.lastMessagePreview || `${c.messageCount} messages`}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col h-[600px] overflow-hidden">
          {!activeConv ? (
            <div className="m-auto text-center p-8 space-y-2">
              <MessageSquare
                className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                Select a conversation to view messages
              </p>
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                    {activeConv.title}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {businessLookup.get(activeConv.businessId) || activeConv.businessId} •{' '}
                    {activeConv.status}
                  </p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {messages.map((m) => {
                  const isMine = m.senderType === 'customer';
                  return (
                    <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[82%] rounded-xl px-4 py-3 text-xs ${
                          isMine
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <p
                          className={`text-[10px] font-semibold mb-1 ${
                            isMine ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {m.senderName || (isMine ? 'You' : 'Support Team')}
                        </p>
                        <FormattedMessage text={m.content} inverted={isMine} />
                      </div>
                    </div>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => void handleSendChat(e, true)}
                className="p-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Write a follow-up message..."
                  className="flex-1 px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={sendingChat || !chatInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  Send
                </button>
              </form>
            </>
          )}
        </div>
      </motion.div>
    );
  }

  // ==================== 4. MY SUPPORT TICKETS ====================
  if (route === '/customer/tickets') {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-950 dark:text-white">
              My Support Tickets ({tickets.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Submit support requests and track live status updates from connected businesses.
            </p>
          </div>
          <button
            type="button"
            disabled={connections.length === 0}
            onClick={() => setShowNewTicketModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-400 rounded-lg"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Submit Support Request
          </button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden h-fit">
            {tickets.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Ticket
                  className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto"
                  aria-hidden="true"
                />
                <p className="text-xs font-medium text-slate-900 dark:text-white">
                  No support tickets submitted yet
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
                {tickets.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedTicketId(t.id)}
                      className={`w-full text-left p-4 text-xs transition-colors ${
                        t.id === selectedTicket?.id
                          ? 'bg-blue-50/70 dark:bg-blue-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-slate-400">{t.id}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                          {t.status}
                        </span>
                      </div>
                      <p className="font-semibold text-slate-950 dark:text-white mt-1 truncate">
                        {t.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {businessLookup.get(t.businessId) || t.businessId} • {t.priority} Priority
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            {!selectedTicket ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-12">
                Select a ticket on the left or submit a new support request.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-mono text-slate-400">
                      Ticket ID: {selectedTicket.id} •{' '}
                      {businessLookup.get(selectedTicket.businessId) || selectedTicket.businessId}
                    </p>
                    <h3 className="text-lg font-bold text-slate-950 dark:text-white mt-0.5">
                      {selectedTicket.title}
                    </h3>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300">
                    {selectedTicket.status}
                  </span>
                </div>

                <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {selectedTicket.description}
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Priority</span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {selectedTicket.priority}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Created</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {selectedTicket.createdAt
                        ? new Date(selectedTicket.createdAt).toLocaleDateString()
                        : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Updated</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {selectedTicket.updatedAt
                        ? new Date(selectedTicket.updatedAt).toLocaleDateString()
                        : '—'}
                    </span>
                  </div>
                </div>

                {/* Public Ticket Replies */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Ticket Replies ({ticketComments.length})
                  </h4>

                  {ticketComments.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No public updates posted yet.
                    </p>
                  ) : (
                    <ul className="space-y-2.5 max-h-60 overflow-y-auto">
                      {ticketComments.map((c) => (
                        <li
                          key={c.id}
                          className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {c.authorName}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {c.createdAt ? new Date(c.createdAt).toLocaleString() : ''}
                            </span>
                          </div>
                          <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                            {c.content}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}

                  <form onSubmit={handlePostPublicComment} className="flex gap-2">
                    <input
                      type="text"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Add a reply for the support team..."
                      className="flex-1 px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={postingComment || !commentText.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      Reply
                    </button>
                  </form>
                </div>

                {/* CSAT Feedback on Resolved/Closed tickets */}
                {(selectedTicket.status === 'Resolved' || selectedTicket.status === 'Closed') && (
                  <form
                    onSubmit={handleSubmitCsat}
                    className="p-4 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-2.5"
                  >
                    <p className="text-xs font-semibold text-emerald-950 dark:text-emerald-200">
                      Rate Your Resolution Experience
                    </p>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((score) => (
                        <button
                          key={score}
                          type="button"
                          onClick={() => setCsatScore(score)}
                          aria-label={`Rate ${score} stars`}
                          className="p-1"
                        >
                          <Star
                            className={`w-5 h-5 ${
                              score <= csatScore
                                ? 'text-amber-500 fill-amber-500'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={csatNote}
                      onChange={(e) => setCsatNote(e.target.value)}
                      placeholder="Optional feedback about your support experience..."
                      className="w-full px-3 py-1.5 text-xs border border-emerald-200 dark:border-emerald-800 rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={savingCsat}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                    >
                      {savingCsat ? 'Submitting...' : 'Submit Rating'}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>

        {/* Submit Request Modal */}
        <AnimatePresence>
          {showNewTicketModal && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="cust-new-tkt"
            >
              <motion.form
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                onSubmit={handleCreateSupportRequest}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl"
              >
                <h3
                  id="cust-new-tkt"
                  className="text-base font-semibold text-slate-950 dark:text-white"
                >
                  Submit Support Request
                </h3>

                <div>
                  <label
                    htmlFor="ct-biz"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Business *
                  </label>
                  <select
                    id="ct-biz"
                    value={ticketBizId}
                    onChange={(e) => setTicketBizId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {connections.map((c) => (
                      <option key={c.id} value={c.businessId}>
                        {c.businessName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="ct-title"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Subject *
                  </label>
                  <input
                    id="ct-title"
                    type="text"
                    required
                    value={ticketTitle}
                    onChange={(e) => setTicketTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="ct-cat"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Category
                    </label>
                    <select
                      id="ct-cat"
                      value={ticketCat}
                      onChange={(e) => setTicketCat(e.target.value as SupportTicket['category'])}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      {ALL_ISSUE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="ct-prio"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Priority
                    </label>
                    <select
                      id="ct-prio"
                      value={ticketPriority}
                      onChange={(e) => setTicketPriority(e.target.value as TicketPriority)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    >
                      {(['Low', 'Medium', 'High', 'Critical'] as TicketPriority[]).map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ct-desc"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Description *
                  </label>
                  <textarea
                    id="ct-desc"
                    rows={4}
                    required
                    value={ticketDesc}
                    onChange={(e) => setTicketDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowNewTicketModal(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingTicket}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    {creatingTicket ? 'Submitting...' : 'Submit Request'}
                  </button>
                </div>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    );
  }

  // ==================== 5. MY PROFILE ====================
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="grid grid-cols-1 lg:grid-cols-12 gap-6"
    >
      <form
        onSubmit={handleSaveCustomerProfile}
        className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
      >
        <div className="flex items-center gap-2">
          <UserCircle className="w-5 h-5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
            Customer Profile
          </h2>
        </div>

        <div>
          <label
            htmlFor="cp-email"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Email Address
          </label>
          <input
            id="cp-email"
            type="email"
            disabled
            value={profile?.email || firebaseUser?.email || ''}
            className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400"
          />
        </div>

        <div>
          <label
            htmlFor="cp-name"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Full Name
          </label>
          <input
            id="cp-name"
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label
            htmlFor="cp-phone"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Phone Number
          </label>
          <input
            id="cp-phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
          />
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
        >
          {savingProfile ? 'Saving...' : 'Save Profile'}
        </button>
      </form>

      <div className="lg:col-span-6 space-y-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
          <h2 className="text-sm font-semibold text-slate-950 dark:text-white">Theme Mode</h2>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { mode: 'light', label: 'Light', icon: Sun },
                { mode: 'dark', label: 'Dark', icon: Moon },
                { mode: 'system', label: 'System', icon: Monitor },
              ] as Array<{
                mode: ThemeMode;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
              }>
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => setTheme(opt.mode)}
                  className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium rounded-lg border ${
                    theme === opt.mode
                      ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-600 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
          <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
            Connected Businesses ({connections.length})
          </h2>
          {connections.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No active business connections.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {connections.map((c) => (
                <li
                  key={c.id}
                  className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between"
                >
                  <span className="font-medium text-slate-900 dark:text-white">
                    {c.businessName}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {c.connectionType.replace('_', ' ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </motion.div>
  );
}
