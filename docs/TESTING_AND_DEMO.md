# Testing & Live Demonstration Guide

## 1. Automated Test Suite

### Pure Unit Tests
Verify input validation, 5-role RBAC permissions, prompt-injection sanitization, payment card/secret redaction, Hindsight bank ID isolation, 7-status ticket analytics, real resolution time, and honest CSAT calculation:
```bash
npx tsx --test src/utils/*.test.ts server/security.test.ts
```

### Live Hindsight Integration Test
Boots the real Hindsight API (`v1.3.2`) + embedded `pg0` PostgreSQL, provisions two isolated customer banks (`test_iso_a` and `test_iso_b`), executes `retain`, `recall`, and `reflect`, proves zero cross-customer leakage, inspects bank documents, and tears down cleanly:
```bash
npx tsx --test server/hindsight.integration.test.ts
```

### Firestore Rules & TypeScript Verification
```bash
npx eslint firestore.rules
npm run lint
npm run build
```

## 2. Signature 5-Step Demonstration Walkthrough (`/demo-live` or `/demo`)

1. Open `/demo-live` (public comparison sandbox) or `/demo` (authenticated workspace).
2. Click **Reset Demo Memory** if replaying to clear `customer_demo_marcus_live` via `DELETE /banks/{id}`.
3. Run **Interactions 1 through 5** sequentially and observe the **Without Memory** panel repeat questions while **With Hindsight** recalls prior router models, evening disconnect timing, DNS/IPv6 checks, and email preferences.
4. Expand the **Live Hindsight Technical Activity Panel** to inspect live recalled memory units, reflection synthesis, entity observations, and retain/recall latency.
