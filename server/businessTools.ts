import { logAIActivity, logServerAudit } from './aiLogger';
import {
  firestoreRestCreateDoc,
  firestoreRestGetDoc,
  firestoreRestQueryCollection,
  firestoreRestUpdateDoc,
} from './firestoreRestClient';
import { verifyTenantCustomerAccess, type AuthUserContext } from './security';
import { slugifyId } from '../src/utils/validation';
import {
  ALL_ISSUE_CATEGORIES,
  ALL_TICKET_STATUSES,
  isBusinessStaffRole,
  isPlatformOperatorRole,
  type IssueCategory,
  type ProposedAIAction,
  type SupportTicket,
  type TicketPriority,
  type TicketStatus,
} from '../src/types/domain';

export const GEMINI_SUPPORT_TOOLS = [
  {
    type: 'function' as const,
    name: 'check_customer_tickets',
    description:
      'Retrieve existing support tickets for the current customer within this business from Firestore, including ticket ID, status, priority, assignee, and updated date.',
    parameters: {
      type: 'object',
      properties: {
        statusFilter: {
          type: 'string',
          description:
            'Optional status filter (New, Open, In Progress, Waiting for Customer, Escalated, Resolved, Closed).',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'propose_create_ticket',
    description:
      'Propose creating a new operational support ticket for this customer in this business. Requires confirmation in the UI before saving to Firestore.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Concise ticket subject (under 180 chars).' },
        description: { type: 'string', description: 'Detailed problem description and prior context.' },
        category: {
          type: 'string',
          enum: [
            'Connectivity',
            'Billing',
            'Authentication',
            'Hardware',
            'Performance',
            'Account',
            'Feature Request',
            'Other',
          ],
        },
        priority: {
          type: 'string',
          enum: ['Low', 'Medium', 'High', 'Critical'],
        },
        reason: { type: 'string', description: 'Why this ticket should be created.' },
      },
      required: ['title', 'description', 'category', 'priority', 'reason'],
    },
  },
  {
    type: 'function' as const,
    name: 'propose_update_ticket',
    description:
      'Propose updating an existing support ticket status, priority, or internal notes. For support staff only.',
    parameters: {
      type: 'object',
      properties: {
        ticketId: { type: 'string', description: 'The ID of the existing support ticket.' },
        status: {
          type: 'string',
          enum: ['New', 'Open', 'In Progress', 'Waiting for Customer', 'Escalated', 'Resolved', 'Closed'],
        },
        priority: {
          type: 'string',
          enum: ['Low', 'Medium', 'High', 'Critical'],
        },
        internalNotes: { type: 'string', description: 'Concise diagnostic or handoff note.' },
        reason: { type: 'string', description: 'Justification for updating the ticket.' },
      },
      required: ['ticketId', 'reason'],
    },
  },
  {
    type: 'function' as const,
    name: 'propose_assign_ticket',
    description:
      'Propose assigning a ticket to an authorized support team member of this business. For support staff only.',
    parameters: {
      type: 'object',
      properties: {
        ticketId: { type: 'string', description: 'Support ticket ID to assign.' },
        assigneeEmailOrName: { type: 'string', description: 'Name or email of the team member.' },
        reason: { type: 'string', description: 'Why this team member is best suited.' },
      },
      required: ['ticketId', 'assigneeEmailOrName', 'reason'],
    },
  },
  {
    type: 'function' as const,
    name: 'propose_escalation',
    description:
      'Recommend escalating a recurring, critical, or unresolved customer issue. For support staff only.',
    parameters: {
      type: 'object',
      properties: {
        ticketId: {
          type: 'string',
          description: 'Existing ticket ID to escalate (or leave empty to escalate & open a ticket).',
        },
        summary: {
          type: 'string',
          description: 'Technical summary of prior troubleshooting and reason for escalation.',
        },
        priority: { type: 'string', enum: ['High', 'Critical'] },
      },
      required: ['summary', 'priority'],
    },
  },
];

function sanitizeCategory(val: unknown): IssueCategory {
  if (typeof val === 'string' && (ALL_ISSUE_CATEGORIES as string[]).includes(val)) {
    return val as IssueCategory;
  }
  return 'Other';
}

function sanitizePriority(val: unknown): TicketPriority {
  if (val === 'Low' || val === 'Medium' || val === 'High' || val === 'Critical') {
    return val;
  }
  return 'Medium';
}

function sanitizeStatus(val: unknown): TicketStatus {
  if (typeof val === 'string' && (ALL_TICKET_STATUSES as string[]).includes(val)) {
    return val as TicketStatus;
  }
  return 'Open';
}

