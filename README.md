# MemoryDesk AI

**Your AI Support Agent That Never Forgets.**

MemoryDesk AI is a full-stack enterprise AI customer-support and business-memory platform powered by **Google Gemini** (`@google/genai`), the official **[Hindsight](https://github.com/hindsightai/hindsight)** persistent agent-memory engine (`v1.3.2`), **Firebase Authentication**, and **Cloud Firestore**.

## Architecture & Modules (12 Enterprise Modules)

1. **Command Center (`/dashboard`)**: Operational overview with date range filters, live vs. synthetic counts, average resolution time, collected CSAT feedback, team workload, AI & Hindsight activity summary, and upcoming follow-up tasks.
2. **AI Support Agent (`/chat`)**: Live conversational support powered by Gemini (`@google/genai` Interactions API + function calling) grounded in Hindsight `recall`/`reflect` and company Knowledge Base citations, with interactive **Confirm & Execute** cards for ticket/follow-up tools and conversation summarization.
3. **Unified Inbox (`/inbox`)**: Multi-channel conversation queue (`Web Chat`, `Email`, `Phone`, `API`) with honest channel connection status, agent assignment, AI summary, human replies, and Hindsight-assisted AI drafts.
4. **Customer Management (`/customers`, `/customers/:id`)**: Full CRM directory, customer status (`active`, `at_risk`, `inactive`), customer notes, follow-up reminders, unified chronological timeline, and isolated Hindsight bank preview.
5. **Support Tickets (`/tickets`, `/tickets/:id`)**: Complete 7-status lifecycle (`New`, `Open`, `In Progress`, `Waiting for Customer`, `Escalated`, `Resolved`, `Closed`), due dates, public/internal comments, linked KB articles, Hindsight + KB Assist, and CSAT collection.
6. **Hindsight Memory Explorer (`/memory`)**: Dedicated memory inspector (`memories`, `documents`, `mentalModels`, `Activity Timeline`), type filters (`world`, `experience`, `observation`, `preference`), live Recall/Reflect queries, manual Retain, and Admin-only bank deletion.
7. **Workflow Automation (`/workflows`)**: Event-driven automation rules (`ticket_created`, `ticket_resolved`, `high_priority_detected`, `repeated_issue_detected`, `ticket_overdue`), overdue SLA scanner, and execution history logs.
8. **Company Knowledge Base (`/knowledge`)**: Support runbooks and troubleshooting articles searchable by Gemini's `search_knowledge_base` tool and Ticket Assist, with Manager publish/edit workflows.
9. **Operational & Memory Analytics (`/analytics`)**: Real average resolution time, real CSAT metrics, follow-up completion rate, repeated-issue customer detection, channel breakdown, and CSV/JSON export.
10. **AI Activity Monitor (`/ai-monitor`)**: Operational log of Gemini chat turns, Gemini tool calls, Hindsight retain/recall/reflect calls, summaries, and workflow AI executions.
11. **Without Memory vs. With Hindsight Proof (`/demo`, `/demo-live`)**: Repeatable 5-step side-by-side comparison proving stateless vs. persistent Hindsight continuity.
12. **Team, RBAC & Settings (`/settings`)**: 5-role RBAC matrix (`super_admin`, `admin`, `support_manager`, `support_agent`, `viewer`), user account role management, integration connectivity status, Light/Dark theme persistence, SLA configuration, and audit trail.

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4 (Light & Dark themes), Lucide Icons, Vite 8
- **Backend**: Express + Node.js (`tsx server.ts`), `@google/genai` (Interactions API via `GEMINI_API_KEY`, configurable via `GEMINI_MODEL`)
- **Agent Memory**: Official Hindsight (`hindsight-api-slim[embedded-db]` `1.3.2` + `@vectorize-io/hindsight-client`) backed by embedded `pg0` PostgreSQL + `pgvector` (or external `HINDSIGHT_API_URL`)
- **Operational Database & Auth**: Firebase Authentication & Cloud Firestore

## Quick Start

1. **Install Node dependencies**:
   ```bash
   npm install
   ```
2. **Provision Python Hindsight API (if running embedded locally)**:
   ```bash
   uv venv /opt/hindsight-venv --python 3.11
   uv pip install --python /opt/hindsight-venv/bin/python "hindsight-api-slim[embedded-db]==1.3.2"
   ```
   *(Or point `HINDSIGHT_API_URL` and optional `HINDSIGHT_API_KEY` to an external Hindsight deployment.)*
3. **Configure environment variables** (see `.env.example`):
   - `GEMINI_API_KEY` (required for Gemini reasoning & Hindsight extraction/embeddings)
   - `GEMINI_MODEL` (optional, defaults to `gemini-3.5-flash-lite`)
   - `HINDSIGHT_API_URL` (optional; defaults to local embedded `http://127.0.0.1:8888`)
4. **Start the server**:
   ```bash
   npm run dev
   ```
5. **Open**: `http://localhost:3000` (standalone comparison sandbox at `http://localhost:3000/demo-live`).

## Verification

- **Unit tests**: `npx tsx --test src/utils/*.test.ts server/security.test.ts`
- **Live Hindsight integration test**: `npx tsx --test server/hindsight.integration.test.ts`
- **Firestore rules & TypeScript checks**: `npx eslint firestore.rules && npm run lint && npm run build`

## Documentation Index

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- [`docs/DATABASE.md`](docs/DATABASE.md)
- [`docs/API.md`](docs/API.md)
- [`docs/HINDSIGHT_INTEGRATION.md`](docs/HINDSIGHT_INTEGRATION.md)
- [`docs/TESTING_AND_DEMO.md`](docs/TESTING_AND_DEMO.md)
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
