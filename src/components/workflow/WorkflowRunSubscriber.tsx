"use client";

import { useEffect, useRef, useCallback } from "react";
import { useRealtimeRun } from "@trigger.dev/react-hooks";
import { useWorkflowStore } from "@src/stores/workflow-store";
import { toastError, toastSuccess } from "@src/components/ui/Toast";
import { NODE_RESULT_STATUS } from "@src/constants/trigger";
import type { NodeResultStatus, WorkflowStatus } from "@src/constants/trigger";

/**
 * Extract a user-friendly error message from various error formats.
 * Handles: string, Error objects, { message: string }, nested objects, etc.
 */
function extractErrorMessage(error: unknown): string {
  // Handle null/undefined
  if (error == null) {
    return "Unknown error";
  }

  // Handle string errors directly
  if (typeof error === "string") {
    return formatErrorForUser(error);
  }

  // Handle Error objects
  if (error instanceof Error) {
    return formatErrorForUser(error.message);
  }

  // Handle objects with message property
  if (typeof error === "object") {
    const obj = error as Record<string, unknown>;
    
    // Try common error message properties
    if (typeof obj.message === "string") {
      return formatErrorForUser(obj.message);
    }
    if (typeof obj.error === "string") {
      return formatErrorForUser(obj.error);
    }
    if (typeof obj.error === "object" && obj.error !== null) {
      const nestedError = obj.error as Record<string, unknown>;
      if (typeof nestedError.message === "string") {
        return formatErrorForUser(nestedError.message);
      }
    }
    
    // Try to stringify, but avoid [object Object]
    try {
      const str = JSON.stringify(error);
      if (str && str !== "{}" && str.length < 200) {
        return formatErrorForUser(str);
      }
    } catch {
      // Ignore stringify errors
    }
  }

  return "An unexpected error occurred";
}

/**
 * Format error messages to be more user-friendly.
 * Extracts key info from verbose API errors.
 */
function formatErrorForUser(error: string): string {
  // Handle "[object Object]" 
  if (error === "[object Object]") {
    return "An unexpected error occurred";
  }

  // Handle "All providers failed" error
  if (error.includes("All providers failed")) {
    // Extract provider names
    const match = error.match(/All providers failed: ([^.]+)/);
    const providers = match?.[1] ?? "AI providers";
    
    // Check for specific error types in the attempts JSON
    if (error.includes("401") || error.includes("Unauthorized") || error.includes("authentication")) {
      return "API authentication failed. Please check your API key configuration.";
    }
    if (error.includes("402") || error.includes("Payment Required") || error.includes("insufficient") || error.includes("credit") || error.includes("quota")) {
      return "Insufficient API credits. Please add credits to continue.";
    }
    if (error.includes("429") || error.includes("rate limit") || error.includes("Too Many Requests")) {
      return "Rate limit exceeded. Please wait a moment and try again.";
    }
    if (error.includes("timeout") || error.includes("timed out")) {
      return `Request timed out. The ${providers} took too long to respond.`;
    }
    if (error.includes("503") || error.includes("Service Unavailable")) {
      return `${providers} temporarily unavailable. Please try again later.`;
    }
    
    return `Generation failed. ${providers} could not process your request.`;
  }

  // Handle specific fal.ai errors
  if (error.includes("fal.ai") || error.includes("fal-ai")) {
    if (error.includes("timeout")) {
      return "Image generation timed out. Please try a simpler prompt.";
    }
    if (error.includes("NSFW") || error.includes("safety")) {
      return "Content was flagged by safety filters. Please modify your prompt.";
    }
  }

  // Handle OpenRouter/LLM errors
  if (error.includes("OpenRouter") || error.includes("gemma") || error.includes("model")) {
    if (error.includes("429") || error.includes("quota") || error.includes("RESOURCE_EXHAUSTED")) {
      return "LLM rate limit reached. Please wait a moment and try again.";
    }
    if (error.includes("context") || error.includes("too long")) {
      return "Input text is too long. Please shorten your prompt.";
    }
  }

  // Handle missing input errors
  if (error.includes("Missing required inputs")) {
    return error; // This is already user-friendly
  }

  // Handle validation errors
  if (error.includes("Input validation failed")) {
    return error.replace("Input validation failed: ", "");
  }

  // Truncate very long errors
  if (error.length > 150) {
    // Try to extract the first meaningful sentence
    const firstSentence = error.split(/[.!?]/).find(s => s.trim().length > 10);
    if (firstSentence) {
      return firstSentence.trim() + ".";
    }
    return error.substring(0, 147) + "...";
  }

  return error;
}

