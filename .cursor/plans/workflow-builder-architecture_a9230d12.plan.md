---
name: workflow-builder-architecture
overview: Design a scalable, durable architecture for a production-grade AI workflow builder using Next.js (App Router), Prisma/Postgres, tRPC, React Flow, Clerk, Trigger.dev (webhook-based waits), and real-time progress + execution history.
todos:
  - id: db-model
    content: Add Prisma/Postgres schema for workspaces, workflows, versions, runs, node runs, provider attempts, artifacts; include indexes and enums.
    status: pending
  - id: node-registry
    content: Implement Zod-first node registry + typed port metadata + export/import Zod schemas with versioning and migrations.
    status: pending
  - id: trigger-runtime
    content: Implement Trigger.dev orchestrator + node task template with waitpoint-token webhooks and provider fallback, persisting NodeRun/ProviderAttempt.
    status: pending
  - id: realtime-ui
    content: Build React Flow builder (Zustand) + run screens that use Trigger.dev Realtime subscriptions and show per-node progress and history.
    status: pending
  - id: api-and-guardrails
    content: Add tRPC routers with Clerk auth + workspace scoping + Upstash rate limiting; add tests (Vitest/MSW/Playwright) for core flows.
    status: pending
isProject: false
---

## Goals & non-negotiables

- **Visual builder**: React Flow canvas with drag/drop nodes, typed ports, edge validation.
- **Durable execution**: everything runs on Trigger.dev; long jobs pause via webhook callbacks (no polling).
- **Node as black box**: each node is an isolated Trigger.dev task with strict Zod input/output contracts.
- **Provider fallback**: per-node provider chain with per-provider retry + timeouts; record which provider succeeded.
- **History**: Postgres/Prisma persistence of workflows, versions, runs, per-node attempts, artifacts.
- **Real-time progress**: UI updates live (Trigger.dev Realtime), while DB remains source of truth for history.

## Recommended repo layout (inside existing `my-app/`)

- **Trigger.dev tasks**: add a root-level `my-app/trigger/` folder (matches Trigger.dev docs patterns).
- **App/server code**: keep `my-app/src/` for Next.js + API + UI.
- **Shared workflow types**: `my-app/src/workflows/` (schemas, registry, graph utils).

Suggested folders

- [`my-app/trigger/`](my-app/trigger/)
  - `orchestrateWorkflow.ts` (orchestrator task)
  - `nodes/<nodeType>.ts` (10 node tasks)
  - `providers/<provider>.ts` (fal/replicate/wavespeed adapters)
- [`my-app/src/workflows/`](my-app/src/workflows/)
  - `registry.ts` (node registry, types inferred from Zod)
  - `graph.ts` (DAG validation, topological sort, scheduling)
  - `serialize.ts` (import/export JSON schema + versioning)
- [`my-app/src/server/`](my-app/src/server/)
  - `db.ts` (Prisma client)
  - `trpc/` (router + context)
  - `auth/` (Clerk helpers, workspace resolution)
- [`my-app/src/app/`](my-app/src/app/)
  - `(app)/workflows/[workflowId]/builder` (React Flow)
  - `(app)/runs/[runId]` (live run + history)

## Domain model (Prisma/Postgres)

Design for **personal + org workspaces** (you selected both).

Core entities

- **Workspace**: `type = PERSONAL | ORG`, `externalId` (Clerk userId or orgId), `name`.
- **WorkspaceMember**: `workspaceId`, `userId`, `role`.
- **Workflow**: belongs to workspace; mutable metadata (name, description, tags).
- **WorkflowVersion**: immutable snapshot of graph JSON; `versionNumber`, `createdBy`.
- **WorkflowRun**: belongs to workflowVersion; status, started/finished; stores orchestrator Trigger run id + token.
- **NodeRun**: per node execution within a WorkflowRun; status; input/output JSON; error.
- **ProviderAttempt**: per provider try within a NodeRun; provider, attemptNo, timing, error.
- **Artifact**: references Transloadit output (and/or provider media URLs), normalized for reuse.

