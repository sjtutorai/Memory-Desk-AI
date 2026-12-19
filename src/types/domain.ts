export type PortalType = 'super_admin' | 'business' | 'customer';

export type UserRole =
  | 'super_admin'
  | 'platform_admin'
  | 'business_owner'
  | 'support_agent'
  | 'customer';

export type BusinessStatus = 'pending_approval' | 'approved' | 'suspended' | 'rejected';

export type MembershipStatus = 'active' | 'invited' | 'suspended';

export type TicketStatus =
  | 'New'
  | 'Open'
  | 'In Progress'
  | 'Waiting for Customer'
  | 'Escalated'
  | 'Resolved'
  | 'Closed';

export const ALL_TICKET_STATUSES: TicketStatus[] = [
  'New',
  'Open',
  'In Progress',
  'Waiting for Customer',
  'Escalated',
  'Resolved',
  'Closed',
];

export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Critical';

export type IssueCategory =
  | 'Connectivity'
  | 'Billing'
  | 'Authentication'
  | 'Hardware'
  | 'Performance'
  | 'Account'
  | 'Feature Request'
  | 'Other';

export const ALL_ISSUE_CATEGORIES: IssueCategory[] = [
  'Connectivity',
  'Billing',
  'Authentication',
  'Hardware',
  'Performance',
  'Account',
  'Feature Request',
  'Other',
];

export type AccountTier = 'Standard' | 'Growth' | 'Enterprise';
export type CustomerStatus = 'active' | 'at_risk' | 'inactive';
export type ConversationChannel = 'Web Chat' | 'Email' | 'Portal' | 'API';
export type ThemePreference = 'light' | 'dark' | 'system';

export type BusinessCategory =
  | 'SaaS & Software'
  | 'Telecom & ISP'
  | 'E-Commerce & Retail'
  | 'Fintech & Payments'
  | 'Healthcare'
  | 'Education'
  | 'Logistics'
  | 'Other';

export const ALL_BUSINESS_CATEGORIES: BusinessCategory[] = [
  'SaaS & Software',
  'Telecom & ISP',
  'E-Commerce & Retail',
  'Fintech & Payments',
  'Healthcare',
  'Education',
  'Logistics',
  'Other',
];

export const ALL_USER_ROLES: UserRole[] = [
  'super_admin',
  'platform_admin',
  'business_owner',
  'support_agent',
  'customer',
];

export function normalizeRole(raw?: string | null): UserRole {
  if (
    raw === 'super_admin' ||
    raw === 'platform_admin' ||
    raw === 'business_owner' ||
    raw === 'support_agent' ||
    raw === 'customer'
  ) {
    return raw;
  }
  if (raw === 'admin' || raw === 'support_manager') {
    return 'business_owner';
  }
  if (raw === 'agent') {
    return 'support_agent';
  }
  return 'customer';
}

export function isSuperAdminRole(role?: string | null): boolean {
  return normalizeRole(role) === 'super_admin';
}

export function isPlatformOperatorRole(role?: string | null): boolean {
  const normalized = normalizeRole(role);
  return normalized === 'super_admin' || normalized === 'platform_admin';
}

export function isBusinessOwnerRole(role?: string | null): boolean {
  return normalizeRole(role) === 'business_owner';
}

export function isBusinessStaffRole(role?: string | null): boolean {
  const normalized = normalizeRole(role);
  return normalized === 'business_owner' || normalized === 'support_agent';
}

export function isCustomerRole(role?: string | null): boolean {
  return normalizeRole(role) === 'customer';
}

export function resolvePortalType(
  rawPortal?: string | null,
  rawRole?: string | null
): PortalType {
  if (rawPortal === 'super_admin' || rawPortal === 'business' || rawPortal === 'customer') {
    return rawPortal;
  }
  const role = normalizeRole(rawRole);
  if (role === 'super_admin' || role === 'platform_admin') {
    return 'super_admin';
  }
  if (isBusinessStaffRole(role)) {
    return 'business';
  }
  return 'customer';
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  portalType: PortalType;
  role: UserRole;
  status?: 'active' | 'suspended';
  businessId?: string;
  department?: string;
  phone?: string;
  photoUrl?: string;
  themePreference?: ThemePreference;
  createdAt?: string;
  updatedAt?: string;
}

