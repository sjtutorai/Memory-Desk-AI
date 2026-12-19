import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Inbox,
  Ticket,
  Users,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import type { SystemHealthResponse } from '../services/apiClient';
import {
  type AIActivityLog,
  type BusinessMembership,
  type Conversation,
  type Customer,
  type SupportTicket,
} from '../types/domain';
import {
  computeOperationalSummary,
  filterByDateRange,
  type DateRangeFilter,
} from '../utils/analytics';

interface DashboardPageProps {
  customers: Customer[];
  conversations: Conversation[];
  tickets: SupportTicket[];
  aiActivityLogs: AIActivityLog[];
  teamMembers: BusinessMembership[];
  loading: boolean;
  health: SystemHealthResponse | null;
  onNavigate: (route: string) => void;
}

const DATE_RANGES: Array<{ value: DateRangeFilter; label: string }> = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
];

export function DashboardPage({
  customers,
  conversations,
  tickets,
  aiActivityLogs,
  teamMembers,
  loading,
  health,
  onNavigate,
}: DashboardPageProps) {
  const { activeBusiness } = useAuth();
  const [dateRange, setDateRange] = useState<DateRangeFilter>('all');

  const filteredConvs = useMemo(
    () => filterByDateRange(conversations, dateRange),
    [conversations, dateRange]
  );
  const filteredTickets = useMemo(
    () => filterByDateRange(tickets, dateRange),
    [tickets, dateRange]
  );
  const filteredLogs = useMemo(
    () => filterByDateRange(aiActivityLogs, dateRange),
    [aiActivityLogs, dateRange]
  );

  const summary = useMemo(
    () =>
      computeOperationalSummary(customers, filteredConvs, filteredTickets, {
        aiLogs: filteredLogs,
        teamMembers,
      }),
    [customers, filteredConvs, filteredTickets, filteredLogs, teamMembers]
  );

  const customerMap = useMemo(() => new Map(customers.map((c) => [c.id, c])), [customers]);

  const formatDuration = (minutes: number | null) => {
    if (minutes === null) return 'No resolved tickets';
    if (minutes < 60) return `${minutes} min`;
    return `${(minutes / 60).toFixed(1)} hrs`;
  };

  const recentActivity = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'Conversation' | 'Ticket';
      title: string;
      meta: string;
      status: string;
      ts: string;
      route: string;
    }> = [];

    for (const c of filteredConvs) {
      const cust = customerMap.get(c.customerId);
      items.push({
        id: `conv_${c.id}`,
        kind: 'Conversation',
        title: c.title,
        meta: `${cust?.fullName || c.customerId} · ${c.channel} · ${c.messageCount} messages`,
        status: c.status.replace('_', ' '),
        ts: c.updatedAt || c.createdAt || '',
        route: '/business/inbox',
      });
    }

    for (const t of filteredTickets) {
      const cust = customerMap.get(t.customerId);
      items.push({
        id: `tkt_${t.id}`,
        kind: 'Ticket',
        title: t.title,
        meta: `${cust?.fullName || t.customerId} · ${t.priority} · ${t.id}`,
        status: t.status,
        ts: t.updatedAt || t.createdAt || '',
        route: `/business/tickets/${t.id}`,
      });
    }

    return items
      .sort((a, b) => Date.parse(b.ts || '0') - Date.parse(a.ts || '0'))
      .slice(0, 8);
  }, [filteredConvs, filteredTickets, customerMap]);

  const kpiCards = [
    {
      label: 'Total Customers',
      value: summary.totalCustomers,
      sub: `${customers.filter((c) => (c.status || 'active') === 'active').length} active · ${customers.filter((c) => c.status === 'at_risk').length} at risk`,
      icon: Users,
      accent: 'text-slate-600 dark:text-slate-400',
    },
    {
      label: 'Open Tickets',
      value: summary.openTickets,
      sub: `${summary.newTickets} new · ${summary.escalatedTickets} escalated`,
      icon: Ticket,
      accent: 'text-blue-700 dark:text-blue-400',
    },
    {
      label: 'Pending Tickets',
      value: summary.pendingTickets,
      sub: 'In Progress & Waiting for Customer',
      icon: Clock,
      accent: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Resolved Tickets',
      value: summary.resolvedTickets + summary.closedTickets,
      sub: `${summary.resolutionRatePercent}% completion rate (${formatDuration(summary.averageResolutionMinutes)} avg)`,
      icon: CheckCircle2,
      accent: 'text-emerald-600 dark:text-emerald-400',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Workspace Header & Date Filter */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
            {activeBusiness?.name || 'Business Workspace'} · Live Firestore Analytics
          </p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Real-time customer support volume, ticket progress, and Hindsight memory continuity.
            {activeBusiness?.inviteCode && (
              <span className="ml-2 font-mono text-xs text-slate-700 dark:text-slate-200">
                Customer Invite Code: <strong>{activeBusiness.inviteCode}</strong>
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {DATE_RANGES.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDateRange(opt.value)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  dateRange === opt.value
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 4 Primary KPI Cards */}
      {loading && customers.length === 0 && tickets.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="skeleton-shimmer bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 h-28"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpiCards.map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.label}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.04 }}
                className="card-hover bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{card.label}</span>
                  <Icon className={`w-4 h-4 ${card.accent}`} aria-hidden="true" />
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-950 dark:text-white tabular-nums font-display">
                  {card.value}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                  {card.sub}
                </p>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Main Analytics & Activity Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Support Activity */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Recent Support Activity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest live conversations and tickets in your workspace
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <button
                type="button"
                onClick={() => onNavigate('/business/inbox')}
                className="text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Inbox
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/business/tickets')}
                className="text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Tickets
              </button>
            </div>
          </div>

          {recentActivity.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-3">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No support activity yet
              </p>
              <p className="max-w-md mx-auto">
                Add your first customer or share your invite code ({activeBusiness?.inviteCode}) so
                customers can connect and message your AI Support Agent.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/business/customers')}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  Add Customer
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/business/agent')}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Open AI Support Agent
                </button>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentActivity.map((item) => (
                <li
                  key={item.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono text-blue-700 dark:text-blue-400 font-semibold">
                        {item.kind}
                      </span>
                      <span className="text-[11px] text-slate-400">·</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {item.meta}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.route)}
                    className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline shrink-0"
                  >
                    Open
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Right Column: Ticket Status Distribution, Team Workload & AI Readiness */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Ticket Breakdown &amp; SLA Health
              </h2>
              {summary.highPriorityTickets > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400">
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  {summary.highPriorityTickets} High/Critical
                </span>
              )}
            </div>

            <div className="space-y-2.5 text-xs">
              {summary.ticketsByStatus.map((row) => {
                const pct =
                  filteredTickets.length > 0
                    ? Math.round((row.count / filteredTickets.length) * 100)
                    : 0;
                return (
                  <div key={row.status} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-700 dark:text-slate-300">{row.status}</span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {row.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-700 dark:bg-blue-500 rounded-full transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-400">Customer Satisfaction (CSAT)</span>
              <span className="font-semibold text-slate-950 dark:text-white tabular-nums">
                {summary.csatAverage !== null
                  ? `${summary.csatAverage} / 5.0 (${summary.csatResponseCount})`
                  : 'No ratings yet'}
              </span>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
                Support Team Workload ({teamMembers.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('/business/team')}
                className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
              >
                Team
              </button>
            </div>

            {summary.teamWorkload.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Invite support agents in Team Management to assign tickets and conversations.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-medium">Member</th>
                      <th className="px-3 py-2 font-medium">Assigned</th>
                      <th className="px-3 py-2 font-medium">Resolved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {summary.teamWorkload.map((member) => (
                      <tr key={member.memberId}>
                        <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                          {member.name}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {member.assignedCount}
                        </td>
                        <td className="px-3 py-2 font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {member.resolvedCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-white">
              AI &amp; Hindsight Activity
            </h2>
            <div className="space-y-2 tabular-nums">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Hindsight Memory Engine</span>
                <span
                  className={
                    health?.hindsight.healthy
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'text-amber-700 dark:text-amber-400 font-semibold'
                  }
                >
                  {health?.hindsight.healthy
                    ? `Online v${health.hindsight.version || '1.3.2'}`
                    : 'Initializing'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">Gemini Reasoning Engine</span>
                <span className="font-mono text-slate-900 dark:text-white">
                  {health?.geminiConfigured ? 'Connected' : 'Pending Key'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  Retain / Recall / Reflect Ops
                </span>
                <span className="font-mono text-slate-900 dark:text-white">
                  {summary.hindsightRetains} / {summary.hindsightRecalls} / {summary.hindsightReflects}
                </span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('/business/agent')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
              >
                <Bot className="w-3.5 h-3.5" aria-hidden="true" />
                AI Support Agent
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/business/inbox')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                <Inbox className="w-3.5 h-3.5" aria-hidden="true" />
                Customer Inbox
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
