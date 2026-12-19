# MemoryDesk AI — System Architecture

## Architectural Overview

MemoryDesk AI enforces a strict **dual-system separation** between operational application state and persistent AI agent memory:

1. **Operational Plane (Firebase Auth + Cloud Firestore)**: Stores user accounts, 5-role RBAC profiles (`super_admin`, `admin`, `support_manager`, `support_agent`, `viewer`), customer CRM profiles & notes, conversation transcripts, 7-state support tickets & comments, follow-up tasks, company knowledge base articles, workflow automation rules & execution logs, notifications, AI activity logs, team rosters, settings, and immutable audit logs.
2. **Agent Memory Plane (Official Hindsight `v1.3.2` + Embedded `pg0`/pgvector)**: Serves as the **sole authoritative agent-memory engine**. Every customer maps 1-to-1 to an isolated Hindsight memory bank (`customer_<customerId>`).

```
+-------------------------------------------------------------------------+
|                        Browser Client (React SPA)                       |
|  Command Center | AI Chat | Inbox | Customers | Tickets | Memory        |
|  Knowledge Base | Workflows | Analytics | AI Monitor | Demo | Settings  |
+------------------------------------+------------------------------------+
                                     |
        +----------------------------+----------------------------+
        | Firebase Auth + Firestore SDK                           | HTTPS /api/* (Bearer ID Token)
        v                                                         v
+-------+-------------------------+              +----------------+-----------------------+
| Cloud Firestore                 |              | Express Backend (server.ts, :3000)     |
| - users, admins, team_members   |              | - Token & 5-Role Verification          |
| - customers, customer_notes     |              | - Prompt Injection & PII Guard         |
| - conversations, messages       |              | - Business Tools & Workflow Engine     |
| - support_tickets, comments     |              | - Rate Limiter & Bank ID Isolation     |
| - knowledge_articles, workflows |              +-------+-----------------------+--------+
| - follow_up_tasks, notifications|                      |                       |
| - ai_activity_logs, audit_logs  |  hindsight-client    |                       | @google/genai / Groq
+---------------------------------+  (retain/recall/     v                       v
                                      reflect) +---------+--------+    +---------+---------+
                                               | Hindsight v1.3.2 |    | Gemini / Groq LLM |
                                               | FastAPI + pg0    |    | Tool Calling &    |
                                               | + pgvector       |    | Reasoning Engine  |
                                               +------------------+    +-------------------+
```

## Request Lifecycle for AI Support Agent (`/api/chat/respond`)

1. **Authenticate & Authorize**: `requireAuth` + `requireAgentOrAbove` verify the Firebase ID token via `firebase-admin` and resolve the caller's role from Firestore (blocking `viewer` and suspended accounts).
2. **Sanitize Untrusted Input**: `sanitizeCustomerMessage` scans for prompt-injection overrides and redacts API keys, Bearer tokens, passwords, and payment card PAN/CVV numbers before LLM or Hindsight execution.
3. **Enforce Bank Scope**: `assertCustomerBankId` derives `customer_<id>`, ensuring strict customer memory isolation.
4. **Hindsight Recall & Reflect**: `client.recall(...)` retrieves `world`, `experience`, and `observation` facts with entity observations; when prior history exists, `client.reflect(...)` synthesizes patterns across sessions.
5. **Gemini Reasoning & Tool Calling**: `server/chatOrchestrator.ts` runs Gemini with read-only tools (`search_knowledge_base`, `check_customer_tickets`) executing immediately and write actions (`create_support_ticket`, `schedule_followup_task`, `update_ticket_status`) returned as confirmation-gated `proposedActions` for `/api/chat/execute-action`.
6. **Hindsight Retain & Activity Logging**: When `memoryConsent === true`, `client.retain(...)` stores the sanitized interaction in Hindsight, and `server/aiLogger.ts` records real latency/status telemetry in `ai_activity_logs`.

## Embedded Hindsight Process Supervision

`server/hindsightManager.ts` manages the official Hindsight API process:
- If `HINDSIGHT_API_URL` is configured, it connects directly to the external Hindsight server.
- Otherwise, it boots `/opt/hindsight-venv/bin/hindsight-api` locally on `127.0.0.1:8888` under an unprivileged Linux user (`hindsight`) with `HINDSIGHT_API_DATABASE_URL=pg0://hindsight:hindsight@memorydesk`.
- On `SIGINT`/`SIGTERM`, `stopHindsightServer()` cleanly stops both the Python API server and `pg0`.
