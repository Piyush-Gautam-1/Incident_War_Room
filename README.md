# Incident War Room

An autonomous SRE Mission Control web app where LangGraph.js AI agents investigate live faults in a demo e-commerce service, retrieve runbooks via MongoDB Atlas Vector Search (RAG), propose a fix from a strict allowlist, pause for human approval, apply the fix, verify recovery, and write a postmortem.

---

## Architecture

```text
+-----------------------+       HTTP / Admin API       +-----------------------------+
|   Demo Shop Service   | <--------------------------> |     War Room API            |
|  (Express + TS :4001) |                              |  (Express + Socket.IO :4002)|
|  - products, cart     |                              |  - LangGraph.js StateGraph  |
|  - checkout, payments |                              |  - MongoDBSaver checkpointer|
|  - 30-fault injector  |                              |  - Atlas Vector Search RAG  |
|  - traffic simulator  |                              |  - Allowlist + Log Sanitizer|
+-----------+-----------+                              +--------------+--------------+
            |                                                         |
            | telemetry_logs & telemetry_metrics                      | checkpoints, rag_documents,
            v                                                         | incidents, eval_runs
+---------------------------------------------------------------------+--------------+
|                                  MongoDB Atlas                                     |
+------------------------------------------------------------------------------------+
                                                                      ^
                                                                      | Socket.IO + REST
+------------------------------------------------------------------------------------+
|               War Room UI (React + Vite + Tailwind + React Flow + Recharts)        |
+------------------------------------------------------------------------------------+
```

---

## Quickstart

### 1. Configure `.env`
Copy `.env.example` to `.env` in the project root and set:
- `MONGODB_URI` — MongoDB Atlas connection string
- `GEMINI_API_KEY` — Google Gemini API key
- `GEMINI_MODEL=gemini-3.5-flash-lite`
- `GEMINI_EMBEDDING_MODEL=gemini-embedding-001`

### 2. Install & Build
```bash
npm install
npm run build
```

### 3. Create the Atlas Vector Search Index
In MongoDB Atlas -> **Atlas Search** -> **Create Search Index (JSON Editor)** on collection `rag_documents`, index name `vector_index`:
```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 3072,
      "similarity": "cosine"
    }
  ]
}
```
*(If `vector_index` is not yet created, `vectorSearch.ts` automatically falls back to in-process cosine similarity.)*

### 4. Seed Runbooks into MongoDB
```bash
npm run seed:rag
```

### 5. Run All 3 Services (3 terminals)
```bash
npm run dev:shop   # http://localhost:4001
npm run dev:api    # http://localhost:4002
npm run dev:ui     # http://localhost:5173
```
Open `http://localhost:5173` and click **Break Something**!

### 6. Run the 30-Fault Evaluation Benchmark
```bash
npm run eval
# Or test a smaller subset:
npm run eval -- --limit=5
```
Results are saved to MongoDB `eval_runs` and rendered on the **Eval Dashboard** tab.

---

## Interview Defense Guide (Simple Code Walkthrough)

### 1. Demo Shop & 30 Reproducible Faults (`apps/shop`)
- **How faults work**: `runtimeState.ts` holds live runtime flags/configs (tax rate, gateway URL, DB timeout, feature flags, memory leak buffers, connection pool limits, circuit breakers, validation limits). Each fault in `faults/catalog.ts` mutates `runtimeState` or drops a real MongoDB index (`db.collection(...).dropIndex(...)`), and has a deterministic `reset()`.
- **Telemetry**: Every request is timed by `trackRoute` in `shopRoutes.ts`, written as a structured log to `telemetry_logs`, and aggregated into 15-second rolling snapshots (`errorRate`, `p95LatencyMs`, `memoryRssMb`, `dbQueryAvgMs`) in `telemetry_metrics`.

### 2. LangGraph Multi-Agent Workflow (`apps/war-room-api/src/agents/`)
- **StateGraph + MongoDBSaver**: `graph.ts` wires 9 nodes:
  `triage -> log_investigator -> metrics_investigator -> runbook_retriever -> root_cause_judge -> fix_proposer -> human_approval -> executor -> verifier`.
- **Conditional Loop-back**: If `root_cause_judge` returns `confidence < 0.72` on the first pass, `routeAfterJudge` loops back to `log_investigator` to inspect a wider 40-log window.
- **Human-in-the-Loop (`interrupt`)**: `humanApprovalNode` calls LangGraph's `interrupt(...)`. `MongoDBSaver` persists the entire graph state to MongoDB so the API can pause indefinitely and resume later via `new Command({ resume: 'approved' | 'rejected' })`.

### 3. Safety & Prompt-Injection Defense (`apps/war-room-api/src/safety/`)
- **Untrusted Log Sanitization (`logSanitizer.ts`)**: Logs are treated as untrusted external data. Prompt-injection phrases (e.g., `ignore previous instructions`, `system:`, `<|im_start|>`) are redacted, angle brackets are escaped, and logs are wrapped in `<untrusted_telemetry_logs>` delimiters.
- **Fixed Allowlist (`packages/shared/src/index.ts` & `allowlist.ts`)**: `AllowlistActionSchema` is a strict Zod discriminated union of 10 safe remediation actions. Both `fix_proposer` and `executor` (plus the shop's `/admin/remediate` endpoint) validate against this schema—arbitrary shell commands or unlisted actions are rejected with `400`.

### 4. RAG Over Symptom-Only Runbooks (`apps/war-room-api/src/rag/`)
- `data/runbooks/` contains 10 symptom-only runbooks and a past incident report—none of them mention internal `faultId`s.
- `seedRunbooks.ts` embeds them using Gemini (`3072`-dim) into `rag_documents`. `vectorSearch.ts` queries MongoDB Atlas `$vectorSearch` and returns cited sources to `root_cause_judge` and `fix_proposer`.

### 5. Rate-Limit Resilience (`apps/war-room-api/src/llm/geminiClient.ts`)
- Free-tier Gemini API calls are serialized through a promise queue with `LLM_MIN_DELAY_MS` spacing and exponential backoff + jitter on `429`/`503` errors, while recording real token counts and estimated USD cost.
