import { ensureHindsightRunning, getHindsightClient } from './hindsightManager';
import { assertCustomerBankId, sanitizeCustomerMessage } from './security';
import type { RecalledMemoryItem } from '../src/types/domain';

async function requireReadyHindsight() {
  const ready = await ensureHindsightRunning();
  if (!ready) {
    throw new Error(
      'Hindsight memory engine is currently unavailable. Check platform connection status.'
    );
  }
  return getHindsightClient();
}

function mapRecallResults(rawResults: Array<Record<string, unknown>> | undefined): RecalledMemoryItem[] {
  if (!Array.isArray(rawResults)) return [];
  return rawResults.map((r) => ({
    id: String(r.id ?? ''),
    text: String(r.text ?? ''),
    type: String(r.type ?? 'world'),
    context: typeof r.context === 'string' ? r.context : null,
    occurredStart: typeof r.occurred_start === 'string' ? r.occurred_start : null,
    mentionedAt: typeof r.mentioned_at === 'string' ? r.mentioned_at : null,
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : undefined,
    metadata:
      r.metadata && typeof r.metadata === 'object'
        ? (r.metadata as Record<string, string>)
        : null,
  }));
}

function mapEntities(
  rawEntities: Record<string, { observations?: Array<{ text?: string }> }> | null | undefined
): Array<{ name: string; observation: string }> {
  if (!rawEntities || typeof rawEntities !== 'object') return [];
  const out: Array<{ name: string; observation: string }> = [];
  for (const [name, state] of Object.entries(rawEntities)) {
    const obs = state?.observations?.[0]?.text;
    if (obs) {
      out.push({ name, observation: obs });
    }
  }
  return out;
}

export async function ensureCustomerBank(
  businessId: string,
  customerId: string,
  customerName: string
): Promise<string> {
  const bankId = assertCustomerBankId(businessId, customerId);
  const client = await requireReadyHindsight();
  await client.createBank(bankId, {
    name: `${customerName} (${businessId}/${customerId})`,
    reflectMission:
      'Track customer support preferences, recurring technical issues, attempted troubleshooting steps, confirmed resolutions, and commitments strictly for this customer within this business.',
    retainMission:
      'Extract concrete technical symptoms, hardware or product models, time-of-day patterns, troubleshooting attempts, resolutions, unresolved problems, and communication preferences.',
    enableObservations: true,
    enableTextSearch: true,
    enableTemporalRetrieval: true,
    enableGraphRetrieval: true,
  });
  return bankId;
}

export async function retainCustomerInteraction(params: {
  businessId: string;
  customerId: string;
  customerName: string;
  content: string;
  context: string;
  documentId: string;
  tags?: string[];
  metadata?: Record<string, string>;
  timestamp?: string;
}): Promise<{ bankId: string; documentId: string; latencyMs: number }> {
  const start = Date.now();
  const bankId = await ensureCustomerBank(params.businessId, params.customerId, params.customerName);
  const client = await requireReadyHindsight();

  const sanitized = sanitizeCustomerMessage(params.content, 8000);
  await client.retain(bankId, sanitized.sanitizedText, {
    context: params.context,
    documentId: params.documentId,
    timestamp: params.timestamp,
    tags: [`business:${params.businessId}`, `customer:${params.customerId}`, ...(params.tags ?? [])],
    metadata: {
      business_id: params.businessId,
      customer_id: params.customerId,
      ...(params.metadata ?? {}),
    },
  });

  return {
    bankId,
    documentId: params.documentId,
    latencyMs: Date.now() - start,
  };
}

export async function recallCustomerContext(params: {
  businessId: string;
  customerId: string;
  query: string;
  maxTokens?: number;
}): Promise<{
  bankId: string;
  recalledMemories: RecalledMemoryItem[];
  entities: Array<{ name: string; observation: string }>;
  trace: Record<string, unknown> | null;
  latencyMs: number;
}> {
  const start = Date.now();
  const bankId = assertCustomerBankId(params.businessId, params.customerId);
  const client = await requireReadyHindsight();

  const response = await client.recall(bankId, params.query, {
    types: ['world', 'experience', 'observation'],
    includeEntities: true,
    includeChunks: true,
    trace: true,
    budget: 'mid',
    maxTokens: params.maxTokens ?? 2048,
  });

  return {
    bankId,
    recalledMemories: mapRecallResults(
      response.results as unknown as Array<Record<string, unknown>>
    ),
    entities: mapEntities(
      response.entities as Record<string, { observations?: Array<{ text?: string }> }> | null | undefined
    ),
    trace: (response.trace as Record<string, unknown> | null | undefined) ?? null,
    latencyMs: Date.now() - start,
  };
}

export async function reflectCustomerContext(params: {
  businessId: string;
  customerId: string;
  query: string;
}): Promise<{ text: string | null; abstained: boolean; latencyMs: number }> {
  const start = Date.now();
  const bankId = assertCustomerBankId(params.businessId, params.customerId);
  const client = await requireReadyHindsight();

  try {
    const resp = await client.reflect(bankId, params.query, {
      budget: 'low',
      includeFacts: true,
    });
    const text = resp.text?.trim() || null;
    const abstained = !text;
    return {
      text,
      abstained,
      latencyMs: Date.now() - start,
    };
  } catch {
    return {
      text: null,
      abstained: true,
      latencyMs: Date.now() - start,
    };
  }
}

export async function deleteCustomerBank(
  businessId: string,
  customerId: string
): Promise<{ bankId: string; deleted: boolean }> {
  const bankId = assertCustomerBankId(businessId, customerId);
  const client = await requireReadyHindsight();
  try {
    await client.deleteBank(bankId);
    return { bankId, deleted: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('404')) {
      return { bankId, deleted: false };
    }
    throw err;
  }
}
