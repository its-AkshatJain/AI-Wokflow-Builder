/**
 * Trigger.dev run status constants.
 * Single source of truth for run statuses used in real-time subscriptions.
 * 
 * @see https://trigger.dev/docs/realtime/run-object
 */
export const RUN_STATUS = {
  // In-progress states
  PENDING_VERSION: "PENDING_VERSION",
  DELAYED: "DELAYED",
  DEQUEUED: "DEQUEUED",
  WAITING: "WAITING",

  // Terminal states
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
  CRASHED: "CRASHED",
  CANCELED: "CANCELED",
  SYSTEM_FAILURE: "SYSTEM_FAILURE",
} as const;

export type RunStatus = (typeof RUN_STATUS)[keyof typeof RUN_STATUS];

/**
 * Workflow node execution result statuses.
 */
export const NODE_RESULT_STATUS = {
  PENDING: "pending",
  COMPLETED: "completed",
  FAILED: "failed",
  SKIPPED: "skipped",
} as const;

export type NodeResultStatus = (typeof NODE_RESULT_STATUS)[keyof typeof NODE_RESULT_STATUS];

/**
 * Workflow overall execution statuses.
 */
export const WORKFLOW_STATUS = {
  COMPLETED: "completed",
  PARTIAL: "partial",
  FAILED: "failed",
  RUNNING: "running",
} as const;

export type WorkflowStatus = (typeof WORKFLOW_STATUS)[keyof typeof WORKFLOW_STATUS];