export async function executeReadOrProposalTool(params: {
  toolName: string;
  args: Record<string, unknown>;
  user: AuthUserContext;
  businessId: string;
  customerId: string;
  customerUid?: string;
  customerName: string;
  conversationId: string;
  model: string;
}): Promise<{
  toolResult: Record<string, unknown>;
  proposedAction?: ProposedAIAction;
}> {
  const start = Date.now();
  const { toolName, args, user, businessId, customerId, customerUid, customerName, conversationId, model } =
    params;

  if (toolName === 'check_customer_tickets') {
    try {
      const filters = [{ field: 'businessId', op: 'EQUAL' as const, value: businessId }];
      const bizTickets = (await firestoreRestQueryCollection(user.idToken, 'support_tickets', {
        filters,
        limitCount: 100,
      })) as unknown as SupportTicket[];

      const tickets = bizTickets.filter((t) => {
        if (t.customerId !== customerId) return false;
        if (user.role === 'customer') {
          return t.customerUid === user.uid;
        }
        return true;
      });
      const statusFilter = typeof args.statusFilter === 'string' ? args.statusFilter : undefined;
      const filtered = statusFilter ? tickets.filter((t) => t.status === statusFilter) : tickets;

      await logAIActivity({
        idToken: user.idToken,
        businessId,
        actorUid: user.uid,
        customerId,
        conversationId,
        operationType: 'tool_execution',
        model,
        status: 'success',
        latencyMs: Date.now() - start,
        toolName,
        summary: `Checked ${filtered.length} real ticket(s) for ${customerName}`,
      });

      return {
        toolResult: {
          count: filtered.length,
          tickets: filtered.map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status,
            priority: t.priority,
            category: t.category,
            assignedToUid: t.assignedToUid || null,
            dueDate: t.dueDate || null,
            updatedAt: t.updatedAt || null,
          })),
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await logAIActivity({
        idToken: user.idToken,
        businessId,
        actorUid: user.uid,
        customerId,
        conversationId,
        operationType: 'tool_execution',
        model,
        status: 'failed',
        latencyMs: Date.now() - start,
        toolName,
        summary: 'Failed to check customer tickets',
        errorMessage: msg,
      });
      return { toolResult: { error: msg } };
    }
  }

  const isStaff = isBusinessStaffRole(user.role) || isPlatformOperatorRole(user.role);
  if (!isStaff && toolName !== 'propose_create_ticket') {
    return {
      toolResult: {
        error: 'Only authorized business support agents can update, assign, or escalate tickets.',
      },
    };
  }

  const labelMap: Record<string, string> = {
    propose_create_ticket: `Create Support Ticket: ${String(args.title || 'New Support Ticket')}`,
    propose_update_ticket: `Update Ticket ${String(args.ticketId || '')}`,
    propose_assign_ticket: `Assign Ticket ${String(args.ticketId || '')} to ${String(
      args.assigneeEmailOrName || ''
    )}`,
    propose_escalation: `Escalate Case (${String(args.priority || 'High')})`,
  };

  const proposal: ProposedAIAction = {
    actionId: slugifyId('act'),
    toolName,
    label: labelMap[toolName] || toolName,
    requiresConfirmation: true,
    reason: String(args.reason || args.summary || 'Recommended by MemoryDesk AI based on customer context.'),
    args: {
      ...args,
      businessId,
      customerId,
      ...(customerUid ? { customerUid } : {}),
      customerName,
      conversationId,
    },
  };

  await logAIActivity({
    idToken: user.idToken,
    businessId,
    actorUid: user.uid,
    customerId,
    conversationId,
    operationType: 'tool_execution',
    model,
    status: 'success',
    latencyMs: Date.now() - start,
    toolName,
    summary: `Prepared confirmation proposal: ${proposal.label}`,
  });

  return {
    toolResult: {
      status: 'pending_confirmation',
      message: `Action "${proposal.label}" is ready for confirmation before saving to Firestore.`,
    },
    proposedAction: proposal,
  };
}