export interface PlatformAdmin {
  id: string;
  uid?: string;
  email: string;
  name: string;
  role: 'platform_admin' | 'super_admin';
  status: 'active' | 'suspended' | 'invited';
  createdByUid: string;
  inviteDocId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Business {
  id: string;
  name: string;
  logoUrl?: string;
  category: BusinessCategory | string;
  description: string;
  email: string;
  phone: string;
  website?: string;
  address: string;
  country: string;
  city: string;
  state: string;
  ownerUid: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone?: string;
  status: BusinessStatus;
  rejectionReason?: string;
  inviteCode: string;
  reviewedByUid?: string;
  reviewedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface BusinessMembership {
  id: string;
  businessId: string;
  uid?: string;
  email: string;
  name: string;
  role: 'business_owner' | 'support_agent';
  department?: string;
  status: MembershipStatus;
  invitedByUid?: string;
  inviteDocId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomerConnection {
  id: string;
  businessId: string;
  customerUid: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  businessName: string;
  connectionType: 'directory' | 'invite_code' | 'business_added';
  status: 'active' | 'blocked';
  createdAt?: string;
  updatedAt?: string;
}

export interface Customer {
  id: string;
  businessId: string;
  customerUid?: string;
  fullName: string;
  email: string;
  company: string;
  phone?: string;
  accountTier: AccountTier;
  status?: CustomerStatus;
  hindsightBankId: string;
  memoryConsent: boolean;
  tags?: string[];
  ownerUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomerNote {
  id: string;
  businessId: string;
  customerId: string;
  authorUid: string;
  authorName: string;
  content: string;
  category: 'general' | 'preference' | 'escalation' | 'billing';
  createdAt?: string;
  updatedAt?: string;
}

export interface Conversation {
  id: string;
  businessId: string;
  customerId: string;
  customerUid?: string;
  ownerUid: string;
  assignedToUid?: string;
  title: string;
  channel: ConversationChannel;
  status: 'active' | 'pending_agent' | 'resolved' | 'archived';
  lastMessagePreview?: string;
  lastMessageAt?: string;
  messageCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface RecalledMemoryItem {
  id: string;
  text: string;
  type: string;
  context?: string | null;
  occurredStart?: string | null;
  occurred_start?: string;
  mentionedAt?: string | null;
  tags?: string[];
  metadata?: Record<string, string> | null;
}

export interface MemoryActivityTelemetry {
  bankId: string;
  recalledCount: number;
  recalledMemories: RecalledMemoryItem[];
  entities: Array<{ name: string; observation: string }>;
  reflectionText: string | null;
  retainedDocumentId: string | null;
  recallLatencyMs?: number;
  reflectLatencyMs?: number;
  retainLatencyMs?: number;
  traceSummary?: Record<string, unknown> | null;
}

export interface ProposedAIAction {
  actionId: string;
  toolName: string;
  label: string;
  requiresConfirmation: boolean;
  reason: string;
  args: Record<string, unknown>;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  businessId: string;
  customerId: string;
  customerUid?: string;
  senderType: 'customer' | 'ai_agent' | 'human_agent' | 'system';
  senderUid?: string;
  senderName?: string;
  content: string;
  recalledMemoriesCount?: number;
  recalledMemories?: RecalledMemoryItem[];
  retainedToHindsight?: boolean;
  model?: string;
  createdAt?: string;
}

export interface SupportTicket {
  id: string;
  businessId: string;
  customerId: string;
  customerUid?: string;
  ownerUid: string;
  assignedToUid?: string;
  conversationId?: string;
  title: string;
  description: string;
  category: IssueCategory;
  priority: TicketPriority;
  status: TicketStatus;
  createdByAi?: boolean;
  internalNotes?: string;
  dueDate?: string;
  resolvedAt?: string;
  satisfactionRating?: number;
  satisfactionComment?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TicketComment {
  id: string;
  businessId: string;
  ticketId: string;
  customerId: string;
  customerUid?: string;
  authorUid: string;
  authorName: string;
  authorRole: UserRole;
  visibility: 'public' | 'internal';
  content: string;
  createdAt?: string;
}

export interface FollowUpTask {
  id: string;
  businessId: string;
  customerId: string;
  ticketId?: string;
  assignedToUid: string;
  createdByUid: string;
  title: string;
  notes?: string;
  dueDate: string;
  status: 'pending' | 'completed' | 'cancelled';
  createdByAi?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AppNotification {
  id: string;
  businessId?: string;
  recipientUid: string;
  title: string;
  body: string;
  severity: 'info' | 'warning' | 'critical';
  linkRoute?: string;
  read: boolean;
  createdAt?: string;
}

export type AIOperationType =
  | 'chat_completion'
  | 'ticket_assist'
  | 'inbox_draft'
  | 'conversation_summary'
  | 'hindsight_retain'
  | 'hindsight_recall'
  | 'hindsight_reflect'
  | 'tool_execution';

export interface AIActivityLog {
  id: string;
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
  createdAt?: string;
}

export interface PlatformSettings {
  id: 'platform';
  platformName: string;
  supportEmail: string;
  requireBusinessApproval: boolean;
  allowCustomerGoogleSignIn: boolean;
  defaultAiModel: string;
  hindsightRetentionEnabled: boolean;
  securityAuditLogging: boolean;
  updatedByUid?: string;
  updatedAt?: string;
}

export interface BusinessSettings {
  id: string;
  businessId: string;
  aiAutoRespondInCustomerChat: boolean;
  aiAssistantTone: 'empathetic_concise' | 'technical_direct' | 'formal_enterprise';
  hindsightRetentionEnabled: boolean;
  hindsightRecallBudget: 'low' | 'mid' | 'high';
  updatedByUid?: string;
  updatedAt?: string;
}

export interface AuditLog {
  id: string;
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
  createdAt?: string;
}
