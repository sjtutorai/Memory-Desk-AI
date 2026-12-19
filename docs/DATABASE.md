# Database & Memory Separation Specification

MemoryDesk AI cleanly separates **operational records** (stored in Cloud Firestore) from **agent memory** (stored exclusively inside Hindsight).

## 1. Operational Schema (Cloud Firestore)

All schemas are defined in `/firebase-blueprint.json` and enforced by `/firestore.rules`:

| Collection | Purpose | Access Control |
|---|---|---|
| `users/{uid}` | Verified user profile & 5-role RBAC (`super_admin`, `admin`, `support_manager`, `support_agent`, `viewer`) | Owner read/edit safe fields; Admin/Super Admin manage roles |
| `admins/{uid}` | Explicit Administrator privilege registry | Owner read; Admin write (bootstrapped for `sjtutorai@gmail.com`) |
| `customers/{id}` | Customer CRM profile, `status`, & `hindsightBankId` (`customer_<id>`) | Active team read; Agent+ create/update; Admin+ delete |
| `customer_notes/{id}` | Categorized internal notes per customer (`general`, `preference`, `escalation`, `billing`) | Active team read; Agent+ create; Author/Admin delete |
| `conversations/{id}` | Multi-channel conversation metadata, assignee & summary | Active team read; Agent+ create/update; Admin+ delete |
| `conversations/{id}/messages/{msgId}` | Ordered message transcripts & `recalledCount` telemetry | Active team read; Agent+ create; immutable |
| `support_tickets/{id}` | 7-state tickets (`New`, `Open`, `In Progress`, `Waiting for Customer`, `Escalated`, `Resolved`, `Closed`), due date, linked KB IDs, & CSAT | Active team read; Agent+ create/update; Admin+ delete |
| `support_tickets/{id}/comments/{cmtId}` | Public replies and internal handoff notes on tickets | Active team read; Agent+ create; immutable |
| `follow_up_tasks/{id}` | Scheduled customer/ticket follow-up reminders | Active team read; Agent+ create/update; Manager+ delete |
| `knowledge_articles/{id}` | Published & draft company troubleshooting articles | Published readable by team; Manager+ edit/publish; Admin+ delete |
| `workflows/{id}` | Event-driven automation rules (`trigger` + conditions + `actionType`) | Active team read; Manager+ create/update; Admin+ delete |
| `workflow_executions/{id}` | Immutable execution trace (`success` \| `failed` \| `skipped`) | Active team read; Agent+ append-only create |
| `notifications/{id}` | In-app operational & workflow alerts per user | Recipient read/mark-read; Agent+ create |
| `ai_activity_logs/{id}` | Real Gemini/Hindsight operational telemetry (`latencyMs`, `status`, `toolName`) | Active team read; Agent+ append-only create |
| `team_members/{id}` | Support team roster for ticket & inbox assignment | Active team read; Admin+ write |
| `application_settings/{id}` | Global workspace, SLA, theme, & LLM config | Active team read; Admin+ write |
| `audit_logs/{id}` | Immutable security & governance audit trail | Manager+ read; active team append-only create |

## 2. Agent Memory Store (Hindsight + pg0 / pgvector)

- **Engine**: Official Hindsight (`v1.3.2`) running embedded PostgreSQL 18 (`pg0`) with `pgvector` (`pg0://hindsight:hindsight@memorydesk`).
- **Per-Customer Isolation**: Every customer record maps exclusively to `bankId = customer_<customerId>`.
- **Consent & Deletion**:
  - Customers with `memoryConsent: false` bypass `recall` and `retain`.
  - Admins (`super_admin` / `admin`) can permanently erase a customer's Hindsight bank via `DELETE /api/memory/bank/:customerId`.