/**
 * Node result from workflow output.
 */
type NodeResult = {
  nodeId: string;
  nodeType: string;
  status: NodeResultStatus;
  output?: Record<string, unknown>;
  error?: string | { name?: string; message?: string } | unknown;
  durationMs: number;
};

/**
 * Workflow output from orchestrator.
 */
type WorkflowOutput = {
  status: WorkflowStatus;
  nodeResults: NodeResult[];
  totalCredits: number;
  durationMs: number;
};

/**
 * Terminal statuses that indicate the run is complete.
 * Using both cases to match Trigger.dev's actual response format.
 */
const TERMINAL_STATUSES = new Set([
  "COMPLETED",
  "completed",
  "FAILED",
  "failed",
  "CRASHED",
  "crashed",
  "CANCELED",
  "canceled",
  "SYSTEM_FAILURE",
  "system_failure",
]);

const SUCCESS_STATUSES = new Set(["COMPLETED", "completed"]);
const FAILURE_STATUSES = new Set([
  "FAILED", "failed",
  "CRASHED", "crashed",
  "SYSTEM_FAILURE", "system_failure",
]);

/**
 * Centralized workflow run subscriber.
 * 
 * This component handles the single WebSocket subscription for workflow runs.
 * Place this once in the WorkflowCanvas - it will:
 * - Subscribe to the active run from the store
 * - Update node outputs when the run completes
 * - Show toast notifications
 * - Reset the run state when done
 * 
 * Benefits:
 * - Only 1 WebSocket connection per run (not N connections per node)
 * - All nodes get updates via store
 * - Single source of truth for run state
 */
