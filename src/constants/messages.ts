/**
 * User-facing messages and strings.
 * Single source of truth for consistent messaging.
 */
export const MESSAGES = {
  // Success messages
  success: {
    workflowCreated: "Workflow created",
    workflowDeleted: "Workflow deleted",
    workflowSaved: "Workflow saved",
  },

  // Error messages
  error: {
    workflowCreateFailed: "Failed to create workflow",
    workflowDeleteFailed: "Failed to delete workflow",
    workflowLoadFailed: "Failed to load workflow",
    workflowSaveFailed: "Failed to save workflow",
    workflowNotFound: "Workflow not found",
    nameSaveFailed: "Failed to save name",
    unauthorized: "Unauthorized",
    unknownError: "An unexpected error occurred",
  },

  // Confirmation messages
  confirm: {
    deleteWorkflow: (name: string) =>
      `Are you sure you want to delete "${name}"? This action cannot be undone.`,
  },

  // Labels
  labels: {
    untitled: "untitled",
    loading: "Loading...",
    loadingWorkflows: "Loading workflows...",
    loadingWorkflow: "Loading workflow...",
    creating: "Creating...",
    deleting: "Deleting...",
    saving: "Saving...",
  },
} as const;
