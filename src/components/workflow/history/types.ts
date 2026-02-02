/**
 * Types for execution history API responses.
 */

/**
 * Trigger scope indicates how the workflow run was initiated.
 */
export type TriggerScope = "full" | "selected" | "single";

export type ProviderAttempt = {
  id: string;
  providerId: string;
  providerName: string;
  success: boolean;
  error: string | null;
  durationMs: number;
};

export type NodeRun = {
  id: string;
  nodeId: string;
  nodeType: string;
  status: "pending" | "running" | "completed" | "failed" | "skipped";
  inputs: Record<string, unknown> | null;
  outputs: Record<string, unknown> | null;
  error: string | null;
  creditsUsed: number;
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  providerAttempts: ProviderAttempt[];
};

export type WorkflowRun = {
  id: string;
  workflowId: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled" | "partial";
  triggerScope: TriggerScope;
  triggerNodeIds: string[];
  triggerId: string | null;
  startedAt: string;
  completedAt: string | null;
  totalCredits: number;
  durationMs: number | null;
  nodeRuns: NodeRun[];
};

export type WorkflowRunSummary = {
  id: string;
  status: string;
  triggerScope: TriggerScope;
  triggerNodeIds: string[];
  startedAt: string;
  completedAt: string | null;
  totalCredits: number;
  nodeCount: number;
};
