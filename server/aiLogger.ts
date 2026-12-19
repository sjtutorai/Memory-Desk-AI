import { firestoreRestCreateDoc } from './firestoreRestClient';
import { slugifyId } from '../src/utils/validation';
import type { AIOperationType } from '../src/types/domain';

export async function logAIActivity(params: {
  idToken?: string;
  businessId?: string;
  actorUid: string;
  customerId?: string;
  conversationId?: string;
  ticketId?: string;
  operationType: AIOperationType;
  model: string;
  status: 'success' | 'failed';
  latencyMs: number;
  summary: string;
  toolName?: string;
  errorMessage?: string;
}): Promise<void> {
  if (!params.idToken || !params.actorUid) return;
  const id = slugifyId('ailog');
  try {
    const payload: Record<string, unknown> = {
      id,
      actorUid: params.actorUid,
      operationType: params.operationType,
      model: (params.model || 'system').slice(0, 100),
      status: params.status,
      latencyMs: Math.max(0, Math.min(300000, Math.round(params.latencyMs))),
      summary: params.summary.slice(0, 500),
    };
    if (params.businessId) payload.businessId = params.businessId.slice(0, 128);
    if (params.customerId) payload.customerId = params.customerId.slice(0, 128);
    if (params.conversationId) payload.conversationId = params.conversationId.slice(0, 128);
    if (params.ticketId) payload.ticketId = params.ticketId.slice(0, 128);
    if (params.toolName) payload.toolName = params.toolName.slice(0, 100);
    if (params.errorMessage) payload.errorMessage = params.errorMessage.slice(0, 500);

    await firestoreRestCreateDoc(params.idToken, `ai_activity_logs/${id}`, payload, ['createdAt']);
  } catch (err) {
    console.warn(
      '[aiLogger] Unable to persist ai_activity_logs entry:',
      err instanceof Error ? err.message : String(err)
    );
  }
}

export async function logServerAudit(params: {
  idToken?: string;
  businessId?: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  resourceType:
    | 'business'
    | 'platform_admin'
    | 'customer'
    | 'customer_note'
    | 'ticket'
    | 'conversation'
    | 'settings'
    | 'team'
    | 'ai_action'
    | 'followup';
  resourceId: string;
  summary: string;
}): Promise<void> {
  if (!params.idToken || !params.actorUid) return;
  const id = slugifyId('log');
  try {
    const payload: Record<string, unknown> = {
      id,
      actorUid: params.actorUid,
      actorEmail: (params.actorEmail || 'system@memorydesk.local').slice(0, 254),
      action: params.action.slice(0, 120),
      resourceType: params.resourceType,
      resourceId: params.resourceId.slice(0, 128),
      summary: params.summary.slice(0, 500),
    };
    if (params.businessId) payload.businessId = params.businessId.slice(0, 128);
    await firestoreRestCreateDoc(params.idToken, `audit_logs/${id}`, payload, ['createdAt']);
  } catch (err) {
    console.warn(
      '[aiLogger] Unable to persist audit_logs entry:',
      err instanceof Error ? err.message : String(err)
    );
  }
}
