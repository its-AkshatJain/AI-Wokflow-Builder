import { logger } from "@trigger.dev/sdk";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import type { ProviderAttemptResult } from "./providers";

/**
 * Trigger scope for workflow execution.
 * - "full": All nodes in the workflow
 * - "selected": Multiple selected nodes
 * - "single": A single node
 */
export type TriggerScope = "full" | "selected" | "single";

/**
 * Create a new workflow run record.
 */
export async function createWorkflowRun(params: {
  workflowId: string;
  triggerId?: string;
  triggerScope?: TriggerScope;
  triggerNodeIds?: string[];
}): Promise<string> {
  try {
    // Determine scope from node IDs if not provided
    const nodeIds = params.triggerNodeIds ?? [];
    let scope = params.triggerScope;
    if (!scope) {
      if (nodeIds.length === 0) {
        scope = "full";
      } else if (nodeIds.length === 1) {
        scope = "single";
      } else {
        scope = "selected";
      }
    }

    const run = await db.workflowRun.create({
      data: {
        workflowId: params.workflowId,
        triggerId: params.triggerId,
        triggerScope: scope,
        triggerNodeIds: nodeIds,
        status: "running",
        startedAt: new Date(),
      },
    });
    
    logger.info("WorkflowRun created", { 
      runId: run.id, 
      workflowId: params.workflowId,
      triggerScope: scope,
      triggerNodeCount: nodeIds.length,
    });
    return run.id;
  } catch (error) {
    logger.error("Failed to create WorkflowRun", { 
      error: error instanceof Error ? error.message : String(error),
      workflowId: params.workflowId,
    });
    throw error;
  }
}

/**
 * Update workflow run status.
 */
export async function updateWorkflowRun(params: {
  runId: string;
  status: "running" | "completed" | "failed" | "cancelled" | "partial";
  totalCredits?: number;
  error?: string;
}): Promise<void> {
  try {
    await db.workflowRun.update({
      where: { id: params.runId },
      data: {
        status: params.status,
        totalCredits: params.totalCredits,
        completedAt: ["completed", "failed", "cancelled", "partial"].includes(params.status) 
          ? new Date() 
          : undefined,
      },
    });
    
    logger.info("WorkflowRun updated", { runId: params.runId, status: params.status });
  } catch (error) {
    logger.error("Failed to update WorkflowRun", { 
      error: error instanceof Error ? error.message : String(error),
      runId: params.runId,
    });
  }
}

/**
 * Create a node run record (before execution).
 */
export async function createNodeRun(params: {
  runId: string;
  nodeId: string;
  nodeType: string;
  inputs?: Record<string, unknown>;
}): Promise<string> {
  try {
    const nodeRun = await db.nodeRun.create({
      data: {
        runId: params.runId,
        nodeId: params.nodeId,
        nodeType: params.nodeType,
        status: "running",
        inputs: (params.inputs ?? {}) as Prisma.InputJsonValue,
        startedAt: new Date(),
      },
    });
    
    logger.info("NodeRun created", { nodeRunId: nodeRun.id, nodeId: params.nodeId });
    return nodeRun.id;
  } catch (error) {
    logger.error("Failed to create NodeRun", { 
      error: error instanceof Error ? error.message : String(error),
      nodeId: params.nodeId,
    });
    throw error;
  }
}

/**
 * Update a node run record (after execution).
 */
export async function updateNodeRun(params: {
  nodeRunId: string;
  status: "completed" | "failed" | "skipped";
  outputs?: Record<string, unknown>;
  error?: string;
  creditsUsed?: number;
  durationMs?: number;
}): Promise<void> {
  try {
    await db.nodeRun.update({
      where: { id: params.nodeRunId },
      data: {
        status: params.status,
        outputs: params.outputs ? (params.outputs as Prisma.InputJsonValue) : Prisma.JsonNull,
        error: params.error,
        creditsUsed: params.creditsUsed ?? 0,
        durationMs: params.durationMs,
        completedAt: new Date(),
      },
    });
    
    logger.info("NodeRun updated", { nodeRunId: params.nodeRunId, status: params.status });
  } catch (error) {
    logger.error("Failed to update NodeRun", { 
      error: error instanceof Error ? error.message : String(error),
      nodeRunId: params.nodeRunId,
    });
  }
}

/**
 * Record provider attempts for a node run.
 */
export async function recordProviderAttempts(params: {
  nodeRunId: string;
  attempts: ProviderAttemptResult[];
}): Promise<void> {
  if (params.attempts.length === 0) return;
  
  try {
    await db.providerAttempt.createMany({
      data: params.attempts.map((attempt) => ({
        nodeRunId: params.nodeRunId,
        providerId: attempt.providerId,
        providerName: attempt.providerName,
        success: attempt.success,
        error: attempt.error,
        durationMs: attempt.durationMs,
      })),
    });
    
    logger.info("ProviderAttempts recorded", { 
      nodeRunId: params.nodeRunId, 
      attemptCount: params.attempts.length,
    });
  } catch (error) {
    logger.error("Failed to record ProviderAttempts", { 
      error: error instanceof Error ? error.message : String(error),
      nodeRunId: params.nodeRunId,
    });
  }
}

/**
 * Get workflow run with all node runs and provider attempts.
 */
export async function getWorkflowRunWithDetails(runId: string) {
  return db.workflowRun.findUnique({
    where: { id: runId },
    include: {
      nodeRuns: {
        include: {
          attempts: true,
        },
        orderBy: { startedAt: "asc" },
      },
    },
  });
}

/**
 * Get workflow runs for a workflow.
 */
export async function getWorkflowRuns(workflowId: string, limit = 20) {
  return db.workflowRun.findMany({
    where: { workflowId },
    orderBy: { startedAt: "desc" },
    take: limit,
    include: {
      _count: {
        select: { nodeRuns: true },
      },
    },
  });
}
