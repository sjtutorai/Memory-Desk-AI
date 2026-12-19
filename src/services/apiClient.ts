import type {
  MemoryActivityTelemetry,
  ProposedAIAction,
  RecalledMemoryItem,
} from '../types/domain';

async function apiRequest<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'DELETE';
    idToken?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.idToken) {
    headers.Authorization = `Bearer ${options.idToken}`;
  }

  const resp = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const json = (await resp.json().catch(() => ({}))) as T & { error?: string };
  if (!resp.ok) {
    throw new Error(json.error || `Request failed (${resp.status})`);
  }
  return json;
}

export interface SystemHealthResponse {
  status: 'ok' | 'starting';
  hindsight: {
    healthy: boolean;
    version?: string;
  };
  geminiConfigured: boolean;
}

export interface IntegrationsStatusResponse {
  gemini: { configured: boolean; model: string };
  hindsight: {
    healthy: boolean;
    mode: 'external' | 'embedded';
    version?: string;
    baseUrl?: string;
    error?: string;
  };
  firebase: {
    configured: boolean;
    projectId?: string | null;
    databaseId?: string;
  };
}

export function fetchSystemHealth() {
  return apiRequest<SystemHealthResponse>('/api/health');
}

export function fetchIntegrationsStatusApi(idToken: string) {
  return apiRequest<IntegrationsStatusResponse>('/api/integrations/status', { idToken });
}

export function sendChatTurnApi(
  idToken: string,
  params: {
    businessId: string;
    customerId: string;
    customerUid?: string;
    customerName: string;
    conversationId: string;
    message: string;
    memoryConsent: boolean;
    recentTranscript?: Array<{ sender: string; content: string }>;
  }
) {
  return apiRequest<{
    reply: string;
    model: string;
    injectionDetected: boolean;
    redactedSecretsCount: number;
    telemetry: MemoryActivityTelemetry;
    proposedActions: ProposedAIAction[];
    toolsCalled: string[];
    recommendedNextActions: string[];
    reasoningSummary: string;
  }>('/api/chat/respond', {
    method: 'POST',
    idToken,
    body: params,
  });
}

export function executeAIActionApi(
  idToken: string,
  params: { toolName: string; args: Record<string, unknown> }
) {
  return apiRequest<{
    status: 'executed';
    resourceType: 'ticket';
    resourceId: string;
    summary: string;
  }>('/api/chat/execute-action', {
    method: 'POST',
    idToken,
    body: params,
  });
}

export function draftInboxReplyApi(
  idToken: string,
  params: {
    businessId: string;
    customerId: string;
    customerName: string;
    conversationId: string;
    conversationTitle: string;
    messages: Array<{ sender: string; content: string }>;
  }
) {
  return apiRequest<{
    suggestedReply: string;
    summary: string;
    recommendedActions: string[];
    model: string;
    latencyMs: number;
    recalledMemories: RecalledMemoryItem[];
    reflectionText: string | null;
  }>('/api/inbox/draft-reply', {
    method: 'POST',
    idToken,
    body: params,
  });
}

export function retainInboxReplyApi(
  idToken: string,
  params: {
    businessId: string;
    customerId: string;
    customerName: string;
    conversationId: string;
    content: string;
  }
) {
  return apiRequest<{ bankId: string; documentId: string; latencyMs: number }>(
    '/api/inbox/retain-reply',
    {
      method: 'POST',
      idToken,
      body: params,
    }
  );
}

export function summarizeConversationApi(
  idToken: string,
  params: {
    businessId: string;
    customerId: string;
    customerName: string;
    conversationId: string;
    conversationTitle: string;
    messages: Array<{ sender: string; content: string }>;
  }
) {
  return apiRequest<{ summary: string; model: string; latencyMs: number }>(
    '/api/conversations/summarize',
    {
      method: 'POST',
      idToken,
      body: params,
    }
  );
}

export function requestTicketAssistApi(
  idToken: string,
  params: {
    businessId: string;
    customerId: string;
    customerName: string;
    ticketId?: string;
    ticketTitle: string;
    ticketDescription: string;
    ticketStatus: string;
  }
) {
  return apiRequest<{
    suggestion: string;
    model: string;
    recalledMemories: RecalledMemoryItem[];
    reflectionText: string | null;
  }>('/api/tickets/assist', {
    method: 'POST',
    idToken,
    body: params,
  });
}

export function deleteCustomerMemoryBankApi(
  idToken: string,
  businessId: string,
  customerId: string
) {
  return apiRequest<{ bankId: string; deleted: boolean }>(
    `/api/memory/bank/${encodeURIComponent(businessId)}/${encodeURIComponent(customerId)}`,
    {
      method: 'DELETE',
      idToken,
    }
  );
}
