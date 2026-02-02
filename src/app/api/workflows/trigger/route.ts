import { auth } from "@clerk/nextjs/server";
import { tasks } from "@trigger.dev/sdk";
import type { workflowOrchestrator, ExecutionMode } from "../../../../../trigger/orchestrator";
import {
  apiSuccess,
  unauthorized,
  invalidJson,
  badRequest,
  internalError,
} from "@src/lib/api/response";
import { hasSufficientCredits, getCreditBalance, formatCredits } from "@src/lib/credits";
import { estimateCredits } from "@src/workflows/nodes/registry";

export const dynamic = "force-dynamic";

/**
 * Payload for workflow trigger endpoint.
 */
type TriggerPayload = {
  workflowId?: string;
  
  /**
   * Execution mode. Determines how nodes are selected for execution.
   * - "full": Execute all nodes (default)
   * - "single": Execute only targetNodeId/targetNodeIds[0]
   * - "selected": Execute targetNodeIds + upstream dependencies
   * - "selected-only": Execute only targetNodeIds using cached inputs
   */
  executionMode?: ExecutionMode;
  
  /** 
   * @deprecated Use targetNodeIds instead.
   * Optional: Run only this single node.
   */
  targetNodeId?: string;
  
  /**
   * Optional: Run only these specific nodes.
   * Behavior depends on executionMode.
   */
  targetNodeIds?: string[];
  
  nodes: Array<{
    id: string;
    type: string;
    position: { x: number; y: number };
    data: Record<string, unknown>;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  }>;
};

/**
 * POST /api/workflows/trigger
 * 
 * Trigger a workflow execution and return immediately with runId + publicAccessToken.
 * The frontend should use the token to subscribe to real-time updates via WebSocket.
 * 
 * Execution modes:
 * 1. "full" (default): Runs all nodes in topological order with parallel branches.
 * 2. "single": Runs only targetNodeId, others provide cached data.
 * 3. "selected": Runs targetNodeIds + their upstream dependencies.
 * 4. "selected-only": Runs only targetNodeIds using cached inputs.
 */
export async function POST(request: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return unauthorized();
    }

    // Parse request body with error handling
    let payload: TriggerPayload;
    try {
      payload = await request.json();
    } catch {
      return invalidJson();
    }

    if (!payload.nodes || payload.nodes.length === 0) {
      return badRequest("No nodes to execute");
    }

    if (!payload.workflowId) {
      return badRequest("Missing workflowId");
    }

    // Determine execution mode
    const executionMode: ExecutionMode = payload.executionMode ?? 
      (payload.targetNodeId || payload.targetNodeIds?.length ? "single" : "full");
    
    // Get target node IDs (support both old and new formats)
    const targetNodeIds = payload.targetNodeIds ?? 
      (payload.targetNodeId ? [payload.targetNodeId] : []);
    
    // Debug: log what we received and what we're sending
    console.log("[trigger] Execution mode determination:", {
      payloadExecutionMode: payload.executionMode,
      payloadTargetNodeId: payload.targetNodeId,
      payloadTargetNodeIds: payload.targetNodeIds,
      resolvedExecutionMode: executionMode,
      resolvedTargetNodeIds: targetNodeIds,
    });

    // Determine which nodes will actually execute
    let nodesToExecute = payload.nodes;
    if (executionMode === "single" && targetNodeIds.length > 0) {
      nodesToExecute = payload.nodes.filter((n) => targetNodeIds.includes(n.id));
    } else if (executionMode === "selected" || executionMode === "selected-only") {
      // For selected modes, we estimate based on target nodes
      // (actual execution may include dependencies for "selected" mode)
      nodesToExecute = payload.nodes.filter((n) => targetNodeIds.includes(n.id));
    }

    // Estimate credits for the execution
    let estimatedCredits = 0;
    for (const node of nodesToExecute) {
      try {
        const nodeCredits = estimateCredits(node.type, node.data);
        estimatedCredits += nodeCredits;
      } catch {
        // If estimation fails for a node, use a default
        estimatedCredits += 1000; // 1000 credits default fallback
      }
    }

    // Check credit balance
    const hasCredits = await hasSufficientCredits(userId, estimatedCredits);
    if (!hasCredits) {
      const currentBalance = await getCreditBalance(userId);
      console.log("[trigger] Insufficient credits:", {
        userId,
        required: estimatedCredits,
        available: currentBalance,
      });
      return badRequest(
        `Insufficient credits. Required: ${formatCredits(estimatedCredits)}, Available: ${formatCredits(currentBalance)}`
      );
    }

    // Log execution mode
    switch (executionMode) {
      case "single": {
        const targetNode = payload.nodes.find((n) => n.id === targetNodeIds[0]);
        console.log(`[trigger] Single node execution: ${targetNodeIds[0]} (${targetNode?.type})`, {
          nodesInPayload: payload.nodes.length,
          edgesCount: payload.edges.length,
          estimatedCredits,
        });
        break;
      }
      case "selected": {
        console.log(`[trigger] Selected nodes (with deps) execution: ${targetNodeIds.length} targets`, {
          targetNodeIds,
          nodesInPayload: payload.nodes.length,
          estimatedCredits,
        });
        break;
      }
      case "selected-only": {
        console.log(`[trigger] Selected nodes (only) execution: ${targetNodeIds.length} targets`, {
          targetNodeIds,
          nodesInPayload: payload.nodes.length,
          estimatedCredits,
        });
        break;
      }
      default:
        console.log(`[trigger] Full workflow execution: ${payload.nodes.length} nodes`, {
          estimatedCredits,
        });
    }

    // Trigger the workflow orchestrator
    const handle = await tasks.trigger<typeof workflowOrchestrator>(
      "workflow-orchestrator",
      {
        workflowId: payload.workflowId,
        userId, // Pass userId for credit settlement
        estimatedCredits, // Pass estimate for comparison with actual
        executionMode,
        targetNodeId: payload.targetNodeId, // Backward compatibility
        targetNodeIds: targetNodeIds.length > 0 ? targetNodeIds : undefined,
        nodes: payload.nodes,
        edges: payload.edges,
      }
    );

    // Return immediately - no polling!
    // Frontend will subscribe to real-time updates using the publicAccessToken
    return apiSuccess({
      runId: handle.id,
      publicAccessToken: handle.publicAccessToken,
      executionMode, // Return so frontend knows what mode was used
      estimatedCredits, // Return estimate so frontend can show it
    });
  } catch (error) {
    console.error("[trigger] Error triggering workflow:", error);
    return internalError(error instanceof Error ? error.message : "Unknown error");
  }
}
