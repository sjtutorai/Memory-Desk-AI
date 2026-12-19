import {
  ALL_ISSUE_CATEGORIES,
  ALL_TICKET_STATUSES,
  type AIActivityLog,
  type BusinessMembership,
  type Conversation,
  type Customer,
  type FollowUpTask,
  type IssueCategory,
  type SupportTicket,
  type TicketStatus,
} from '../types/domain';

export type DateRangeFilter = '7d' | '30d' | '90d' | 'all';

export interface OperationalSummary {
  totalCustomers: number;
  totalConversations: number;
  newTickets: number;
  openTickets: number;
  pendingTickets: number;
  resolvedTickets: number;
  closedTickets: number;
  escalatedTickets: number;
  highPriorityTickets: number;
  resolutionRatePercent: number;
  averageResolutionMinutes: number | null;
  csatAverage: number | null;
  csatResponseCount: number;
  followUpTotal: number;
  followUpCompleted: number;
  followUpCompletionRatePercent: number | null;
  aiTotalOperations: number;
  aiSuccessfulOperations: number;
  aiFailedOperations: number;
  aiTicketsCreated: number;
  hindsightRetains: number;
  hindsightRecalls: number;
  hindsightReflects: number;
  repeatedIssueCustomers: Array<{
    customerId: string;
    customerName: string;
    ticketCount: number;
    topCategory: IssueCategory;
  }>;
  teamWorkload: Array<{
    memberId: string;
    name: string;
    assignedCount: number;
    resolvedCount: number;
  }>;
  ticketsByStatus: Array<{ status: TicketStatus; count: number }>;
  ticketsByCategory: Array<{ category: IssueCategory; count: number }>;
}

export function filterByDateRange<T extends { createdAt?: string; updatedAt?: string }>(
  items: T[],
  range: DateRangeFilter,
  nowMs = Date.now()
): T[] {
  if (range === 'all') return items;
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const cutoff = nowMs - days * 86_400_000;
  return items.filter((item) => {
    const raw = item.updatedAt || item.createdAt;
    if (!raw) return true;
    const ts = Date.parse(raw);
    return Number.isNaN(ts) || ts >= cutoff;
  });
}

export function computeAverageResolutionMinutes(tickets: SupportTicket[]): number | null {
  const resolvedDurations: number[] = [];
  for (const t of tickets) {
    if (t.status !== 'Resolved' && t.status !== 'Closed') continue;
    const startMs = t.createdAt ? Date.parse(t.createdAt) : NaN;
    const endRaw = t.resolvedAt || t.updatedAt;
    const endMs = endRaw ? Date.parse(endRaw) : NaN;
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
      resolvedDurations.push((endMs - startMs) / 60_000);
    }
  }
  if (resolvedDurations.length === 0) return null;
  const total = resolvedDurations.reduce((acc, v) => acc + v, 0);
  return Math.round(total / resolvedDurations.length);
}

export function computeCsatMetrics(tickets: SupportTicket[]): {
  average: number | null;
  count: number;
} {
  const rated = tickets.filter(
    (t) =>
      typeof t.satisfactionRating === 'number' &&
      t.satisfactionRating >= 1 &&
      t.satisfactionRating <= 5
  );
  if (rated.length === 0) {
    return { average: null, count: 0 };
  }
  const sum = rated.reduce((acc, t) => acc + (t.satisfactionRating ?? 0), 0);
  return {
    average: Number((sum / rated.length).toFixed(2)),
    count: rated.length,
  };
}

