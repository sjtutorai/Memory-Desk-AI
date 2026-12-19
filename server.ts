import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { logAIActivity } from './server/aiLogger';
import { confirmAndExecuteProposedAction } from './server/businessTools';
import { orchestrateSupportChatTurn } from './server/chatOrchestrator';
import {
  checkHindsightHealth,
  ensureHindsightRunning,
  stopHindsightServer,
} from './server/hindsightManager';
import {
  deleteCustomerBank,
  recallCustomerContext,
  reflectCustomerContext,
  retainCustomerInteraction,
} from './server/hindsightService';
import {
  generateInboxDraftReply,
  generateTicketAssist,
  getAvailableProviders,
  getConfiguredGeminiModel,
  summarizeConversationWithGemini,
} from './server/llmProvider';
import {
  assertCustomerBankId,
  createRateLimiter,
  loadFirebaseConfig,
  requireAuth,
  requireBusinessStaff,
  verifyTenantCustomerAccess,
  type AuthenticatedRequest,
} from './server/security';
import { isPlatformOperatorRole } from './src/types/domain';

const PORT = Number(process.env.PORT || 3000);
const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const aiRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 40 });

// Public minimal health check (no secrets)
app.get('/api/health', async (_req, res) => {
  const hindsight = await checkHindsightHealth();
  const providers = getAvailableProviders();
  res.json({
    status: hindsight.healthy ? 'ok' : 'starting',
    hindsight: { healthy: hindsight.healthy, version: hindsight.version },
    geminiConfigured: providers.gemini,
  });
});

// Integration status check (detailed diagnostics for platform operators)
app.get('/api/integrations/status', requireAuth, async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser!;
  const hindsight = await checkHindsightHealth();
  const providers = getAvailableProviders();
  const firebaseCfg = loadFirebaseConfig();
  const isOperator = isPlatformOperatorRole(user.role);

  res.json({
    gemini: {
      configured: providers.gemini,
      model: providers.geminiModel,
    },
    hindsight: {
      healthy: hindsight.healthy,
      mode: hindsight.mode,
      version: hindsight.version,
      ...(isOperator ? { baseUrl: hindsight.baseUrl, error: hindsight.error } : {}),
    },
    firebase: {
      configured: Boolean(firebaseCfg),
      ...(isOperator
        ? {
            projectId: firebaseCfg?.projectId || null,
            databaseId: firebaseCfg?.firestoreDatabaseId || '(default)',
          }
        : {}),
    },
  });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = (req as AuthenticatedRequest).authUser!;
  res.json({
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    emailVerified: user.emailVerified,
    role: user.role,
    portalType: user.portalType,
    businessId: user.businessId || null,
  });
});

// AI Support Chat turn (Business Staff Copilot OR Customer Self-Service Chat)
app.post('/api/chat/respond', requireAuth, aiRateLimiter, async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser!;
  const start = Date.now();
  const {
    businessId,
    customerId,
    customerUid,
    customerName,
    conversationId,
    message,
    memoryConsent,
    recentTranscript,
  } = req.body as {
    businessId?: string;
    customerId?: string;
    customerUid?: string;
    customerName?: string;
    conversationId?: string;
    message?: string;
    memoryConsent?: boolean;
    recentTranscript?: Array<{ sender: string; content: string }>;
  };

  if (!businessId || !customerId || !customerName || !conversationId || !message?.trim()) {
    res.status(400).json({
      error: 'businessId, customerId, customerName, conversationId, and message are required.',
    });
    return;
  }

  const access = await verifyTenantCustomerAccess({
    user,
    businessId,
    customerId,
    allowCustomerSelf: true,
  });
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  try {
    const result = await orchestrateSupportChatTurn({
      user,
      businessId,
      businessName: access.businessName,
      customerId,
      customerUid,
      customerName: customerName.slice(0, 120),
      conversationId: conversationId.slice(0, 128),
      message,
      memoryConsent: memoryConsent !== false,
      recentTranscript,
    });
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to generate AI response.';
    await logAIActivity({
      idToken: user.idToken,
      businessId,
      actorUid: user.uid,
      customerId,
      conversationId,
      operationType: 'chat_completion',
      model: getConfiguredGeminiModel(),
      status: 'failed',
      latencyMs: Date.now() - start,
      summary: `AI chat turn failed for ${customerName}`,
      errorMessage: msg,
    });
    console.error('[api/chat/respond]', msg);
    res.status(500).json({ error: msg });
  }
});

