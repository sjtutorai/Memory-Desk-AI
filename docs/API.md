# Backend API Reference

All `/api/*` endpoints are served by Express (`server.ts`) on port `3000`. Authenticated endpoints require `Authorization: Bearer <firebase_id_token>`.

## Public Endpoints

### `GET /api/health`
Returns Hindsight server health (`healthy`, `baseUrl`, `mode`, `version`) and configured server-side Gemini LLM availability (`providers.gemini`, `providers.geminiModel`). Exposes zero secrets.

### `POST /api/demo/comparison/reset`
Deletes and recreates the isolated sandbox bank `customer_demo_marcus_live` so the **Without Memory vs. With Hindsight** demonstration can be replayed cleanly. Rate-limited (`25 req/min`).

### `POST /api/demo/comparison/step`
Executes one turn of the comparison demonstration (`Without Memory` vs. `With Hindsight`).

## Authenticated Endpoints (`requireAuth`)

### `GET /api/auth/me`
Returns `{ uid, email, emailVerified, role }` verified server-side.

### `GET /api/integrations/status`
Returns verified runtime integration status for Google Gemini, Hindsight, Firebase/Firestore, and inbox channels (`webChat` Active, `email` / `whatsapp` Not Configured unless credentials exist).

### `GET /api/memory/explore/:customerId`
Inspects a customer's isolated Hindsight bank (`config`, `memories`, `documents`, `mentalModels`).

### `POST /api/conversations/summarize`
Generates a concise troubleshooting summary for a conversation using Gemini (`aiRateLimiter`).

## Operational Endpoints (`requireAuth` + `requireAgentOrAbove` — blocks `viewer`)

### `POST /api/hindsight/bank/ensure`
Provisions an isolated customer bank (`customer_<customerId>`).

### `POST /api/chat/respond`
Runs the full Hindsight + Gemini agent loop: `recall` -> `reflect` -> Gemini reasoning + read-only tool calls (`search_knowledge_base`, `check_customer_tickets`) -> confirmation-gated `proposedActions` -> `retain` -> `ai_activity_logs` telemetry.

### `POST /api/chat/execute-action`
Executes a user-confirmed Gemini proposed action (`create_support_ticket`, `schedule_followup_task`, `update_ticket_status`), logs to `ai_activity_logs`, and evaluates workflows.

### `POST /api/tickets/assist`
Queries `recall`, `reflect`, and published Knowledge Base articles to generate a grounded ticket resolution brief.

### `POST /api/workflows/evaluate`
Evaluates enabled workflow rules matching a trigger (`ticket_created`, `ticket_resolved`, `high_priority_detected`, `repeated_issue_detected`, `ticket_overdue`).

### `POST /api/memory/recall` & `POST /api/memory/retain`
Executes live Hindsight recall/reflect queries or retains manual agent observations into the customer's bank.

### `POST /api/demo/seed-hindsight`
Seeds synthetic customer histories into real Hindsight banks using `retain`.

## Manager & Admin Endpoints

### `POST /api/workflows/scan-overdue` (`requireManagerOrAbove`)
Scans open tickets with expired `dueDate` values and executes matching `ticket_overdue` automation rules.

### `DELETE /api/memory/bank/:customerId` (`requireAdmin`)
Permanently deletes the customer's Hindsight bank via `client.deleteBank(bankId)`.
