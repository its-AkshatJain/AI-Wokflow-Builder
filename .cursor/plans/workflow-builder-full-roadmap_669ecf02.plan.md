---
name: workflow-builder-full-roadmap
overview: Define the target architecture, folder structure, and phased implementation roadmap to satisfy REQUIREMENTS.md end-to-end (config-driven nodes, type-safe graph, Trigger.dev execution + realtime, Postgres/Prisma persistence, Clerk auth, tRPC+OpenAPI public API, Transloadit media, Upstash rate limits, and comprehensive tests).
todos:
  - id: stack-wiring
    content: Add missing required stack scaffolding (Prisma+DB URL, Clerk+orgs, tRPC+TanStack Query, Trigger.dev, Upstash, test tooling, shadcn/ui basics).
    status: pending
  - id: config-driven-nodes
    content: Define NodeConfig schema + registry that generates Zod schemas, ports, UI layout (basic/advanced), and typed handle resolution.
    status: pending
  - id: graph-model-validation
    content: Introduce domain WorkflowGraph model; implement type-safe edge validation + cycle detection + required-input validation using registry metadata.
    status: pending
  - id: db-persistence-autosave
    content: Design Prisma models (workspaces/workflows/versions/runs/nodeRuns/providerAttempts/artifacts/credits ledger) and implement debounced auto-save + versioned export/import.
    status: pending
  - id: trigger-execution-stub
    content: Implement Trigger.dev orchestrator + node-task template with provider fallback and durable persistence, using stub providers for the first vertical slice.
    status: pending
  - id: realtime-history-ui
    content: Implement realtime run UI (Trigger.dev Realtime) + right-side history panel with per-node details and media previews/downloads.
    status: pending
  - id: credits-system
    content: Implement credit estimation, insufficiency blocking, actual settlement, and immutable ledger entries shown in history.
    status: pending
  - id: real-providers-10-nodes
    content: Implement real provider adapters and all 10 node configs (including constraints + advanced inputs) and internal FFmpeg utility nodes with Transloadit-backed artifacts.
    status: pending
  - id: public-api-openapi
    content: Expose required REST endpoints via trpc-to-openapi with API-key auth + Upstash rate limiting; generate OpenAPI and Mintlify docs.
    status: pending
  - id: tests-ci
    content: Add unit/integration/e2e tests for graph, registry, autosave/import/export, execution modes, history, and credits; wire into CI.
    status: pending
isProject: false
---

# Workflow Builder Architecture + Implementation Roadmap

## What you already have (good starting point)

- **React Flow builder shell**: canvas, sidebar palette, node components at [`src/app/workflow/_components/WorkflowCanvas.tsx`](d:/Project/Workflow/src/app/workflow/_components/WorkflowCanvas.tsx) and [`src/app/workflow/_components/Sidebar.tsx`](d:/Project/Workflow/src/app/workflow/_components/Sidebar.tsx).
- **Local editor state + undo/redo + import/export (local only)**: [`src/stores/workflow-store.ts`](d:/Project/Workflow/src/stores/workflow-store.ts).
- **Cycle detection + basic typed-edge validation**: [`src/workflows/graph.ts`](d:/Project/Workflow/src/workflows/graph.ts).
- **A starter “node registry” idea (Zod + ports)**: [`src/workflows/nodeRegistry.ts`](d:/Project/Workflow/src/workflows/nodeRegistry.ts) (not yet wired into the UI).
- **Transloadit signing endpoint + upload usage in Image node**: [`src/app/api/transloadit/assembly/route.ts`](d:/Project/Workflow/src/app/api/transloadit/assembly/route.ts) and [`src/app/workflow/_nodes/ImageNode.tsx`](d:/Project/Workflow/src/app/workflow/_nodes/ImageNode.tsx).

Key mismatch to fix early: **the UI currently uses hardcoded node types (`text`/`image`/`llm`) and manual node UIs**, while requirements demand a **config-driven node system** where UI + connectors + schemas + execution are generated from a single definition.

## Target architecture (modules + responsibilities)

### 1) Domain model (single source of truth)

Create a workflow “domain model” that is **not coupled** to React Flow’s internal `Node`/`Edge` types.

- **Editor graph model** (what you store in DB/export/import):
  - `WorkflowGraph`: nodes + edges + viewport + schemaVersion
  - `WorkflowNode`: `{ id, type, position, inputs, ui }`
  - `WorkflowEdge`: `{ id, sourceNodeId, sourcePortKey, targetNodeId, targetInputKey }`

Why: it makes persistence/versioning/migrations stable, and React Flow becomes a rendering layer.