// Confirmation endpoint for AI-proposed ticket operations
app.post('/api/chat/execute-action', requireAuth, async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser!;
  const { toolName, args } = req.body as {
    toolName?: string;
    args?: Record<string, unknown>;
  };
  if (!toolName || !args) {
    res.status(400).json({ error: 'toolName and args are required.' });
    return;
  }
  try {
    const executed = await confirmAndExecuteProposedAction(user, { toolName, args });
    res.json(executed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Action execution failed.';
    await logAIActivity({
      idToken: user.idToken,
      businessId: typeof args.businessId === 'string' ? args.businessId : undefined,
      actorUid: user.uid,
      customerId: typeof args.customerId === 'string' ? args.customerId : undefined,
      operationType: 'tool_execution',
      model: getConfiguredGeminiModel(),
      status: 'failed',
      latencyMs: 0,
      toolName,
      summary: `Confirmed action "${toolName}" failed`,
      errorMessage: msg,
    });
    res.status(400).json({ error: msg });
  }
});

// Draft suggested reply + summary + next actions for Human Support Agents in Inbox / AI Support Agent
app.post('/api/inbox/draft-reply', requireAuth, requireBusinessStaff, aiRateLimiter, async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser!;
  const start = Date.now();
  const { businessId, customerId, customerName, conversationId, conversationTitle, messages } = req.body as {
    businessId?: string;
    customerId?: string;
    customerName?: string;
    conversationId?: string;
    conversationTitle?: string;
    messages?: Array<{ sender: string; content: string }>;
  };

  if (!businessId || !customerId || !customerName || !conversationId) {
    res.status(400).json({
      error: 'businessId, customerId, customerName, and conversationId are required.',
    });
    return;
  }

  const access = await verifyTenantCustomerAccess({
    user,
    businessId,
    customerId,
    allowCustomerSelf: false,
  });
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  try {
    assertCustomerBankId(businessId, customerId);
    const querySeed =
      Array.isArray(messages) && messages.length > 0
        ? messages
            .slice(-3)
            .map((m) => m.content)
            .join(' ')
            .slice(0, 600)
        : conversationTitle || 'customer issue history';

    const recallRes = await recallCustomerContext({
      businessId,
      customerId,
      query: querySeed,
    }).catch(() => ({ recalledMemories: [], entities: [], latencyMs: 0 }));

    let reflectionText: string | null = null;
    if (recallRes.recalledMemories.length >= 2) {
      const refl = await reflectCustomerContext({
        businessId,
        customerId,
        query: `Prior interactions, preferences, and attempted fixes relevant to: ${querySeed}`,
      }).catch(() => ({ text: null }));
      reflectionText = refl.text;
    }

    const draft = await generateInboxDraftReply({
      businessName: access.businessName,
      customerName: customerName.slice(0, 120),
      conversationTitle: (conversationTitle || 'Support Thread').slice(0, 200),
      messages: Array.isArray(messages) ? messages : [],
      recalledMemories: recallRes.recalledMemories,
      reflectionText,
    });

    await logAIActivity({
      idToken: user.idToken,
      businessId,
      actorUid: user.uid,
      customerId,
      conversationId,
      operationType: 'inbox_draft',
      model: draft.model,
      status: 'success',
      latencyMs: Date.now() - start,
      summary: `Drafted inbox reply for ${customerName} (${recallRes.recalledMemories.length} prior interactions recalled)`,
    });

    res.json({
      ...draft,
      recalledMemories: recallRes.recalledMemories,
      reflectionText,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to draft reply.' });
  }
});

// Conversation summarization for business support staff
app.post('/api/conversations/summarize', requireAuth, requireBusinessStaff, aiRateLimiter, async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser!;
  const { businessId, customerId, customerName, conversationId, conversationTitle, messages } = req.body as {
    businessId?: string;
    customerId?: string;
    customerName?: string;
    conversationId?: string;
    conversationTitle?: string;
    messages?: Array<{ sender: string; content: string }>;
  };
  if (!businessId || !customerId || !customerName || !conversationId) {
    res.status(400).json({
      error: 'businessId, customerId, customerName, and conversationId are required.',
    });
    return;
  }

  const access = await verifyTenantCustomerAccess({
    user,
    businessId,
    customerId,
    allowCustomerSelf: false,
  });
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  try {
    assertCustomerBankId(businessId, customerId);
    const recallRes = await recallCustomerContext({
      businessId,
      customerId,
      query: conversationTitle || 'customer support history summary',
    }).catch(() => ({ recalledMemories: [] }));

    const sumRes = await summarizeConversationWithGemini({
      businessName: access.businessName,
      customerName: customerName.slice(0, 120),
      conversationTitle: (conversationTitle || 'Support Session').slice(0, 200),
      messages: Array.isArray(messages) ? messages.slice(-20) : [],
      recalledMemories: recallRes.recalledMemories,
    });

    await logAIActivity({
      idToken: user.idToken,
      businessId,
      actorUid: user.uid,
      customerId,
      conversationId,
      operationType: 'conversation_summary',
      model: sumRes.model,
      status: 'success',
      latencyMs: sumRes.latencyMs,
      summary: `Summarized conversation ${conversationId}`,
    });

    res.json(sumRes);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Conversation summarization failed.',
    });
  }
});

