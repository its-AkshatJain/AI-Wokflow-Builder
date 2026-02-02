/**
 * Application limits and constraints.
 */

// Workflow limits
export const MAX_NODES_PER_WORKFLOW = 100;
export const MAX_EDGES_PER_WORKFLOW = 500;
export const MAX_WORKFLOW_NAME_LENGTH = 100;

// Upload limits
export const MAX_IMAGE_SIZE_MB = 10;
export const MAX_VIDEO_SIZE_MB = 100;
export const MAX_AUDIO_SIZE_MB = 50;

// Rate limits
export const MAX_WORKFLOWS_PER_USER = 100;
export const MAX_RUNS_PER_DAY = 1000;

// History limits
export const MAX_UNDO_HISTORY = 50;