export async function confirmAndExecuteProposedAction(
  user: AuthUserContext,
  proposal: {
    toolName: string;
    args: Record<string, unknown>;
  }
): Promise<{
  status: 'executed';
  resourceType: 'ticket';
  resourceId: string;
  summary: string;
}> {
  const start = Date.now();
  const args = proposal.args || {};
  const businessId = String(args.businessId || '');
  const customerId = String(args.customerId || '');
  const customerName = String(args.customerName || customerId);
  const conversationId = typeof args.conversationId === 'string' ? args.conversationId : '';

  if (!businessId || !customerId) {
    throw new Error('businessId and customerId are required to execute action.');
  }

  const isStaff = isBusinessStaffRole(user.role) || isPlatformOperatorRole(user.role);
  if (!isStaff && proposal.toolName !== 'propose_create_ticket') {
    throw new Error('Only business support team members can execute ticket updates or escalations.');
  }

  const access = await verifyTenantCustomerAccess({
    user,
    businessId,
    customerId,
    allowCustomerSelf: proposal.toolName === 'propose_create_ticket',
  });
  if (!access.ok) {
    throw new Error(access.error);
  }

  const customerDoc = await firestoreRestGetDoc(user.idToken, `customers/${customerId}`);
  const customerUid =
    typeof customerDoc?.customerUid === 'string' && customerDoc.customerUid
      ? customerDoc.customerUid
      : user.role === 'customer'
      ? user.uid
      : '';

  if (proposal.toolName === 'propose_create_ticket') {
    const ticketId = slugifyId('tkt', String(args.category || 'support'));
    const category = sanitizeCategory(args.category);
    const priority = sanitizePriority(args.priority);
    const dueDays = priority === 'Critical' ? 1 : priority === 'High' ? 2 : 5;
    const dueDate = new Date(Date.now() + dueDays * 86_400_000).toISOString().slice(0, 10);

    await firestoreRestCreateDoc(user.idToken, `support_tickets/${ticketId}`, {
      id: ticketId,
      businessId,
      customerId,
      ...(customerUid ? { customerUid } : {}),
      conversationId,
      ownerUid: user.uid,
      ...(isStaff ? { assignedToUid: user.uid } : {}),
      title: String(args.title || 'Support Request').slice(0, 200),
      description: String(args.description || args.reason || 'Created via AI Support Agent.').slice(0, 4000),
      category,
      priority,
      status: 'New',
      ...(isStaff ? { internalNotes: `Created via AI Support Agent (${user.email}).` } : {}),
      dueDate,
      createdByAi: true,
    });

    await logAIActivity({
      idToken: user.idToken,
      businessId,
      actorUid: user.uid,
      customerId,
      conversationId,
      ticketId,
      operationType: 'tool_execution',
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      status: 'success',
      latencyMs: Date.now() - start,
      toolName: proposal.toolName,
      summary: `Confirmed & created ticket ${ticketId} (${priority} · ${category})`,
    });

    await logServerAudit({
      idToken: user.idToken,
      businessId,
      actorUid: user.uid,
      actorEmail: user.email,
      action: 'ai_ticket_created',
      resourceType: 'ticket',
      resourceId: ticketId,
      summary: `Created support ticket ${ticketId} for ${customerName}`,
    });

    return {
      status: 'executed',
      resourceType: 'ticket',
      resourceId: ticketId,
      summary: `Created ticket ${ticketId} (${priority} · ${category})`,
    };
  }

  if (proposal.toolName === 'propose_update_ticket') {
    const ticketId = String(args.ticketId || '');
    if (!ticketId) throw new Error('ticketId is required.');
    const existing = await firestoreRestGetDoc(user.idToken, `support_tickets/${ticketId}`);
    if (!existing || existing.businessId !== businessId) {
      throw new Error(`Ticket ${ticketId} not found in this business workspace.`);
    }

    const nextStatus = args.status ? sanitizeStatus(args.status) : (existing.status as TicketStatus);
    const nextPriority = args.priority
      ? sanitizePriority(args.priority)
      : (existing.priority as TicketPriority);
    const updates: Record<string, unknown> = {
      status: nextStatus,
      priority: nextPriority,
    };
    if (typeof args.internalNotes === 'string' && args.internalNotes.trim()) {
      updates.internalNotes = args.internalNotes.trim().slice(0, 4000);
    }
    if ((nextStatus === 'Resolved' || nextStatus === 'Closed') && !existing.resolvedAt) {
      updates.resolvedAt = new Date().toISOString();
    }

    await firestoreRestUpdateDoc(user.idToken, `support_tickets/${ticketId}`, updates);

    await logAIActivity({
      idToken: user.idToken,
      businessId,
      actorUid: user.uid,
      customerId,
      conversationId,
      ticketId,
      operationType: 'tool_execution',
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      status: 'success',
      latencyMs: Date.now() - start,
      toolName: proposal.toolName,
      summary: `Updated ticket ${ticketId} -> ${nextStatus} (${nextPriority})`,
    });

    return {
      status: 'executed',
      resourceType: 'ticket',
      resourceId: ticketId,
      summary: `Updated ticket ${ticketId} to ${nextStatus}`,
    };
  }

  if (proposal.toolName === 'propose_assign_ticket') {
    const ticketId = String(args.ticketId || '');
    const hint = String(args.assigneeEmailOrName || '').toLowerCase();
    if (!ticketId) throw new Error('ticketId is required.');

    const existing = await firestoreRestGetDoc(user.idToken, `support_tickets/${ticketId}`);
    if (!existing || existing.businessId !== businessId) {
      throw new Error(`Ticket ${ticketId} not found in this business workspace.`);
    }

    const members = await firestoreRestQueryCollection(user.idToken, 'business_memberships', {
      filters: [
        { field: 'businessId', op: 'EQUAL', value: businessId },
        { field: 'status', op: 'EQUAL', value: 'active' },
      ],
      limitCount: 50,
    });
    const matched = members.find(
      (m) =>
        String(m.email || '').toLowerCase().includes(hint) ||
        String(m.name || '').toLowerCase().includes(hint)
    );
    const assignedToUid = String(matched?.uid || user.uid);
    await firestoreRestUpdateDoc(user.idToken, `support_tickets/${ticketId}`, { assignedToUid });

    await logAIActivity({
      idToken: user.idToken,
      businessId,
      actorUid: user.uid,
      customerId,
      conversationId,
      ticketId,
      operationType: 'tool_execution',
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      status: 'success',
      latencyMs: Date.now() - start,
      toolName: proposal.toolName,
      summary: `Assigned ticket ${ticketId} to ${String(matched?.name || assignedToUid)}`,
    });

    return {
      status: 'executed',
      resourceType: 'ticket',
      resourceId: ticketId,
      summary: `Assigned ticket ${ticketId} to ${String(matched?.name || assignedToUid)}`,
    };
  }

  if (proposal.toolName === 'propose_escalation') {
    const priority = args.priority === 'Critical' ? 'Critical' : 'High';
    const summaryText = String(args.summary || 'Recurring unresolved issue escalated by support staff.');
    let ticketId = typeof args.ticketId === 'string' && args.ticketId.trim() ? args.ticketId.trim() : '';

    if (ticketId) {
      const existing = await firestoreRestGetDoc(user.idToken, `support_tickets/${ticketId}`);
      if (!existing || existing.businessId !== businessId) {
        throw new Error(`Ticket ${ticketId} not found in this business workspace.`);
      }
      await firestoreRestUpdateDoc(user.idToken, `support_tickets/${ticketId}`, {
        status: 'Escalated',
        priority,
        internalNotes: `Escalated via AI Support Agent: ${summaryText}`.slice(0, 4000),
      });
    } else {
      ticketId = slugifyId('tkt', 'esc');
      await firestoreRestCreateDoc(user.idToken, `support_tickets/${ticketId}`, {
        id: ticketId,
        businessId,
        customerId,
        ...(customerUid ? { customerUid } : {}),
        conversationId,
        ownerUid: user.uid,
        assignedToUid: user.uid,
        title: `Escalation: ${customerName} — ${summaryText.slice(0, 120)}`,
        description: summaryText.slice(0, 4000),
        category: 'Other',
        priority,
        status: 'Escalated',
        internalNotes: `Escalated by ${user.email}`,
        createdByAi: true,
      });
    }

    const notifId = slugifyId('notif');
    await firestoreRestCreateDoc(
      user.idToken,
      `notifications/${notifId}`,
      {
        id: notifId,
        businessId,
        recipientUid: '',
        title: `Ticket Escalated (${priority}): ${ticketId}`,
        body: `${customerName}: ${summaryText.slice(0, 260)}`,
        severity: 'critical',
        linkRoute: `/business/tickets/${ticketId}`,
        read: false,
      },
      ['createdAt']
    );

    await logAIActivity({
      idToken: user.idToken,
      businessId,
      actorUid: user.uid,
      customerId,
      conversationId,
      ticketId,
      operationType: 'tool_execution',
      model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      status: 'success',
      latencyMs: Date.now() - start,
      toolName: proposal.toolName,
      summary: `Escalated ticket ${ticketId} (${priority})`,
    });

    return {
      status: 'executed',
      resourceType: 'ticket',
      resourceId: ticketId,
      summary: `Escalated ticket ${ticketId} to ${priority} priority`,
    };
  }

  throw new Error(`Unsupported AI tool action: ${proposal.toolName}`);
}
