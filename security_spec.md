# MemoryDesk AI — Multi-Tenant Security Specification

## 1. Data Invariants
1. **Default-Deny Catch-All**: Unmatched paths are explicitly denied (`allow read, write: if false`).
2. **Verified Identity**: All reads/writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Three Portals, No Public Super Admin Signup**:
   - `super_admin`: Bootstrapped `sjtutorai@gmail.com`; full platform control, creates/suspends/removes `platform_admins`, approves/rejects/suspends/reactivates businesses, monitors integrations and platform settings.
   - `platform_admin`: Provisioned exclusively by `super_admin` in `/platform_admins`; approves businesses and monitors platform activity. Cannot modify `super_admin` or create other `super_admin` accounts.
   - `business_owner`: Registers business (always created with `status == 'pending_approval'`), manages approved business workspace, customers, inbox, tickets, settings, and invites `support_agent` team members.
   - `support_agent`: Signs in via Business portal and claims an authorized invite in `/business_memberships`; operates only inside their assigned approved `businessId`.
   - `customer`: Registers via Customer portal (Google or Email/Password), connects to approved businesses, chats with AI support agent, submits tickets, and reads/writes **strictly their own** conversations, messages, tickets, and public ticket comments.
4. **Multi-Tenant Business Isolation**: Every customer, conversation, ticket, note, follow-up, and business setting is bound to `businessId`. Members of Business A cannot read or write records of Business B.
5. **Strict Customer Privacy**: A customer cannot read another customer's profile, conversations, messages, tickets, or internal team notes/comments (`visibility == 'internal'`).
6. **Isolated Memory Banks**: Every `/customers/{customerId}` record binds `hindsightBankId` strictly to `'customer_' + businessId + '_' + customerId`.
7. **Immutable Append-Only Logs & Subcollections**: `/audit_logs`, `/ai_activity_logs`, `/conversations/{id}/messages`, and `/support_tickets/{id}/comments` disallow client updates and deletes.
8. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time`; `createdAt`, `businessId`, `ownerUid`, and `hindsightBankId` are immutable on updates.

## 2. Adversarial Scenarios Enforced
1. Public user attempts to register `/users/{uid}` with `role: "super_admin"` or `"platform_admin"` -> `PERMISSION_DENIED`.
2. Business owner registers `/businesses/{id}` attempting `status: "approved"` -> `PERMISSION_DENIED`.
3. Business A staff attempts to read `/support_tickets/{id}` belonging to Business B -> `PERMISSION_DENIED`.
4. Customer A attempts to read Customer B's conversation or ticket -> `PERMISSION_DENIED`.
5. Customer attempts to read internal ticket comment (`visibility == 'internal'`) or `/customer_notes/{id}` -> `PERMISSION_DENIED`.
6. Unverified token attempts write -> `PERMISSION_DENIED`.
7. Cross-business Hindsight bank ID tampering (`hindsightBankId` mismatch) -> `PERMISSION_DENIED`.
8. Suspended or pending business staff attempts to mutate operational records -> `PERMISSION_DENIED`.
