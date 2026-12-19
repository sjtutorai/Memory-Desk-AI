import { ALL_USER_ROLES, normalizeRole, type UserRole } from '../types/domain';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const HINDSIGHT_BANK_PATTERN = /^customer_[a-zA-Z0-9_-]+$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const URL_PATTERN = /^https?:\/\/[^\s]+$/i;

export const FIELD_LIMITS = {
  idMax: 128,
  nameMax: 120,
  emailMax: 254,
  companyMax: 120,
  phoneMax: 40,
  titleMax: 200,
  summaryMax: 500,
  descriptionMax: 4000,
  notesMax: 4000,
  messageMax: 8000,
  departmentMax: 80,
  addressMax: 240,
  logoMaxBytes: 2 * 1024 * 1024,
} as const;

export function isValidEntityId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= FIELD_LIMITS.idMax &&
    ID_PATTERN.test(id)
  );
}

/**
 * Generates an isolated Hindsight bank ID strictly scoped to businessId + customerId.
 */
export function buildHindsightBankId(businessId: string, customerId?: string): string {
  if (!customerId) {
    // Legacy signature fallback when only a single scoped ID is supplied
    const cleaned = businessId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!isValidEntityId(cleaned)) {
      throw new Error('Invalid customer ID for Hindsight bank isolation.');
    }
    const bankId = `customer_${cleaned}`;
    if (!HINDSIGHT_BANK_PATTERN.test(bankId)) {
      throw new Error('Generated Hindsight bank ID failed pattern validation.');
    }
    return bankId;
  }

  const cleanBiz = businessId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanCust = customerId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!isValidEntityId(cleanBiz) || !isValidEntityId(cleanCust)) {
    throw new Error('Invalid business or customer ID for Hindsight bank isolation.');
  }
  const bankId = `customer_${cleanBiz}_${cleanCust}`;
  if (bankId.length > FIELD_LIMITS.idMax || !HINDSIGHT_BANK_PATTERN.test(bankId)) {
    throw new Error('Generated Hindsight bank ID failed pattern or length validation.');
  }
  return bankId;
}

export function validateBusinessRegistrationInput(input: {
  name: string;
  category: string;
  description: string;
  email: string;
  phone: string;
  website?: string;
  address: string;
  country: string;
  city: string;
  state: string;
  ownerName: string;
  ownerEmail: string;
}): string | null {
  if (input.name.trim().length < 2 || input.name.trim().length > FIELD_LIMITS.nameMax) {
    return `Business name must be between 2 and ${FIELD_LIMITS.nameMax} characters.`;
  }
  if (!input.category.trim()) {
    return 'Business category is required.';
  }
  if (input.description.trim().length < 10 || input.description.trim().length > 1500) {
    return 'Business description must be between 10 and 1500 characters.';
  }
  if (!EMAIL_PATTERN.test(input.email.trim())) {
    return 'Please provide a valid business email address.';
  }
  if (input.phone.trim().length < 5 || input.phone.trim().length > FIELD_LIMITS.phoneMax) {
    return 'Please provide a valid business phone number.';
  }
  const website = (input.website ?? '').trim();
  if (website && !URL_PATTERN.test(website)) {
    return 'Website must start with http:// or https://.';
  }
  if (input.address.trim().length < 3 || input.address.trim().length > FIELD_LIMITS.addressMax) {
    return 'Street address is required.';
  }
  if (input.country.trim().length < 2 || input.city.trim().length < 2 || input.state.trim().length < 2) {
    return 'Country, state, and city are required.';
  }
  if (input.ownerName.trim().length < 2 || input.ownerName.trim().length > FIELD_LIMITS.nameMax) {
    return 'Business owner full name is required.';
  }
  if (!EMAIL_PATTERN.test(input.ownerEmail.trim())) {
    return 'Please provide a valid business owner email address.';
  }
  return null;
}