export function WorkflowRunSubscriber() {
  const runId = useWorkflowStore((s) => s.workflowRun.runId);
  const accessToken = useWorkflowStore((s) => s.workflowRun.accessToken);
  const updateNodeData = useWorkflowStore((s) => s.updateNodeData);
  const completeWorkflowRun = useWorkflowStore((s) => s.completeWorkflowRun);
  const resetWorkflowRun = useWorkflowStore((s) => s.resetWorkflowRun);
  const updateNodeRunStatus = useWorkflowStore((s) => s.updateNodeRunStatus);
  const updateWorkflowProgress = useWorkflowStore((s) => s.updateWorkflowProgress);

  // Track if we've already processed completion to avoid double-processing
  const completionHandledRef = useRef<string | null>(null);

  // Shared completion handler - wrapped in useCallback for stable reference
  const handleCompletion = useCallback((completedRun: { id: string; status: string; output?: unknown }) => {
    // Prevent double-processing
    if (completionHandledRef.current === completedRun.id) {
      console.log("[WorkflowRunSubscriber] Skipping duplicate completion:", completedRun.id);
      return;
    }
    completionHandledRef.current = completedRun.id;

    const output = completedRun.output as WorkflowOutput | undefined;

    console.log("[WorkflowRunSubscriber] Handling completion:", {
      runId: completedRun.id,
      status: completedRun.status,
      nodeResultsCount: output?.nodeResults?.length,
      output: output,
    });

    if (SUCCESS_STATUSES.has(completedRun.status) && output?.nodeResults) {
      // Update all node outputs and errors
      for (const nodeResult of output.nodeResults) {
        if (nodeResult.output) {
          console.log("[WorkflowRunSubscriber] Updating node output:", nodeResult.nodeId, nodeResult.output);
          updateNodeData(nodeResult.nodeId, { output: nodeResult.output, error: null });
        }
        // If node failed, update its error state
        if (nodeResult.status === NODE_RESULT_STATUS.FAILED && nodeResult.error) {
          const errorMessage = extractErrorMessage(nodeResult.error);
          console.log("[WorkflowRunSubscriber] Updating node error:", nodeResult.nodeId, errorMessage);
          updateNodeData(nodeResult.nodeId, { error: errorMessage, output: null });
        }
        updateNodeRunStatus(nodeResult.nodeId, nodeResult.status);
      }

      const failedNodes = output.nodeResults.filter(
        (r) => r.status === NODE_RESULT_STATUS.FAILED
      );

      if (failedNodes.length > 0) {
        // Show specific error message for the first failed node
        const firstError = failedNodes[0];
        const errorMsg = extractErrorMessage(firstError.error);
        toastError("Node failed", errorMsg);
      } else {
        toastSuccess(`Workflow completed! (${output.totalCredits ?? 0} credits used)`);
      }
      completeWorkflowRun();
    } else if (FAILURE_STATUSES.has(completedRun.status)) {
      // Check if there are node results with errors
      if (output?.nodeResults) {
        const failedNodes = output.nodeResults.filter(
          (r) => r.status === NODE_RESULT_STATUS.FAILED
        );
        for (const nodeResult of failedNodes) {
          const errorMessage = extractErrorMessage(nodeResult.error);
          updateNodeData(nodeResult.nodeId, { error: errorMessage, output: null });
        }
        if (failedNodes.length > 0) {
          const firstError = failedNodes[0];
          const errorMsg = extractErrorMessage(firstError.error);
          toastError("Workflow failed", errorMsg);
          completeWorkflowRun(completedRun.status);
          return;
        }
      }
      toastError("Workflow execution failed", completedRun.status);
      completeWorkflowRun(completedRun.status);
    } else if (TERMINAL_STATUSES.has(completedRun.status)) {
      // Canceled or other terminal state
      console.log("[WorkflowRunSubscriber] Terminal status (not success/failure):", completedRun.status);
      completeWorkflowRun();
    }

    // Reset after a short delay so UI can show completion state
    setTimeout(() => {
      resetWorkflowRun();
      completionHandledRef.current = null;
    }, 2000);
  }, [updateNodeData, updateNodeRunStatus, completeWorkflowRun, resetWorkflowRun]);

  // Single subscription for the active run
  const { run, error: realtimeError } = useRealtimeRun(runId ?? "", {
    accessToken: accessToken ?? undefined,
    enabled: !!runId && !!accessToken,
    onComplete: (completedRun) => {
      console.log("[WorkflowRunSubscriber] onComplete callback fired:", {
        runId: completedRun.id,
        status: completedRun.status,
        hasOutput: !!completedRun.output,
      });
      handleCompletion(completedRun);
    },
  });

  // Also watch for status changes via the run object (backup for onComplete)
  useEffect(() => {
    if (!run) return;

    console.log("[WorkflowRunSubscriber] Run status changed:", {
      runId: run.id,
      status: run.status,
      hasOutput: !!run.output,
    });

    // Check if this is a terminal status
    if (TERMINAL_STATUSES.has(run.status)) {
      handleCompletion(run);
    }
  }, [run?.id, run?.status, run?.output, handleCompletion]);

  // Track which nodes we've already processed to avoid duplicate updates
  const processedOutputsRef = useRef<Set<string>>(new Set());
  const processedErrorsRef = useRef<Set<string>>(new Set());

  // Reset processed sets when run changes
  useEffect(() => {
    if (runId) {
      processedOutputsRef.current = new Set();
      processedErrorsRef.current = new Set();
    }
  }, [runId]);

  // Update store with current run status for progress tracking
  // Also handle streamed node outputs and errors for real-time updates
  useEffect(() => {
    // Skip metadata processing if run has already been handled (completed)
    // This prevents old metadata from overwriting final completion statuses
    if (completionHandledRef.current === runId) {
      return;
    }

    if (run?.metadata) {
      const meta = run.metadata as {
        nodeStatuses?: Record<string, string>;
        nodeOutputs?: Record<string, {
          nodeId: string;
          nodeType: string;
          output: Record<string, unknown>;
          durationMs: number;
          creditsUsed?: number;
        }>;
        nodeErrors?: Record<string, {
          nodeId: string;
          nodeType: string;
          error: string;
          durationMs: number;
        }>;
        progress?: {
          current: number;
          total: number;
          percentage: number;
          currentNode: string | null;
        };
      };

      // Update per-node statuses from metadata (only during active run)
      // Handle both nested object and flat dot-notation keys
      if (meta.nodeStatuses && typeof meta.nodeStatuses === "object") {
        for (const [nodeId, status] of Object.entries(meta.nodeStatuses)) {
          if (typeof status === "string") {
            updateNodeRunStatus(nodeId, status as NodeResultStatus | "running");
          }
        }
      }
      
      // Also check for flat dot-notation keys (e.g., "nodeStatuses.node1": "running")
      // Trigger.dev might use this format depending on version
      const fullMeta = run.metadata as Record<string, unknown>;
      for (const [key, value] of Object.entries(fullMeta)) {
        if (key.startsWith("nodeStatuses.") && typeof value === "string") {
          const nodeId = key.replace("nodeStatuses.", "");
          updateNodeRunStatus(nodeId, value as NodeResultStatus | "running");
        }
      }

      // Update execution progress for canvas indicator
      if (meta.progress) {
        updateWorkflowProgress({
          current: meta.progress.current ?? 0,
          total: meta.progress.total ?? 0,
          percentage: meta.progress.percentage ?? 0,
          currentNode: meta.progress.currentNode ?? null,
        });
      }

      // Stream node outputs as they complete (real-time updates)
      // Handle nested object format
      if (meta.nodeOutputs && typeof meta.nodeOutputs === "object") {
        for (const [nodeId, outputData] of Object.entries(meta.nodeOutputs)) {
          if (processedOutputsRef.current.has(nodeId)) continue;
          processedOutputsRef.current.add(nodeId);
          
          const data = outputData as { output?: Record<string, unknown> } | undefined;
          if (data?.output) {
            updateNodeData(nodeId, { 
              output: data.output, 
              error: null,
              isLoading: false,
            });
          }
        }
      }
      
      // Handle flat dot-notation format for outputs
      for (const [key, value] of Object.entries(fullMeta)) {
        if (key.startsWith("nodeOutputs.") && value && typeof value === "object") {
          const nodeId = key.replace("nodeOutputs.", "");
          if (processedOutputsRef.current.has(nodeId)) continue;
          processedOutputsRef.current.add(nodeId);
          
          const data = value as { output?: Record<string, unknown> };
          if (data.output) {
            updateNodeData(nodeId, { 
              output: data.output, 
              error: null,
              isLoading: false,
            });
          }
        }
      }

      // Stream node errors as they occur (immediate feedback)
      // Handle nested object format
      if (meta.nodeErrors && typeof meta.nodeErrors === "object") {
        for (const [nodeId, errorData] of Object.entries(meta.nodeErrors)) {
          if (processedErrorsRef.current.has(nodeId)) continue;
          processedErrorsRef.current.add(nodeId);
          
          const data = errorData as { error?: string } | undefined;
          if (data?.error) {
            const errorMessage = extractErrorMessage(data.error);
            updateNodeData(nodeId, { 
              error: errorMessage, 
              output: null,
              isLoading: false,
            });
          }
        }
      }
      
      // Handle flat dot-notation format for errors
      for (const [key, value] of Object.entries(fullMeta)) {
        if (key.startsWith("nodeErrors.") && value && typeof value === "object") {
          const nodeId = key.replace("nodeErrors.", "");
          if (processedErrorsRef.current.has(nodeId)) continue;
          processedErrorsRef.current.add(nodeId);
          
          const data = value as { error?: string };
          if (data.error) {
            const errorMessage = extractErrorMessage(data.error);
            updateNodeData(nodeId, { 
              error: errorMessage, 
              output: null,
              isLoading: false,
            });
          }
        }
      }
    }
  }, [run?.metadata, updateNodeRunStatus, updateNodeData, updateWorkflowProgress]);

  // Log errors for debugging
  useEffect(() => {
    if (realtimeError) {
      console.error("[WorkflowRunSubscriber] Realtime error:", realtimeError);
    }
  }, [realtimeError]);

  // This component doesn't render anything - it just manages the subscription
  return null;
}
