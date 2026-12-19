import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAverageResolutionMinutes,
  computeCsatMetrics,
  computeOperationalSummary,
  filterByDateRange,
} from './analytics';
import type {
  AIActivityLog,
  BusinessMembership,
  Conversation,
  Customer,
  SupportTicket,
} from '../types/domain';

test('computeOperationalSummary computes real Firestore 7-status ticket, CSAT, and workload metrics', () => {
  const customers: Customer[] = [
    {
      id: 'c1',
      businessId: 'biz_1',
      fullName: 'Alice Vance',
      email: 'alice@client.io',
      company: 'ClientCorp',
      accountTier: 'Enterprise',
      hindsightBankId: 'customer_biz_1_c1',
      memoryConsent: true,
      ownerUid: 'u1',
    },
    {
      id: 'c2',
      businessId: 'biz_1',
      fullName: 'Jordan Lee',
      email: 'jordan@retail.io',
      company: 'RetailCo',
      accountTier: 'Growth',
      hindsightBankId: 'customer_biz_1_c2',
      memoryConsent: true,
      ownerUid: 'u1',
    },
  ];

  const conversations: Conversation[] = [
    {
      id: 'conv1',
      businessId: 'biz_1',
      customerId: 'c1',
      ownerUid: 'u1',
      title: 'Router disconnects',
      channel: 'Portal',
      status: 'active',
      messageCount: 4,
    },
  ];

  const tickets: SupportTicket[] = [
    {
      id: 't1',
      businessId: 'biz_1',
      customerId: 'c1',
      ownerUid: 'u1',
      assignedToUid: 'agent_1',
      title: 'Escalated WAN drop',
      description: 'Happens daily',
      category: 'Connectivity',
      priority: 'High',
      status: 'Escalated',
      createdAt: '2026-01-01T10:00:00.000Z',
    },
    {
      id: 't2',
      businessId: 'biz_1',
      customerId: 'c1',
      ownerUid: 'u1',
      assignedToUid: 'agent_1',
      title: 'Repeat evening drop',
      description: 'Follow-up drop',
      category: 'Connectivity',
      priority: 'Critical',
      status: 'In Progress',
      createdAt: '2026-01-02T10:00:00.000Z',
    },
    {
      id: 't3',
      businessId: 'biz_1',
      customerId: 'c2',
      ownerUid: 'u1',
      assignedToUid: 'agent_1',
      title: 'Billing fixed',
      description: 'Invoice updated',
      category: 'Billing',
      priority: 'Low',
      status: 'Resolved',
      createdAt: '2026-01-01T10:00:00.000Z',
      resolvedAt: '2026-01-01T12:00:00.000Z',
      satisfactionRating: 5,
    },
  ];

  const teamMembers: BusinessMembership[] = [
    {
      id: 'biz_1_agent_1',
      businessId: 'biz_1',
      uid: 'agent_1',
      email: 'samira@biz1.io',
      name: 'Samira Patel',
      role: 'support_agent',
      status: 'active',
    },
  ];

  const aiLogs: AIActivityLog[] = [
    {
      id: 'log1',
      businessId: 'biz_1',
      actorUid: 'u1',
      customerId: 'c1',
      operationType: 'hindsight_recall',
      model: 'hindsight',
      status: 'success',
      latencyMs: 32,
      summary: 'Recalled 3 memories',
    },
  ];

  const summary = computeOperationalSummary(customers, conversations, tickets, {
    aiLogs,
    teamMembers,
  });

  assert.equal(summary.totalCustomers, 2);
  assert.equal(summary.totalConversations, 1);
  assert.equal(summary.openTickets, 2);
  assert.equal(summary.pendingTickets, 1);
  assert.equal(summary.resolvedTickets, 1);
  assert.equal(summary.escalatedTickets, 1);
  assert.equal(summary.resolutionRatePercent, 33);
  assert.equal(summary.ticketsByStatus.length, 7);
  assert.equal(summary.averageResolutionMinutes, 120);
  assert.equal(summary.csatAverage, 5);
  assert.equal(summary.csatResponseCount, 1);
  assert.equal(summary.hindsightRecalls, 1);
  assert.equal(summary.teamWorkload[0].assignedCount, 3);
  assert.equal(summary.teamWorkload[0].resolvedCount, 1);
  assert.equal(summary.repeatedIssueCustomers.length, 1);
  assert.equal(summary.repeatedIssueCustomers[0].customerId, 'c1');
  assert.equal(summary.repeatedIssueCustomers[0].ticketCount, 2);
});

test('computeCsatMetrics and computeAverageResolutionMinutes return null when uncollected', () => {
  const unrated: SupportTicket[] = [
    {
      id: 't1',
      businessId: 'biz_1',
      customerId: 'c1',
      ownerUid: 'u1',
      title: 'Open ticket',
      description: 'Investigating',
      category: 'Account',
      priority: 'Medium',
      status: 'Open',
    },
  ];
  assert.deepEqual(computeCsatMetrics(unrated), { average: null, count: 0 });
  assert.equal(computeAverageResolutionMinutes(unrated), null);
});

test('filterByDateRange filters records accurately against reference clock', () => {
  const now = Date.parse('2026-06-30T00:00:00.000Z');
  const items = [
    { id: 'recent', updatedAt: '2026-06-28T00:00:00.000Z' },
    { id: 'old', updatedAt: '2026-05-01T00:00:00.000Z' },
  ];
  assert.equal(filterByDateRange(items, '7d', now).length, 1);
  assert.equal(filterByDateRange(items, '90d', now).length, 2);
  assert.equal(filterByDateRange(items, 'all', now).length, 2);
});
