/**
 * API endpoint constants.
 * Single source of truth for all API URLs.
 */
export const API_ENDPOINTS = {
  // Workflows
  WORKFLOWS: "/api/workflows",
  WORKFLOW: (id: string) => `/api/workflows/${id}`,
  WORKFLOW_TRIGGER: "/api/workflows/trigger",

  // Execution History
  WORKFLOW_RUNS: (workflowId: string) => `/api/workflows/${workflowId}/runs`,
  WORKFLOW_RUN: (workflowId: string, runId: string) => `/api/workflows/${workflowId}/runs/${runId}`,

  // Credits
  CREDITS: "/api/credits",

  // Transloadit
  TRANSLOADIT_ASSEMBLY: "/api/transloadit/assembly",

  // tRPC
  TRPC: "/api/trpc",
} as const;
