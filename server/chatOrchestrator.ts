import { logAIActivity } from './aiLogger';
import {
  ensureCustomerBank,
  recallCustomerContext,
  reflectCustomerContext,
  retainCustomerInteraction,
} from './hindsightService';
import {
  generateSupportReply,
  runSupportAgentWithTools,
} from './llmProvider';
import { assertCustomerBankId, sanitizeCustomerMessage, type AuthUserContext } from './security';
import type { MemoryActivityTelemetry, ProposedAIAction } from '../src/types/domain';

export async function orchestrateSupportChatTurn(params: {
  user: AuthUserContext;
  businessId: string;
  businessName: string;
  customerId: string;
  customerUid?: string;
  customerName: string;
  conversationId: string;
  message: string;
  memoryConsent: boolean;
  recentTranscript?: Array<{ sender: string; content: string }>;
}): Promise<{
  reply: string;
  model: string;
  injectionDetected: boolean;
  redactedSecretsCount: number;
  telemetry: MemoryActivityTelemetry;
  proposedActions: ProposedAIAction[];
  toolsCalled: string[];
  recommendedNextActions: string[];
  reasoningSummary: string;
}> {
  const sanitized = sanitizeCustomerMessage(params.message, 4000);
  const bankId = assertCustomerBankId(params.businessId, params.customerId);

  if (!params.memoryConsent) {
    const llmResult = await generateSupportReply({
      businessName: params.businessName,
      customerName: params.customerName,
      customerMessage: sanitized.sanitizedText,
      injectionFlagged: sanitized.injectionDetected,
      mode: 'without_memory',
      recentTranscript: params.recentTranscript,
    });

    await logAIActivity({
      idToken: params.user.idToken,
      businessId: params.businessId,
      actorUid: params.user.uid,
      customerId: params.customerId,
      conversationId: params.conversationId,
      operationType: 'chat_completion',
      model: llmResult.model,
      status: 'success',
      latencyMs: llmResult.latencyMs,
      summary: `Stateless chat reply (memory consent disabled for ${params.customerName})`,
    });

    return {
      reply: llmResult.reply,
      model: llmResult.model,
      injectionDetected: sanitized.injectionDetected,
      redactedSecretsCount: sanitized.redactedSecretsCount,
      telemetry: {
        bankId,
        recalledCount: 0,
        recalledMemories: [],
        entities: [],
        reflectionText: null,
        retainedDocumentId: null,
      },
      proposedActions: [],
      toolsCalled: [],
      recommendedNextActions: [],
      reasoningSummary: 'Memory retention disabled for this customer; answered without Hindsight retrieval.',
    };
  }

  await ensureCustomerBank(params.businessId, params.customerId, params.customerName);

  const recallResult = await recallCustomerContext({
    businessId: params.businessId,
    customerId: params.customerId,
    query: sanitized.sanitizedText,
  });

  await logAIActivity({
    idToken: params.user.idToken,
    businessId: params.businessId,
    actorUid: params.user.uid,
    customerId: params.customerId,
    conversationId: params.conversationId,
    operationType: 'hindsight_recall',
    model: 'hindsight-api',
    status: 'success',
    latencyMs: recallResult.latencyMs,
    summary: `Recalled ${recallResult.recalledMemories.length} memories for ${params.customerName}`,
  });

  let reflectionText: string | null = null;
  let reflectLatencyMs = 0;
  if (recallResult.recalledMemories.length >= 2) {
    const reflectRes = await reflectCustomerContext({
      businessId: params.businessId,
      customerId: params.customerId,
      query: `Summarize relevant recurring issues, prior troubleshooting attempts, and preferences for handling: ${sanitized.sanitizedText}`,
    });
    reflectionText = reflectRes.text;
    reflectLatencyMs = reflectRes.latencyMs;

    await logAIActivity({
      idToken: params.user.idToken,
      businessId: params.businessId,
      actorUid: params.user.uid,
      customerId: params.customerId,
      conversationId: params.conversationId,
      operationType: 'hindsight_reflect',
      model: 'hindsight-api',
      status: 'success',
      latencyMs: reflectLatencyMs,
      summary: reflectionText
        ? `Synthesized context reflection (${reflectionText.slice(0, 90)}...)`
        : 'Hindsight reflect completed with no additional synthesis',
    });
  }

  const agentResult = await runSupportAgentWithTools({
    user: params.user,
    businessId: params.businessId,
    businessName: params.businessName,
    customerId: params.customerId,
    customerUid: params.customerUid,
    customerName: params.customerName,
    conversationId: params.conversationId,
    customerMessage: sanitized.sanitizedText,
    injectionFlagged: sanitized.injectionDetected,
    recalledMemories: recallResult.recalledMemories,
    entities: recallResult.entities,
    reflectionText,
    recentTranscript: params.recentTranscript,
  });

  await logAIActivity({
    idToken: params.user.idToken,
    businessId: params.businessId,
    actorUid: params.user.uid,
    customerId: params.customerId,
    conversationId: params.conversationId,
    operationType: 'chat_completion',
    model: agentResult.model,
    status: 'success',
    latencyMs: agentResult.latencyMs,
    summary: `Generated response for ${params.customerName} (${agentResult.proposedActions.length} proposed actions)`,
  });

  const docId = `chat_${params.conversationId}_${Date.now()}`;
  const retainRes = await retainCustomerInteraction({
    businessId: params.businessId,
    customerId: params.customerId,
    customerName: params.customerName,
    content: `${params.customerName}: ${sanitized.sanitizedText}\n${params.businessName} Support AI: ${agentResult.reply}`,
    context: `Support chat turn in conversation ${params.conversationId}`,
    documentId: docId,
    tags: ['live_chat'],
    metadata: {
      conversation_id: params.conversationId,
      injection_flagged: String(sanitized.injectionDetected),
    },
    timestamp: new Date().toISOString(),
  });

  await logAIActivity({
    idToken: params.user.idToken,
    businessId: params.businessId,
    actorUid: params.user.uid,
    customerId: params.customerId,
    conversationId: params.conversationId,
    operationType: 'hindsight_retain',
    model: 'hindsight-api',
    status: 'success',
    latencyMs: retainRes.latencyMs,
    summary: `Retained conversation turn (${docId})`,
  });

  return {
    reply: agentResult.reply,
    model: agentResult.model,
    injectionDetected: sanitized.injectionDetected,
    redactedSecretsCount: sanitized.redactedSecretsCount,
    telemetry: {
      bankId,
      recalledCount: recallResult.recalledMemories.length,
      recalledMemories: recallResult.recalledMemories,
      entities: recallResult.entities,
      reflectionText,
      retainedDocumentId: retainRes.documentId,
      recallLatencyMs: recallResult.latencyMs,
      reflectLatencyMs,
      retainLatencyMs: retainRes.latencyMs,
      traceSummary: recallResult.trace,
    },
    proposedActions: agentResult.proposedActions,
    toolsCalled: agentResult.toolsCalled,
    recommendedNextActions: agentResult.recommendedNextActions,
    reasoningSummary: agentResult.reasoningSummary,
  };
}