export function computeOperationalSummary(
  customers: Customer[],
  conversations: Conversation[],
  tickets: SupportTicket[],
  options: {
    followUps?: FollowUpTask[];
    aiLogs?: AIActivityLog[];
    teamMembers?: BusinessMembership[];
  } = {}
): OperationalSummary {
  const followUps = options.followUps ?? [];
  const aiLogs = options.aiLogs ?? [];
  const teamMembers = options.teamMembers ?? [];

  const newTickets = tickets.filter((t) => t.status === 'New').length;
  const resolvedTickets = tickets.filter((t) => t.status === 'Resolved').length;
  const closedTickets = tickets.filter((t) => t.status === 'Closed').length;
  const escalatedTickets = tickets.filter((t) => t.status === 'Escalated').length;
  const pendingTickets = tickets.filter(
    (t) => t.status === 'In Progress' || t.status === 'Waiting for Customer'
  ).length;
  const openTickets = tickets.filter(
    (t) => t.status !== 'Resolved' && t.status !== 'Closed'
  ).length;
  const highPriorityTickets = tickets.filter(
    (t) =>
      (t.priority === 'High' || t.priority === 'Critical') &&
      t.status !== 'Resolved' &&
      t.status !== 'Closed'
  ).length;

  const completedTotal = resolvedTickets + closedTickets;
  const resolutionRatePercent =
    tickets.length > 0 ? Math.round((completedTotal / tickets.length) * 100) : 0;

  const averageResolutionMinutes = computeAverageResolutionMinutes(tickets);
  const csat = computeCsatMetrics(tickets);

  const followUpTotal = followUps.length;
  const followUpCompleted = followUps.filter((f) => f.status === 'completed').length;
  const followUpCompletionRatePercent =
    followUpTotal > 0 ? Math.round((followUpCompleted / followUpTotal) * 100) : null;

  const aiTotalOperations = aiLogs.length;
  const aiSuccessfulOperations = aiLogs.filter((l) => l.status === 'success').length;
  const aiFailedOperations = aiLogs.filter((l) => l.status === 'failed').length;
  const aiTicketsCreated = tickets.filter((t) => t.createdByAi).length;
  const hindsightRetains = aiLogs.filter((l) => l.operationType === 'hindsight_retain').length;
  const hindsightRecalls = aiLogs.filter((l) => l.operationType === 'hindsight_recall').length;
  const hindsightReflects = aiLogs.filter((l) => l.operationType === 'hindsight_reflect').length;

  const customerIssueMap = new Map<string, SupportTicket[]>();
  for (const t of tickets) {
    const list = customerIssueMap.get(t.customerId) ?? [];
    list.push(t);
    customerIssueMap.set(t.customerId, list);
  }
  const repeatedIssueCustomers = Array.from(customerIssueMap.entries())
    .filter(([, list]) => list.length >= 2)
    .map(([customerId, list]) => {
      const cust = customers.find((c) => c.id === customerId);
      const catCounts = new Map<IssueCategory, number>();
      for (const item of list) {
        catCounts.set(item.category, (catCounts.get(item.category) ?? 0) + 1);
      }
      const topCategory =
        Array.from(catCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
        'Connectivity';
      return {
        customerId,
        customerName: cust?.fullName || customerId,
        ticketCount: list.length,
        topCategory,
      };
    })
    .sort((a, b) => b.ticketCount - a.ticketCount);

  const teamWorkload = teamMembers.map((tm) => {
    const assigned = tickets.filter(
      (t) => t.assignedToUid === tm.uid || t.assignedToUid === tm.id
    );
    return {
      memberId: tm.id,
      name: tm.name,
      assignedCount: assigned.length,
      resolvedCount: assigned.filter((t) => t.status === 'Resolved' || t.status === 'Closed')
        .length,
    };
  });

  const ticketsByStatus = ALL_TICKET_STATUSES.map((status) => ({
    status,
    count: tickets.filter((t) => t.status === status).length,
  }));

  const ticketsByCategory = ALL_ISSUE_CATEGORIES.map((category) => ({
    category,
    count: tickets.filter((t) => t.category === category).length,
  })).filter((entry) => entry.count > 0);

  return {
    totalCustomers: customers.length,
    totalConversations: conversations.length,
    newTickets,
    openTickets,
    pendingTickets,
    resolvedTickets,
    closedTickets,
    escalatedTickets,
    highPriorityTickets,
    resolutionRatePercent,
    averageResolutionMinutes,
    csatAverage: csat.average,
    csatResponseCount: csat.count,
    followUpTotal,
    followUpCompleted,
    followUpCompletionRatePercent,
    aiTotalOperations,
    aiSuccessfulOperations,
    aiFailedOperations,
    aiTicketsCreated,
    hindsightRetains,
    hindsightRecalls,
    hindsightReflects,
    repeatedIssueCustomers,
    teamWorkload,
    ticketsByStatus,
    ticketsByCategory,
  };
}