Why this scales

- Immutable versions make executions reproducible.
- Node-level rows enable fast queries for “per-node details” and partial failures.
- ProviderAttempt captures fallback chain outcomes for cost/debug.

## Node registry + contracts (Zod-first, type-safe)

Create a `NodeDefinition` abstraction that is the **single source of truth** for:

- **inputSchema** (Zod)
- **outputSchema** (Zod)
- **UI metadata** (label, icon, default config, port definitions)
- **runtime config schema** (node config: providers[], timeout, retryPerProvider, etc.)

Pattern

- `registry.ts` exports `NODE_TYPES` and `getNodeDefinition(type)`.
- Each Trigger task for a node imports only its own definition and enforces:
  - parse input via `inputSchema.parse(payload)`
  - parse provider response via `outputSchema.parse(result)`

This allows adding node types without touching orchestrator logic.

## Provider fallback chain (per node)

Define a provider adapter interface, e.g.

- `submitJob(input, {webhookUrl, timeout}) => {providerJobId, ...}`
- `normalizeOutput(rawWebhookPayload) => Output`

Execution algorithm inside the node task

- For provider in `providers[]`:
  - try submit
  - wait for completion using Trigger.dev waitpoint tokens (webhook callback)
    - per Trigger.dev docs: `wait.createToken({ timeout })` then `wait.forToken(token).unwrap()`
  - validate output with Zod
  - record ProviderAttempt as success and return
  - on failure: record ProviderAttempt error and continue to next provider
- If all fail: throw a structured error (includes provider attempt summaries).

Notes from Trigger.dev

- `wait.forToken()` pauses runs until HTTP callback arrives, saving compute costs.
- For child orchestration, use `childTask.triggerAndWait()` / `batchTriggerAndWait()` (avoid `Promise.all()` per docs).

## Workflow execution (Trigger.dev orchestrator)

Orchestrator task responsibilities

- Load `WorkflowVersion.graphJson` from DB.
- Validate DAG (no cycles, required inputs satisfied).
- Schedule nodes respecting dependencies:
  - start with topological ordering.
  - allow **parallel fan-out** when multiple nodes become ready (bounded concurrency).
  - use `batchTriggerAndWait()` for ready sets; use `queue.concurrencyLimit` + `concurrencyKey = workspaceId` to prevent noisy-neighbor.
- Persist results:
  - create/update `NodeRun` rows as nodes start/finish.
  - store output references (media artifacts) instead of huge blobs when needed.

Structured progress reporting

- Orchestrator writes **run metadata updates** and/or emits **Realtime Streams** (Trigger.dev) with events like `{nodeId,status,provider}`.

Mermaid (high-level runtime)

```mermaid
flowchart TD
  clientUI-->trpcStartRun
  trpcStartRun-->triggerOrchestrator
  triggerOrchestrator-->orchestratorRun
  orchestratorRun-->childNodeTask
  childNodeTask-->createWaitToken
  createWaitToken-->providerSubmit
  providerSubmit-->waitForToken
  waitForToken-->validateOutput
  validateOutput-->orchestratorRun
  orchestratorRun-->dbPersist
  orchestratorRun-->realtimeUpdates
  realtimeUpdates-->clientUI
```

## Real-time UX without polling

Use Trigger.dev Realtime for “live run” screens:

- When backend triggers orchestrator via `tasks.trigger()`, the returned handle includes `publicAccessToken` scoped to that run (docs: Realtime auth auto-generated tokens).
- UI subscribes to orchestrator run via `@trigger.dev/react-hooks` (`useRealtimeRun`) and renders:
  - overall status
  - per-node progress derived from metadata/streams
- DB remains the durable store for history; UI can refetch via tRPC for “deep details” (outputs, artifacts, provider attempts) once nodes finish.

