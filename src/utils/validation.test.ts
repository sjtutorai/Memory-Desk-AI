import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHindsightBankId,
  canRolePerform,
  generateInviteCode,
  isValidEntityId,
  validateBusinessRegistrationInput,
  validateCustomerInput,
  validateLogoFile,
  validateTicketInput,
} from './validation';
import {
  isBusinessOwnerRole,
  isBusinessStaffRole,
  isCustomerRole,
  isPlatformOperatorRole,
  isSuperAdminRole,
  normalizeRole,
  resolvePortalType,
} from '../types/domain';

test('buildHindsightBankId enforces strict business+customer bank isolation prefix', () => {
  assert.equal(buildHindsightBankId('biz_northstar', 'cust_01'), 'customer_biz_northstar_cust_01');
  assert.equal(buildHindsightBankId('cust_01'), 'customer_cust_01');
  assert.equal(isValidEntityId('cust-01_a'), true);
  assert.equal(isValidEntityId('../etc/passwd'), false);
});

test('validateBusinessRegistrationInput validates complete business application fields', () => {
  assert.equal(
    validateBusinessRegistrationInput({
      name: 'Northstar Fiber Networks',
      category: 'Telecom & ISP',
      description: 'Regional fiber broadband provider serving enterprise and residential customers.',
      email: 'support@northstar.io',
      phone: '+1 415 555 0140',
      website: 'https://northstar.io',
      address: '500 Market Street, Suite 400',
      country: 'United States',
      state: 'California',
      city: 'San Francisco',
      ownerName: 'Alex Rivera',
      ownerEmail: 'alex@northstar.io',
    }),
    null
  );

  assert.notEqual(
    validateBusinessRegistrationInput({
      name: 'A',
      category: '',
      description: 'Too short',
      email: 'not-an-email',
      phone: '12',
      website: 'ftp://bad',
      address: 'x',
      country: 'U',
      state: 'C',
      city: 'S',
      ownerName: 'A',
      ownerEmail: 'bad',
    }),
    null
  );
});

test('validateLogoFile allows PNG/JPEG/WEBP/SVG up to 2MB', () => {
  assert.equal(validateLogoFile({ type: 'image/png', size: 1024 * 500 }), null);
  assert.notEqual(validateLogoFile({ type: 'application/pdf', size: 1024 }), null);
  assert.notEqual(validateLogoFile({ type: 'image/png', size: 3 * 1024 * 1024 }), null);
});

test('validateCustomerInput enforces blueprint lengths and email format', () => {
  assert.equal(
    validateCustomerInput({
      fullName: 'Elena Vance',
      email: 'elena@northstar.io',
      company: 'Northstar Logistics',
      phone: '+1 415 555 0199',
    }),
    null
  );
  assert.notEqual(
    validateCustomerInput({
      fullName: '',
      email: 'invalid-email',
      company: 'Acme',
    }),
    null
  );
});

test('validateTicketInput rejects invalid customer ID or out-of-range rating', () => {
  assert.equal(
    validateTicketInput({
      customerId: 'cust_01',
      title: 'Evening packet loss',
      description: 'Latency spikes at 8 PM daily.',
    }),
    null
  );
  assert.notEqual(
    validateTicketInput({
      customerId: 'bad/id',
      title: 'Valid',
      description: 'Valid',
    }),
    null
  );
  assert.notEqual(
    validateTicketInput({
      customerId: 'cust_01',
      title: 'Valid',
      description: 'Valid',
      satisfactionRating: 6,
    }),
    null
  );
});

test('multi-tenant 5-role RBAC normalization and permission checks enforce strict boundaries', () => {
  assert.equal(normalizeRole('super_admin'), 'super_admin');
  assert.equal(normalizeRole('platform_admin'), 'platform_admin');
  assert.equal(normalizeRole('business_owner'), 'business_owner');
  assert.equal(normalizeRole('support_agent'), 'support_agent');
  assert.equal(normalizeRole('customer'), 'customer');

  assert.equal(isSuperAdminRole('platform_admin'), false);
  assert.equal(isPlatformOperatorRole('platform_admin'), true);
  assert.equal(isBusinessOwnerRole('support_agent'), false);
  assert.equal(isBusinessStaffRole('support_agent'), true);
  assert.equal(isCustomerRole('customer'), true);

  assert.equal(canRolePerform('super_admin', 'manage_platform_admins'), true);
  assert.equal(canRolePerform('platform_admin', 'manage_platform_admins'), false);
  assert.equal(canRolePerform('platform_admin', 'approve_businesses'), true);
  assert.equal(canRolePerform('business_owner', 'manage_business_team'), true);
  assert.equal(canRolePerform('support_agent', 'manage_business_team'), false);
  assert.equal(canRolePerform('support_agent', 'work_business_tickets'), true);
  assert.equal(canRolePerform('customer', 'work_business_tickets'), false);
  assert.equal(canRolePerform('customer', 'access_customer_portal'), true);
});

test('generateInviteCode produces formatted uppercase invite codes', () => {
  const code = generateInviteCode('Northstar Networks');
  assert.match(code, /^[A-Z0-9]{1,4}-[A-Z0-9]+$/);
});

test('resolvePortalType safely falls back from role when portalType is missing on legacy user docs', () => {
  assert.equal(resolvePortalType(undefined, 'super_admin'), 'super_admin');
  assert.equal(resolvePortalType(undefined, 'platform_admin'), 'super_admin');
  assert.equal(resolvePortalType(undefined, 'admin'), 'business');
  assert.equal(resolvePortalType(undefined, 'agent'), 'business');
  assert.equal(resolvePortalType(undefined, 'business_owner'), 'business');
  assert.equal(resolvePortalType(undefined, 'support_agent'), 'business');
  assert.equal(resolvePortalType(undefined, 'customer'), 'customer');
  assert.equal(resolvePortalType(undefined, undefined), 'customer');
  assert.equal(resolvePortalType('business', 'customer'), 'business');
});