### 2) Config-driven Node System (the non-negotiable core)

Each of the **exact 10 node types** gets **one config file** that defines:

- Metadata: id/name/description/category/icon/version
- Inputs: for each input key
  - `type` (text/image/video/audio/number/boolean/json)
  - `required`
  - UI control metadata (label, placeholder, min/max, options)
  - `isAdvanced` (for collapsible advanced section)
  - provider limits validation rules (file formats, ranges, durations)
- Outputs: typed output ports
- Providers: ordered list + retry/timeout (even if only 1 provider implemented)
- Credits:
  - `estimate(inputs)`
  - `calculate(inputs, providerResult)`

From this definition you generate:

- **React node UI** (controls + handle list, with Advanced section)
- **Zod input/output schemas**
- **Graph typing** (port compatibility)
- **Trigger.dev task wrapper**
- **Credit estimation + settlement**

### 3) Execution (Trigger.dev only)

- **Orchestrator task**: loads a `WorkflowVersion`, validates DAG, schedules nodes respecting dependencies, executes parallel branches, persists status/outputs.
- **Node task per node type**: validates input via Zod, executes provider fallback chain, uses webhook-driven waits when needed, validates output via Zod.
- **Realtime**: UI subscribes to Trigger.dev Realtime for live updates (no polling). DB remains the durable source of truth.

### 4) Persistence + API

- **Prisma/Postgres**: workflows, immutable versions, runs, node runs, provider attempts, artifacts, credits ledger.
- **tRPC**: internal app API (Clerk auth + workspace scoping).
- **trpc-to-openapi**: expose selected REST endpoints required in `REQUIREMENTS.md`.
- **Upstash Redis**: rate limits for public API + sensitive actions.

## Proposed folder structure (fits Next.js App Router)

Keep `src/app/` for routes and UI, but introduce stable domain folders:

- [`src/workflows/`](d:/Project/Workflow/src/workflows/)
  - `types/` (domain graph types, port types)
  - `graph/` (cycle detection, validation, topo sort, scheduling helpers)
  - `serialize/` (export/import schema versions + migrations)
  - `nodes/` (10 node config files; the single source of truth)
  - `registry/` (build registry from configs; infer types from Zod)
- `src/server/`
  - `db.ts` (Prisma client)
  - `auth/` (Clerk helpers, workspace resolution)
  - `trpc/` (context + routers)
  - `rateLimit/` (Upstash integration)
- `src/ui/`
  - `workflow/` (generic `ConfigDrivenNode`, input controls, handle rendering, edge styling)
  - `history/` (run history panel UI)
- `src/app/(app)/`
  - `workflows/` (list, create/delete)
  - `workflows/[workflowId]/builder/` (React Flow editor)
  - `workflows/[workflowId]/runs/[runId]/` (live run + history)
- `trigger/`
  - `orchestrateWorkflow.ts`
  - `nodes/` (10 Trigger tasks)
  - `providers/` (fal/openrouter/internal-ffmpeg adapters)
  - `shared/` (fallback runner, typed errors, artifact helpers)
- `prisma/`
  - `schema.prisma` (models + enums + indexes)

This structure keeps **UI**, **domain**, **server**, and **Trigger runtime** cleanly separated.

## Data flow (high-level)

```mermaid
flowchart TD
  userUI[UserUI] --> trpc[TRPC_API]
  trpc --> db[(Postgres)]
  trpc --> triggerStart[Trigger_StartRun]

  triggerStart --> orchestrator[Trigger_Orchestrator]
  orchestrator --> nodeTask[Trigger_NodeTask]
  nodeTask --> provider[ProviderAdapter]
  provider --> waitToken[Wait_ForToken]
  waitToken --> nodeTask

  orchestrator --> db
  orchestrator --> realtime[Trigger_Realtime]
  realtime --> userUI
```

## Phased implementation roadmap (ordered to minimize rewrites)

### Phase 0 — Baseline project wiring (required stack)

- Add dependencies and scaffolding for:
  - Prisma migrations + DB url
  - Clerk auth + orgs
  - tRPC + TanStack Query
  - Trigger.dev SDK + local dev
  - Upstash rate limiting
  - Vitest/RTL/MSW + Playwright
  - shadcn/ui components (only what’s needed)

Deliverable: app boots with auth + DB connectivity + typed API skeleton.

### Phase 1 — Domain model + node config system (critical path)

- Define `PortType` to cover required types (text/image/video/audio/number/boolean/json/meta).
- Define `NodeConfig` schema and author the first config-driven node (a “Text Input” style node).
- Build `registry` that auto-discovers configs and produces:
  - Zod schemas
  - port metadata
  - UI layout (basic + Advanced section)