// Ticket Management AI Assist for business support staff
app.post('/api/tickets/assist', requireAuth, requireBusinessStaff, aiRateLimiter, async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser!;
  const start = Date.now();
  const { businessId, customerId, customerName, ticketId, ticketTitle, ticketDescription, ticketStatus } =
    req.body as {
      businessId?: string;
      customerId?: string;
      customerName?: string;
      ticketId?: string;
      ticketTitle?: string;
      ticketDescription?: string;
      ticketStatus?: string;
    };

  if (!businessId || !customerId || !customerName || !ticketTitle || !ticketDescription) {
    res.status(400).json({
      error: 'businessId, customerId, customerName, ticketTitle, and ticketDescription are required.',
    });
    return;
  }

  const access = await verifyTenantCustomerAccess({
    user,
    businessId,
    customerId,
    allowCustomerSelf: false,
  });
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  try {
    assertCustomerBankId(businessId, customerId);
    const query = `${ticketTitle}. ${ticketDescription}`;
    const [recallRes, reflectRes] = await Promise.all([
      recallCustomerContext({ businessId, customerId, query }),
      reflectCustomerContext({
        businessId,
        customerId,
        query: `Prior attempts and preferences relevant to ticket: ${query}`,
      }),
    ]);

    const assist = await generateTicketAssist({
      businessName: access.businessName,
      customerName: customerName.slice(0, 120),
      ticketTitle: ticketTitle.slice(0, 200),
      ticketDescription: ticketDescription.slice(0, 4000),
      ticketStatus: ticketStatus || 'Open',
      recalledMemories: recallRes.recalledMemories,
      reflectionText: reflectRes.text,
    });

    await logAIActivity({
      idToken: user.idToken,
      businessId,
      actorUid: user.uid,
      customerId,
      ticketId,
      operationType: 'ticket_assist',
      model: assist.model,
      status: 'success',
      latencyMs: Date.now() - start,
      summary: `Generated resolution brief for ticket "${ticketTitle.slice(0, 80)}"`,
    });

    res.json({
      suggestion: assist.suggestion,
      model: assist.model,
      recalledMemories: recallRes.recalledMemories,
      reflectionText: reflectRes.text,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ticket assist failed.';
    await logAIActivity({
      idToken: user.idToken,
      businessId,
      actorUid: user.uid,
      operationType: 'ticket_assist',
      model: getConfiguredGeminiModel(),
      status: 'failed',
      latencyMs: Date.now() - start,
      summary: 'Ticket AI assist failed',
      errorMessage: msg,
    });
    res.status(500).json({ error: msg });
  }
});

// Retain human agent reply into Hindsight silently when human agent replies in Inbox
app.post('/api/inbox/retain-reply', requireAuth, requireBusinessStaff, aiRateLimiter, async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser!;
  const { businessId, customerId, customerName, conversationId, content } = req.body as {
    businessId?: string;
    customerId?: string;
    customerName?: string;
    conversationId?: string;
    content?: string;
  };
  if (!businessId || !customerId || !customerName || !conversationId || !content?.trim()) {
    res.status(400).json({ error: 'Missing required fields.' });
    return;
  }

  const access = await verifyTenantCustomerAccess({
    user,
    businessId,
    customerId,
    allowCustomerSelf: false,
  });
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }

  try {
    const retained = await retainCustomerInteraction({
      businessId,
      customerId,
      customerName: customerName.slice(0, 120),
      content: `${user.displayName} (Support Agent): ${content.trim()}`,
      context: `Human agent reply in conversation ${conversationId}`,
      documentId: `agent_${conversationId}_${Date.now()}`,
      tags: ['human_agent_reply'],
      metadata: { conversation_id: conversationId },
      timestamp: new Date().toISOString(),
    });
    res.json(retained);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to retain agent reply.' });
  }
});

// Business Owner / Platform Operator customer bank deletion (Privacy / GDPR)
app.delete('/api/memory/bank/:businessId/:customerId', requireAuth, requireBusinessStaff, async (req, res) => {
  const user = (req as AuthenticatedRequest).authUser!;
  const businessId = String(req.params.businessId || '');
  const customerId = String(req.params.customerId || '');
  const access = await verifyTenantCustomerAccess({
    user,
    businessId,
    customerId,
    allowCustomerSelf: false,
  });
  if (!access.ok) {
    res.status(access.status).json({ error: access.error });
    return;
  }
  try {
    const result = await deleteCustomerBank(businessId, customerId);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete memory bank.' });
  }
});

async function startServer() {
  void ensureHindsightRunning().then((ok) => {
    if (!ok) {
      console.warn('[server] Hindsight daemon did not report healthy during initial startup.');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`MemoryDesk AI server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = async () => {
    server.close();
    await stopHindsightServer();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