## API surface (tRPC + TanStack Query)

Routers (scoped by workspace)

- **workflows**
  - `createWorkflow`, `updateWorkflowMeta`, `saveVersion`, `getWorkflow`, `listWorkflows`
  - `exportWorkflowJson`, `importWorkflowJson`
- **runs**
  - `startRun(workflowVersionId, initialInputs)` → triggers Trigger.dev and returns `{workflowRunId, triggerRunId, publicAccessToken}`
  - `getRun(runId)` (includes NodeRuns + ProviderAttempts)
  - `listRuns(workflowId)`
  - `cancelRun(runId)` (calls Trigger.dev runs.cancel + marks DB)
- **uploads**
  - Transloadit assembly creation + artifact registration

Rate limiting

- Use Upstash Redis keyed by `{workspaceId}:{userId}:{procedure}` for startRun/import/export.

## Canvas/builder architecture (React Flow + Zustand)

State split (for performance)

- **Zustand** for local editor state: nodes/edges selection, viewport, unsaved changes.
- Persisted graph is a normalized JSON model (not React Flow internal state).

Validation strategy

- On every connect:
  - ensure edge direction valid (output → input)
  - ensure type compatibility (using registry port type info)
  - prevent cycles
- On save:
  - full graph validation (DAG + required inputs), returning actionable errors.

## Import/export JSON (versioned)

- Define `WorkflowExportV1` Zod schema.
- Include:
  - workflow metadata
  - nodes (id, type, position, config)
  - edges
  - optional UI hints
- Support upgrades with a `migrateExport(json)` pipeline so future versions remain compatible.

## Reliability & failure handling

- Node task errors are typed:
  - `InputValidationError`
  - `ProviderTimeoutError`
  - `ProviderRejectedError`
  - `OutputValidationError`
  - `AllProvidersFailedError`
- Persist failure info at the smallest useful granularity:
  - ProviderAttempt error + timing
  - NodeRun error summary
  - WorkflowRun status (FAILED / PARTIAL / CANCELLED)
- Allow rerun strategies:
  - rerun whole WorkflowVersion
  - rerun from failed node (future enhancement; schema supports it via dependency graph + stored outputs)

## Scaling to 100 node types / 1000 concurrent executions

- **Node registry** keeps orchestrator stable while node types grow.
- **Concurrency controls**
  - Trigger.dev `queue` + `concurrencyKey` per workspace
  - optional per-node-type queue limits (expensive nodes)
- **DB indexing**
  - indexes on `(workspaceId, createdAt)`, `(workflowId, createdAt)`, `(workflowRunId, nodeId)`
- **Payload discipline**
  - store large media as artifacts (Transloadit/provider URLs)
  - pass only references through task payloads (Trigger.dev has payload size limits; large outputs may become presigned URLs automatically)

## Testing strategy

- **Vitest**: graph validator (cycles, typing), import/export migrations, provider fallback logic.
- **MSW**: mock provider APIs + webhook payloads for node tasks.
- **Playwright**: canvas interactions (drag/drop/connect), save/export/import, run + live progress screen.

## Docs / OpenAPI

- Use `trpc-to-openapi` to expose selected public endpoints (e.g., export/import, run status).
- Mintlify for API docs + architecture notes.

## What we’ll do first (minimal vertical slice)

- Implement DB schema + workflow CRUD + versioning.
- Implement registry + 1 “stub” node task pattern (still enforced by Zod).
- Implement orchestrator + run persistence.
- Implement live run UI using Trigger.dev Realtime + DB-backed details.
- Then replicate the node task pattern across your fixed set of 10 nodes.

## Notes on your current repo state

- `my-app/` is currently a bare Next.js app (only `next/react/tailwind/typescript` in [`my-app/package.json`](my-app/package.json)), so we’ll be adding Prisma/tRPC/Clerk/React Flow/Trigger.dev/etc. as part of implementation after you accept this plan.