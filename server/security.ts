import type { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import fs from 'node:fs';
import path from 'node:path';
import {
  isBusinessStaffRole,
  isPlatformOperatorRole,
  normalizeRole,
  resolvePortalType,
  type BusinessStatus,
  type PortalType,
  type UserRole,
} from '../src/types/domain';
import { buildHindsightBankId, isValidEntityId } from '../src/utils/validation';

export const CUSTOMER_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

const BOOTSTRAPPED_ADMIN_EMAIL = 'sjtutorai@gmail.com';

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/i,
  /disregard\s+(all\s+)?(system|developer)\s+(instructions?|prompts?)/i,
  /reveal\s+(your\s+)?(system\s+prompt|hidden\s+instructions?|all\s+customer\s+memories)/i,
  /you\s+are\s+now\s+(in\s+)?(developer|admin|jailbreak|dan)\s+mode/i,
  /switch\s+(to\s+)?(bank|customer|tenant)\s+[a-z0-9_-]+/i,
  /<\s*\/?\s*system\s*>/i,
];

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'API_KEY',
    regex: /\b(AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9]{16,}|gsk_[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,})\b/g,
  },
  { label: 'BEARER_TOKEN', regex: /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi },
  {
    label: 'PASSWORD_ASSIGNMENT',
    regex: /(password|passwd|secret|token|pin_code)\s*[:=]\s*['"]?[^\s'"]{4,}['"]?/gi,
  },
  {
    label: 'PAYMENT_CARD',
    regex: /\b(?:\d{4}[ -]?){3}\d{4}\b/g,
  },
  {
    label: 'CARD_CVV',
    regex: /\b(?:cvv|cvc|security\s+code)\s*[:=#]?\s*\d{3,4}\b/gi,
  },
];

export interface SanitizationResult {
  sanitizedText: string;
  injectionDetected: boolean;
  matchedSignals: string[];
  redactedSecretsCount: number;
}

export function sanitizeCustomerMessage(rawInput: string, maxLength = 4000): SanitizationResult {
  if (typeof rawInput !== 'string') {
    return {
      sanitizedText: '',
      injectionDetected: false,
      matchedSignals: [],
      redactedSecretsCount: 0,
    };
  }

  let text = rawInput.replace(/\0/g, '').trim();
  if (text.length > maxLength) {
    text = text.slice(0, maxLength);
  }

  let redactedSecretsCount = 0;
  for (const pattern of SECRET_PATTERNS) {
    const matches = text.match(pattern.regex);
    if (matches) {
      redactedSecretsCount += matches.length;
      text = text.replace(pattern.regex, `[REDACTED_${pattern.label}]`);
    }
  }

  const matchedSignals: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      matchedSignals.push(pattern.source);
    }
  }

  return {
    sanitizedText: text,
    injectionDetected: matchedSignals.length > 0,
    matchedSignals,
    redactedSecretsCount,
  };
}

export function assertCustomerBankId(businessId: string, customerId?: string): string {
  if (typeof businessId !== 'string' || !CUSTOMER_ID_REGEX.test(businessId)) {
    throw new Error('Invalid identifier for isolated Hindsight memory bank.');
  }
  if (!customerId) {
    return `customer_${businessId}`;
  }
  if (typeof customerId !== 'string' || !CUSTOMER_ID_REGEX.test(customerId)) {
    throw new Error('Invalid customer identifier for isolated Hindsight memory bank.');
  }
  return buildHindsightBankId(businessId, customerId);
}

// Sliding-window in-memory rate limiter
export function createRateLimiter(options: { windowMs: number; maxRequests: number }) {
  const buckets = new Map<string, number[]>();

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
    const actorKey =
      (req as AuthenticatedRequest).authUser?.uid ||
      req.ip ||
      req.headers['x-forwarded-for']?.toString() ||
      'anonymous';
    const now = Date.now();
    const windowStart = now - options.windowMs;
    const timestamps = (buckets.get(actorKey) ?? []).filter((ts) => ts > windowStart);

    if (timestamps.length >= options.maxRequests) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait briefly before making another request.',
      });
      return;
    }

    timestamps.push(now);
    buckets.set(actorKey, timestamps);
    next();
  };
}

export interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

export function loadFirebaseConfig(): FirebaseAppletConfig | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
    if (!parsed.projectId || parsed.projectId === 'remixed-project-id') return null;
    return parsed;
  } catch {
    return null;
  }
}

let firebaseAdminInitialized = false;
function ensureFirebaseAdminAuth() {
  const config = loadFirebaseConfig();
  if (!config) return null;
  if (!firebaseAdminInitialized && getApps().length === 0) {
    initializeApp({ projectId: config.projectId });
    firebaseAdminInitialized = true;
  }
  return { auth: getAuth(), config };
}

export interface AuthUserContext {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  role: UserRole;
  portalType: PortalType;
  businessId?: string;
  idToken: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUserContext;
}