Deliverable: builder renders nodes via a **single generic node component** driven by config, replacing the hardcoded node UIs over time.

### Phase 2 — Graph validation + type-safe edges (from registry)

- Replace handle-id “type encoding” with registry-driven resolution:
  - handle ids map to **input keys/output keys**
  - types come from config
- Enforce:
  - output → input direction
  - exact type match
  - cycle prevention
  - required-input completeness checks (connected or literal)

Deliverable: “connector–setting parity” becomes automatic and enforced by config.

### Phase 3 — Persistence: workflows, versions, auto-save, export/import

- Prisma models:
  - Workspace (personal+org), Workflow, WorkflowVersion
  - WorkflowRun, NodeRun, ProviderAttempt
  - Artifact (media urls), CreditAccount, CreditLedger
- Implement debounced auto-save:
  - editor state → domain graph → `saveVersion` (or `saveDraft`)
- Implement export/import with Zod validation + schemaVersion + migration pipeline.

Deliverable: home page lists workflows; builder loads/saves to DB; export/import works and is validated.

### Phase 4 — Trigger.dev execution engine (stub providers first)

- Implement orchestrator:
  - load workflow version
  - topo schedule with parallel fan-out
  - `triggerAndWait` / batch equivalent for ready nodes
  - persist NodeRun state transitions
  - emit realtime events
- Implement the node-task template:
  - validate input (Zod)
  - execute provider fallback chain interface
  - validate output (Zod)
  - record ProviderAttempt rows

Deliverable: “Run workflow” works end-to-end using stubbed providers (fast feedback on architecture).

### Phase 5 — Realtime UI + execution history panel

- Subscribe to Trigger.dev realtime for live run updates.
- Update canvas node states (idle/running/completed/failed/skipped).
- Build right-side history panel reading from DB:
  - runs list
  - per-node details (inputs/outputs/provider attempts/duration/cost)
  - inline media previews + downloads

Deliverable: realtime + durable history matches the requirement shape.

### Phase 6 — Credits system (estimate + settle)

- Implement:
  - pre-run cost estimate (sum of per-node estimates for nodes to be executed)
  - block execution if insufficient credits
  - post-run settlement to ledger using actuals
  - show per-node cost in history

Deliverable: auditable credits with immutable ledger.

### Phase 7 — Replace stubs with the required real providers + internal FFmpeg nodes

- Implement provider adapters:
  - fal (Seedream/Seedance/Sync/Kling/ElevenLabs)
  - OpenRouter (text + multimodal)
  - internal FFmpeg utilities (plus artifact upload via Transloadit/CDN)
- Implement all **exact 10 node configs** with correct inputs (including advanced inputs) and constraints.

Deliverable: all required nodes exist, share the same architecture, and are easy to extend.

### Phase 8 — Public REST API + OpenAPI + Mintlify

- Expose required endpoints via trpc-to-openapi:
  - `/v1/workflows`
  - `/v1/workflows/{id}`
  - `/v1/workflows/{id}/execute`
  - `/v1/workflows/{id}/execute-selected`
  - `/v1/executions/{id}`
  - `/v1/credits`
- Add API key auth + Upstash rate limiting.
- Generate OpenAPI + host Mintlify docs.

Deliverable: external API users can execute and monitor workflows.

### Phase 9 — Testing + CI quality bar

- Unit: graph validation, registry/schema generation, migrations, credit calculations.
- Integration: tRPC routers, import/export, Transloadit signing.
- E2E: builder interactions (drag/connect), auto-save, export/import, run modes.

Deliverable: confidence + prevents regressions.

## First “vertical slice” definition (based on your choice)

We’ll implement a full path where a user can:

- create a workflow
- add 2–3 config-driven nodes
- connect them with typed ports
- save to DB automatically
- run the workflow via Trigger.dev
- see realtime status updates
- open history panel with per-node inputs/outputs

Providers are stubbed in this slice to validate the architecture; then we swap in real provider adapters node-by-node.

## Migration plan from current code

- Keep your existing editor UI, but progressively replace:
  - hardcoded node components in [`src/app/workflow/_nodes/`](d:/Project/Workflow/src/app/workflow/_nodes/) with a single config-driven node renderer
  - edge validation in [`src/workflows/graph.ts`](d:/Project/Workflow/src/workflows/graph.ts) to use registry-resolved port types rather than handle-id encoding
  - local-only store persistence with DB-backed workflow/version model

This avoids throwing away your current progress while aligning with the non-negotiables.