export function validateLogoFile(file: { type: string; size: number }): string | null {
  const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
  if (!allowed.includes(file.type)) {
    return 'Logo must be a PNG, JPEG, WEBP, or SVG image.';
  }
  if (file.size > FIELD_LIMITS.logoMaxBytes) {
    return 'Logo file size must be 2 MB or smaller.';
  }
  return null;
}

export function validateCustomerInput(input: {
  fullName: string;
  email: string;
  company: string;
  phone?: string;
}): string | null {
  const fullName = input.fullName.trim();
  const email = input.email.trim();
  const company = input.company.trim();
  const phone = (input.phone ?? '').trim();

  if (fullName.length < 1 || fullName.length > FIELD_LIMITS.nameMax) {
    return `Full name must be between 1 and ${FIELD_LIMITS.nameMax} characters.`;
  }
  if (email.length < 3 || email.length > FIELD_LIMITS.emailMax || !EMAIL_PATTERN.test(email)) {
    return 'Please provide a valid email address.';
  }
  if (company.length < 1 || company.length > FIELD_LIMITS.companyMax) {
    return `Company name must be between 1 and ${FIELD_LIMITS.companyMax} characters.`;
  }
  if (phone.length > FIELD_LIMITS.phoneMax) {
    return `Phone number must be at most ${FIELD_LIMITS.phoneMax} characters.`;
  }
  return null;
}

export function validateTicketInput(input: {
  customerId: string;
  title: string;
  description: string;
  internalNotes?: string;
  satisfactionRating?: number;
}): string | null {
  if (!isValidEntityId(input.customerId)) {
    return 'A valid customer must be selected.';
  }
  const title = input.title.trim();
  const description = input.description.trim();
  const notes = (input.internalNotes ?? '').trim();

  if (title.length < 1 || title.length > FIELD_LIMITS.titleMax) {
    return `Ticket title must be between 1 and ${FIELD_LIMITS.titleMax} characters.`;
  }
  if (description.length < 1 || description.length > FIELD_LIMITS.descriptionMax) {
    return `Description must be between 1 and ${FIELD_LIMITS.descriptionMax} characters.`;
  }
  if (notes.length > FIELD_LIMITS.notesMax) {
    return `Internal notes must be at most ${FIELD_LIMITS.notesMax} characters.`;
  }
  if (
    input.satisfactionRating !== undefined &&
    (input.satisfactionRating < 1 || input.satisfactionRating > 5)
  ) {
    return 'Satisfaction rating must be between 1 and 5.';
  }
  return null;
}

export function canRolePerform(
  role: UserRole | string,
  action:
    | 'view_platform_admin'
    | 'manage_platform_admins'
    | 'approve_businesses'
    | 'manage_business_team'
    | 'manage_business_settings'
    | 'work_business_tickets'
    | 'access_customer_portal'
): boolean {
  const normalized = normalizeRole(role);
  if (!ALL_USER_ROLES.includes(normalized)) return false;

  switch (action) {
    case 'view_platform_admin':
    case 'approve_businesses':
      return normalized === 'super_admin' || normalized === 'platform_admin';
    case 'manage_platform_admins':
      return normalized === 'super_admin';
    case 'manage_business_team':
    case 'manage_business_settings':
      return normalized === 'business_owner';
    case 'work_business_tickets':
      return normalized === 'business_owner' || normalized === 'support_agent';
    case 'access_customer_portal':
      return normalized === 'customer';
    default:
      return false;
  }
}

export function slugifyId(prefix: string, seed?: string): string {
  const base = (seed ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  const rand = Math.random().toString(36).slice(2, 7);
  const ts = Date.now().toString(36);
  return [prefix, base, ts, rand].filter(Boolean).join('_').slice(0, 48);
}

export function generateInviteCode(businessName: string): string {
  const prefix = businessName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4) || 'BIZ';
  const suffix = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return `${prefix}-${suffix}`;
}