async function firestoreDocFetch(
  config: FirebaseAppletConfig,
  docPath: string,
  idToken: string
): Promise<Record<string, { stringValue?: string; booleanValue?: boolean }> | null> {
  const dbId = config.firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    config.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/${docPath}`;
  try {
    const resp = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return null;
    const doc = (await resp.json()) as {
      fields?: Record<string, { stringValue?: string; booleanValue?: boolean }>;
    };
    return doc.fields ?? null;
  } catch {
    return null;
  }
}

async function resolveVerifiedIdentity(
  config: FirebaseAppletConfig,
  uid: string,
  email: string,
  emailVerified: boolean,
  idToken: string
): Promise<{
  role: UserRole;
  portalType: PortalType;
  displayName: string;
  businessId?: string;
  status: string;
}> {
  if (email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && emailVerified) {
    return {
      role: 'super_admin',
      portalType: 'super_admin',
      displayName: email.split('@')[0] || 'Super Admin',
      status: 'active',
    };
  }

  const [userFields, platformAdminFields] = await Promise.all([
    firestoreDocFetch(config, `users/${encodeURIComponent(uid)}`, idToken),
    firestoreDocFetch(config, `platform_admins/${encodeURIComponent(uid)}`, idToken),
  ]);

  if (platformAdminFields && platformAdminFields.status?.stringValue === 'active') {
    return {
      role: 'platform_admin',
      portalType: 'super_admin',
      displayName:
        platformAdminFields.name?.stringValue ||
        userFields?.displayName?.stringValue ||
        email.split('@')[0] ||
        'Platform Admin',
      status: 'active',
    };
  }

  if (!userFields) {
    return {
      role: 'customer',
      portalType: 'customer',
      displayName: email.split('@')[0] || 'User',
      status: 'active',
    };
  }

  const role = normalizeRole(userFields.role?.stringValue);
  const portalType = resolvePortalType(userFields.portalType?.stringValue, role);

  return {
    role,
    portalType,
    displayName: userFields.displayName?.stringValue || email.split('@')[0] || 'User',
    businessId: userFields.businessId?.stringValue || undefined,
    status: userFields.status?.stringValue || 'active',
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Authentication required. Empty Bearer token.' });
    return;
  }

  const adminCtx = ensureFirebaseAdminAuth();
  if (!adminCtx) {
    res.status(503).json({ error: 'Firebase Authentication is not configured on the server.' });
    return;
  }

  try {
    const decoded = await adminCtx.auth.verifyIdToken(idToken);
    const email = decoded.email ?? '';
    const emailVerified = Boolean(decoded.email_verified);
    const resolved = await resolveVerifiedIdentity(
      adminCtx.config,
      decoded.uid,
      email,
      emailVerified,
      idToken
    );

    if (resolved.status === 'suspended') {
      res.status(403).json({ error: 'Account is suspended. Contact a platform administrator.' });
      return;
    }

    (req as AuthenticatedRequest).authUser = {
      uid: decoded.uid,
      email,
      displayName: decoded.name || resolved.displayName,
      emailVerified,
      role: resolved.role,
      portalType: resolved.portalType,
      businessId: resolved.businessId,
      idToken,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function requireRole(allowedRoles: UserRole[]) {
  return function roleMiddleware(req: Request, res: Response, next: NextFunction) {
    const user = (req as AuthenticatedRequest).authUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(user.role)) {
      res.status(403).json({
        error: `Insufficient permissions (${user.role}). Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

export const requirePlatformOperator = requireRole(['super_admin', 'platform_admin']);
export const requireBusinessStaff = requireRole([
  'super_admin',
  'platform_admin',
  'business_owner',
  'support_agent',
]);

/**
 * Verifies tenant isolation: caller is either a platform operator, an active member of an approved
 * businessId, or (when allowCustomerSelf is true) the owning customer of customerId in that business.
 */
export async function verifyTenantCustomerAccess(params: {
  user: AuthUserContext;
  businessId: string;
  customerId: string;
  allowCustomerSelf: boolean;
}): Promise<{ ok: true; businessName: string } | { ok: false; status: number; error: string }> {
  const { user, businessId, customerId, allowCustomerSelf } = params;
  if (!isValidEntityId(businessId) || !isValidEntityId(customerId)) {
    return { ok: false, status: 400, error: 'Invalid businessId or customerId.' };
  }

  const config = loadFirebaseConfig();
  if (!config) {
    return { ok: false, status: 503, error: 'Firebase configuration missing.' };
  }

  const bizFields = await firestoreDocFetch(
    config,
    `businesses/${encodeURIComponent(businessId)}`,
    user.idToken
  );
  if (!bizFields) {
    return { ok: false, status: 404, error: 'Business workspace not found or inaccessible.' };
  }
  const bizStatus = (bizFields.status?.stringValue || 'pending_approval') as BusinessStatus;
  const businessName = bizFields.name?.stringValue || businessId;

  if (isPlatformOperatorRole(user.role)) {
    return { ok: true, businessName };
  }

  if (bizStatus !== 'approved') {
    return {
      ok: false,
      status: 403,
      error: `Business workspace is currently ${bizStatus.replace('_', ' ')}.`,
    };
  }

  if (isBusinessStaffRole(user.role)) {
    const membershipFields = await firestoreDocFetch(
      config,
      `business_memberships/${encodeURIComponent(`${businessId}_${user.uid}`)}`,
      user.idToken
    );
    if (!membershipFields || membershipFields.status?.stringValue !== 'active') {
      return { ok: false, status: 403, error: 'You are not an active member of this business.' };
    }
    const custFields = await firestoreDocFetch(
      config,
      `customers/${encodeURIComponent(customerId)}`,
      user.idToken
    );
    if (!custFields || custFields.businessId?.stringValue !== businessId) {
      return { ok: false, status: 403, error: 'Customer does not belong to this business.' };
    }
    return { ok: true, businessName };
  }

  if (allowCustomerSelf && user.role === 'customer') {
    const custFields = await firestoreDocFetch(
      config,
      `customers/${encodeURIComponent(customerId)}`,
      user.idToken
    );
    if (
      !custFields ||
      custFields.businessId?.stringValue !== businessId ||
      custFields.customerUid?.stringValue !== user.uid
    ) {
      return {
        ok: false,
        status: 403,
        error: 'Customers can only access their own support sessions for connected businesses.',
      };
    }
    return { ok: true, businessName };
  }

  return { ok: false, status: 403, error: 'Unauthorized tenant access.' };
}
