# Official Hindsight Integration Guide

MemoryDesk AI integrates directly with the official [Hindsight](https://github.com/hindsightai/hindsight) repository (`v1.3.2`) via `@vectorize-io/hindsight-client` and `hindsight-api-slim[embedded-db]`.

## Official Interfaces Used

All calls live in `/server/hindsightService.ts` and `/server/hindsightManager.ts`:

| Operation | SDK Method | Purpose in MemoryDesk AI |
|---|---|---|
| Bank Creation | `client.createBank(bankId, options)` | Configures per-customer `reflectMission`, `retainMission`, graph/temporal/text retrieval, and observations |
| Retain | `client.retain(bankId, content, options)` | Stores sanitized customer/agent interactions with `documentId`, `context`, `timestamp`, and `customer:<id>` tags |
| Recall | `client.recall(bankId, query, options)` | Hybrid semantic + BM25 + graph + temporal search across `world`, `experience`, and `observation` memories |
| Reflect | `client.reflect(bankId, query, options)` | Agentic synthesis over recalled evidence to summarize prior troubleshooting attempts and patterns |
| Inspect | `client.getBankConfig(bankId)`, `listMemories()`, `listDocuments()`, `listMentalModels()` | Powers the Memory Explorer UI (`/memory`) and Customer Profile memory drawer |
| Delete | `client.deleteBank(bankId)` | Supports repeatable demo resets and Admin privacy/GDPR erasure |

## Key Engineering Findings from `v1.3.2`

1. **Use `getBankConfig()` instead of `getBankProfile()`**: In Hindsight `v1.3.2`, `getBankProfile` returns HTTP `410 Gone` as a deprecated endpoint. MemoryDesk AI uses `client.getBankConfig(bankId)`.
2. **Embedded `pg0` Non-Root Constraint & Credentials**: PostgreSQL's `initdb` refuses to execute as `root`. When running embedded `pg0` inside Linux containers, `server/hindsightManager.ts` executes `hindsight-api` under a dedicated unprivileged `hindsight` user with explicit credentials `pg0://hindsight:hindsight@memorydesk?data_dir=/var/lib/hindsight/pg0`.
3. **LLM Quota Isolation**: Hindsight runs fact extraction, consolidation, and agentic reflection concurrently. Configuring `HINDSIGHT_API_LLM_MODEL=gemini-3.5-flash-lite` with tuned concurrency (`HINDSIGHT_API_LLM_MAX_CONCURRENT=2`) prevents rate-limit collisions with the primary support chat model (`gemini-4-hydrogen`).
4. **Prompt-Injection Defense**: Customer text is untrusted input. `server/security.ts` neutralizes instruction-override phrases and redacts credential patterns before retaining to Hindsight.
