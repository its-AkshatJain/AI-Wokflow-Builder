import { task, logger, metadata, runs } from "@trigger.dev/sdk/v3";
import type { Edge, Node } from "reactflow";
import { topologicalSort, gatherNodeInputs, validateRequiredInputs, getReadyNodes, getUpstreamSubgraph } from "./utils/graph";
import {
  NODE_RESULT_STATUS,
  WORKFLOW_STATUS,
  type NodeResultStatus,
} from "../src/constants/trigger";
import {
  createWorkflowRun,
  updateWorkflowRun,
  createNodeRun,
  updateNodeRun,
  recordProviderAttempts,
  type TriggerScope,
} from "./utils/execution-history";
import { settleWorkflowCredits } from "./utils/credits";
import type { ProviderAttemptResult } from "./utils/providers";
// Import node tasks (only import implemented ones)
import { cropImageTask } from "./nodes/crop-image";
import { mergeAudioVideoTask } from "./nodes/merge-audio-video";
import { mergeVideosTask } from "./nodes/merge-videos";
import { extractAudioTask } from "./nodes/extract-audio";
import { llmTask } from "./nodes/llm";
import { imageGenTask } from "./nodes/image-gen";
import { videoGenTask } from "./nodes/video-gen";
import { ttsTask } from "./nodes/tts";
import { lipsyncTask } from "./nodes/lipsync";
import { videoEditTask } from "./nodes/video-edit";

/**
 * Map of node type to task.
 * Using 'any' type for flexibility since tasks have different payload/output types.
 * TODO: Add tasks here as they are implemented.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const NODE_TASKS: Record<string, any> = {
  "crop-image": cropImageTask,
  "merge-audio-video": mergeAudioVideoTask,
  "merge-videos": mergeVideosTask,
  "extract-audio": extractAudioTask,
  "llm": llmTask,
  "image-gen": imageGenTask,
  "video-gen": videoGenTask,
  "tts": ttsTask,
  "lipsync": lipsyncTask,
  "video-edit": videoEditTask,
};

/**
 * Source node types that don't run tasks - they just provide data from the UI.
 * These nodes pass their data directly to downstream nodes.
 */
const SOURCE_NODE_TYPES = new Set(["image", "text", "audio", "video"]);

/**
 * Get output data from a source node (Image, Text, Audio, Video).
 * Maps node data to a standardized output format.
 */
function getSourceNodeOutput(nodeType: string, data: Record<string, unknown>): Record<string, unknown> {
  switch (nodeType) {
    case "image": {
      const imageUrl = data.imageUrl as string | undefined;
      if (!imageUrl || imageUrl.trim() === "") {
        logger.warn("Image source node has no image URL", { nodeType, hasData: !!data });
      }
      return {
        imageUrl: imageUrl ?? "",
        fileName: data.fileName ?? data.imageFileName,
      };
    }
    case "text":
      return {
        text: data.text ?? data.content ?? "",
      };
    case "audio": {
      const audioUrl = data.audioUrl as string | undefined;
      if (!audioUrl || audioUrl.trim() === "") {
        logger.warn("Audio source node has no audio URL", { nodeType, hasData: !!data });
      }
      return {
        audioUrl: audioUrl ?? "",
        fileName: data.fileName,
      };
    }
    case "video": {
      const videoUrl = data.videoUrl as string | undefined;
      if (!videoUrl || videoUrl.trim() === "") {
        logger.warn("Video source node has no video URL", { nodeType, hasData: !!data });
      }
      return {
        videoUrl: videoUrl ?? "",
        fileName: data.fileName,
      };
    }
    default:
      return data;
  }
}

/**
 * Execution mode for the workflow orchestrator.
 */
export type ExecutionMode = 
  | "full"           // Execute entire workflow
  | "single"         // Execute single node only
  | "selected"       // Execute selected nodes with dependencies
  | "selected-only"; // Execute selected nodes without dependencies (uses cached inputs)

/**
 * Orchestrator payload type.
 */
export type OrchestratorPayload = {
  workflowId: string;
  runId?: string;
  
  /**
   * User ID for credit settlement (from Clerk auth).
   * Required for deducting credits after execution.
   */
  userId?: string;
  
  /**
   * Estimated credits for this execution (calculated before run).
   * Used for comparison with actual credits after execution.
   */
  estimatedCredits?: number;
  
  /**
   * Execution mode. Determines how nodes are selected for execution.
   * - "full": Execute all nodes in topological order (default)
   * - "single": Execute only targetNodeId, others provide cached data
   * - "selected": Execute targetNodeIds + required upstream dependencies
   * - "selected-only": Execute only targetNodeIds, use cached inputs
   */
  executionMode?: ExecutionMode;
  
  /**
   * @deprecated Use targetNodeIds instead for single node execution.
   * Kept for backward compatibility.
   */
  targetNodeId?: string;
  
  /**
   * Optional: Run only these specific nodes.
   * Behavior depends on executionMode:
   * - "single": First node in array is executed, others provide data
   * - "selected": All nodes + their dependencies execute
   * - "selected-only": Only these nodes execute (cached inputs)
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
 * Result of a single node execution.
 */
export type NodeExecutionResult = {
  nodeId: string;
  nodeType: string;
  status: NodeResultStatus;
  output?: unknown;
  error?: string;
  durationMs: number;
  creditsUsed?: number;
};

/**
 * Main workflow orchestrator task.
 * Executes workflow nodes in topological order (DAG).
 * 
 * Execution Modes:
 * 1. "full" (default): All nodes execute in topological order with parallel branches.
 * 2. "single": Only the target node executes. Other nodes provide cached data.
 * 3. "selected": Target nodes + their required upstream dependencies execute.
 * 4. "selected-only": Only target nodes execute, using cached inputs from upstream.
 */
export const workflowOrchestrator = task({
  id: "workflow-orchestrator",
  retry: {
    maxAttempts: 1, // Don't retry the whole workflow
  },
  queue: {
    concurrencyLimit: 5, // Allow multiple workflow runs
  },
  run: async (payload: OrchestratorPayload) => {
    const startTime = Date.now();
    
    // Determine execution mode (backward compatible with targetNodeId)
    let executionMode: ExecutionMode = payload.executionMode ?? "full";
    let targetNodeIds: string[] = payload.targetNodeIds ?? [];
    
    // Backward compatibility: convert single targetNodeId to array
    if (payload.targetNodeId && !payload.targetNodeIds) {
      targetNodeIds = [payload.targetNodeId];
      executionMode = "single";
    }
    
    // Determine if we're in a restricted execution mode
    const isFullMode = executionMode === "full";
    const isSingleNodeMode = executionMode === "single";
    const isSelectedMode = executionMode === "selected";
    const isSelectedOnlyMode = executionMode === "selected-only";
    const hasTargetNodes = targetNodeIds.length > 0;
    
    logger.info("Starting workflow execution", {
      workflowId: payload.workflowId,
      runId: payload.runId,
      nodeCount: payload.nodes.length,
      edgeCount: payload.edges.length,
      executionMode,
      targetNodeIds: hasTargetNodes ? targetNodeIds : "all",
    });

    const { nodes, edges } = payload;

    // Create WorkflowRun record in database (use provided runId or create new)
    let dbRunId: string | undefined;
    try {
      // Map execution mode to trigger scope
      const triggerScope: TriggerScope = isSingleNodeMode ? "single" 
        : (isSelectedMode || isSelectedOnlyMode) ? "selected" 
        : "full";
      
      dbRunId = payload.runId ?? await createWorkflowRun({
        workflowId: payload.workflowId,
        triggerId: undefined, // Will be set by Trigger.dev
        triggerScope,
        triggerNodeIds: hasTargetNodes ? targetNodeIds : [],
      });
      logger.info("Execution history tracking enabled", { 
        dbRunId, 
        triggerScope,
        triggerNodeCount: targetNodeIds.length,
      });
    } catch (error) {
      // Don't fail workflow if DB write fails - log and continue
      logger.warn("Could not create WorkflowRun record, continuing without history", {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    // Sort nodes in topological order (with cycle detection)
    let sortedNodes: Node<Record<string, unknown>>[];
    try {
      sortedNodes = topologicalSort(nodes as Node<Record<string, unknown>>[], edges as Edge[]);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Failed to sort workflow";
      logger.error("Workflow topology error", { error: errorMessage });
      
      // Update WorkflowRun as failed
      if (dbRunId) {
        await updateWorkflowRun({
          runId: dbRunId,
          status: "failed",
        });
      }
      
      await metadata.set("progress", {
        current: 0,
        total: 0,
        percentage: 0,
        currentNode: null,
        status: WORKFLOW_STATUS.FAILED,
        error: errorMessage,
      });

      return {
        workflowId: payload.workflowId,
        runId: dbRunId ?? payload.runId,
        status: WORKFLOW_STATUS.FAILED,
        results: {},
        nodeResults: [],
        totalCredits: 0,
        durationMs: Date.now() - startTime,
        error: errorMessage,
      };
    }
    
    logger.info("Execution order determined", {
      order: sortedNodes.map((n) => `${n.id} (${n.type})`),
    });

    // Track results and execution state
    const results: Record<string, unknown> = {};
    const nodeResults: NodeExecutionResult[] = [];
    let totalCredits = 0;

    // Track node completion/failure for parallel execution
    const completedNodeIds = new Set<string>();
    const failedNodeIds = new Set<string>();

    // Determine which nodes should actually execute based on mode
    const targetNodeIdSet = new Set(targetNodeIds);
    
    logger.info("Determining execution scope", {
      executionMode,
      isFullMode,
      isSingleNodeMode,
      isSelectedMode,
      isSelectedOnlyMode,
      targetNodeIds,
      targetNodeIdSetSize: targetNodeIdSet.size,
    });
    
    // For "selected" mode, we need to include upstream dependencies
    let nodesToActuallyExecute: Set<string>;
    if (isFullMode) {
      // Full mode: all nodes execute
      nodesToActuallyExecute = new Set(sortedNodes.map((n) => n.id));
      logger.info("Full mode: executing all nodes");
    } else if (isSingleNodeMode) {
      // Single mode: only the target node (others provide cached data)
      nodesToActuallyExecute = targetNodeIdSet;
      logger.info("Single mode: executing only target node", { targetNodeIds });
    } else if (isSelectedMode) {
      // Selected mode: target nodes + upstream dependencies
      nodesToActuallyExecute = new Set<string>();
      for (const targetId of targetNodeIds) {
        // Add the target node
        nodesToActuallyExecute.add(targetId);
        // Add upstream dependencies using getUpstreamSubgraph
        const upstreamSubgraph = getUpstreamSubgraph(
          sortedNodes,
          edges as Edge[],
          targetId
        );
        for (const upNode of upstreamSubgraph.nodes) {
          nodesToActuallyExecute.add(upNode.id);
        }
      }
      logger.info("Selected mode: executing targets + dependencies", {
        targetNodeIds,
        nodesToExecute: Array.from(nodesToActuallyExecute),
      });
    } else if (isSelectedOnlyMode) {
      // Selected-only mode: only target nodes (use cached inputs)
      nodesToActuallyExecute = targetNodeIdSet;
      logger.info("Selected-only mode: executing only targets", { targetNodeIds });
    } else {
      // Fallback: shouldn't happen, but default to full mode
      logger.warn("Unknown execution mode, falling back to full", { executionMode });
      nodesToActuallyExecute = new Set(sortedNodes.map((n) => n.id));
    }

    // Calculate progress based on nodes that will actually execute
    const nodesToExecuteCount = isFullMode 
      ? sortedNodes.length 
      : nodesToActuallyExecute.size;
    let executedCount = 0;

    logger.info("Execution scope determined", {
      executionMode,
      totalNodesInWorkflow: sortedNodes.length,
      nodesToExecute: nodesToExecuteCount,
      targetNodes: targetNodeIds.length > 0 ? targetNodeIds : "all",
    });

    // Initialize metadata for real-time progress tracking
    await metadata.set("progress", {
      current: 0,
      total: nodesToExecuteCount,
      percentage: 0,
      currentNode: null,
      status: WORKFLOW_STATUS.RUNNING,
      executionMode,
    });
    
    // Initialize empty node statuses - will be updated as nodes execute
    // We don't pre-set "pending" to avoid metadata batching issues
    await metadata.set("nodeStatuses", {});
    await metadata.set("nodeOutputs", {});
    await metadata.set("nodeErrors", {});

    /**
     * Execute a single node and return its result.
     * This is extracted to enable parallel execution.
     */
    async function executeNode(node: Node<Record<string, unknown>>): Promise<NodeExecutionResult> {
      const nodeStartTime = Date.now();
      const nodeType = node.type ?? "unknown";
      const shouldExecuteThisNode = nodesToActuallyExecute.has(node.id);

      // RESTRICTED MODE: Skip execution for nodes not in the execution set
      // These nodes just provide their cached/stored data
      if (!shouldExecuteThisNode) {
        const nodeData = node.data ?? {};
        const precomputedResult = nodeData.output ?? getSourceNodeOutput(nodeType, nodeData);
        results[node.id] = precomputedResult;
        await metadata.set(`nodeStatuses.${node.id}`, NODE_RESULT_STATUS.COMPLETED);
        
        logger.info(`Node skipped (cached data used): ${node.id}`, {
          nodeId: node.id,
          nodeType,
          executionMode,
        });
        
        return {
          nodeId: node.id,
          nodeType,
          status: NODE_RESULT_STATUS.COMPLETED,
          durationMs: Date.now() - nodeStartTime,
        };
      }

      // Mark this node as running
      await metadata.set(`nodeStatuses.${node.id}`, WORKFLOW_STATUS.RUNNING);

      logger.info(`Executing node: ${node.id}`, {
        nodeId: node.id,
        nodeType,
        isSingleNodeMode,
      });

      // Handle source nodes (Image, Text) - they don't run tasks, just provide data
      if (SOURCE_NODE_TYPES.has(nodeType)) {
        const sourceData = getSourceNodeOutput(nodeType, node.data ?? {});
        results[node.id] = sourceData;

        logger.info(`Source node data captured: ${node.id}`, {
          nodeId: node.id,
          nodeType,
          outputKeys: Object.keys(sourceData),
        });

        await metadata.set(`nodeStatuses.${node.id}`, NODE_RESULT_STATUS.COMPLETED);

        return {
          nodeId: node.id,
          nodeType,
          status: NODE_RESULT_STATUS.COMPLETED,
          durationMs: Date.now() - nodeStartTime,
        };
      }

      // Create NodeRun record in database
      let nodeRunId: string | undefined;

      try {
        // Get the task for this node type
        const nodeTask = NODE_TASKS[nodeType];
        if (!nodeTask) {
          logger.warn(`Unknown node type, skipping: ${nodeType}`, { nodeId: node.id });
          return {
            nodeId: node.id,
            nodeType,
            status: NODE_RESULT_STATUS.SKIPPED,
            durationMs: Date.now() - nodeStartTime,
          };
        }

        // Gather inputs from connected nodes
        const inputs = gatherNodeInputs(node, edges as Edge[], results);

        logger.info("Node inputs gathered", {
          nodeId: node.id,
          inputKeys: Object.keys(inputs),
          inputs,
        });

        // Create NodeRun record before execution
        if (dbRunId) {
          try {
            nodeRunId = await createNodeRun({
              runId: dbRunId,
              nodeId: node.id,
              nodeType,
              inputs,
            });
          } catch {
            // Continue without DB tracking if it fails
          }
        }

        // Validate required inputs are present
        const missingInputs = validateRequiredInputs(nodeType, inputs, edges as Edge[], node.id);
        if (missingInputs.length > 0) {
          const errorMessage = `Missing required inputs: ${missingInputs.join(", ")}`;
          logger.error("Node validation failed", {
            nodeId: node.id,
            nodeType,
            missingInputs,
          });

          await metadata.set(`nodeStatuses.${node.id}`, NODE_RESULT_STATUS.FAILED);

          if (nodeRunId) {
            await updateNodeRun({
              nodeRunId,
              status: "failed",
              error: errorMessage,
              durationMs: Date.now() - nodeStartTime,
            });
          }

          return {
            nodeId: node.id,
            nodeType,
            status: NODE_RESULT_STATUS.FAILED,
            error: errorMessage,
            durationMs: Date.now() - nodeStartTime,
          };
        }

        // Execute the node task using triggerAndWait
        logger.info(`Triggering child task for node: ${node.id}`, {
          nodeId: node.id,
          nodeType,
          taskId: nodeTask.id,
          inputKeys: Object.keys(inputs),
          configModel: node.data?.model,
        });

        const taskResult = await nodeTask.triggerAndWait({
          nodeId: node.id,
          nodeType,
          inputs,
          config: node.data,
        });

        logger.info(`Child task returned for node: ${node.id}`, {
          nodeId: node.id,
          ok: taskResult.ok,
        });

        // Store result for downstream nodes
        results[node.id] = taskResult.ok ? taskResult.output : null;

        const durationMs = Date.now() - nodeStartTime;

        if (taskResult.ok) {
          const output = taskResult.output as Record<string, unknown> | undefined;
          const creditsUsed = (output?.creditsUsed as number) ?? 0;

          // Extract provider attempts if present
          const providerAttempts = (output?.providerAttempts as ProviderAttemptResult[]) ?? [];

          await metadata.set(`nodeStatuses.${node.id}`, NODE_RESULT_STATUS.COMPLETED);
          
          // Stream node output via metadata for real-time UI updates
          // Only stream essential data (URLs, text) to keep metadata size manageable
          if (output) {
            await metadata.set(`nodeOutputs.${node.id}`, JSON.parse(JSON.stringify({
              nodeId: node.id,
              nodeType,
              output,
              durationMs,
              creditsUsed,
            })));
          }

          if (nodeRunId) {
            await updateNodeRun({
              nodeRunId,
              status: "completed",
              outputs: output,
              creditsUsed,
              durationMs,
            });
            if (providerAttempts.length > 0) {
              await recordProviderAttempts({ nodeRunId, attempts: providerAttempts });
            }
          }

          logger.info(`Node completed: ${node.id}`, {
            nodeId: node.id,
            durationMs,
            creditsUsed,
            providerAttempts: providerAttempts.length,
          });

          return {
            nodeId: node.id,
            nodeType,
            status: NODE_RESULT_STATUS.COMPLETED,
            output: taskResult.output,
            durationMs,
            creditsUsed,
          };
        } else {
          await metadata.set(`nodeStatuses.${node.id}`, NODE_RESULT_STATUS.FAILED);
          
          // Stream error via metadata for immediate UI feedback
          await metadata.set(`nodeErrors.${node.id}`, {
            nodeId: node.id,
            nodeType,
            error: taskResult.error ?? "Unknown error",
            durationMs,
          });

          if (nodeRunId) {
            await updateNodeRun({
              nodeRunId,
              status: "failed",
              error: taskResult.error ?? "Unknown error",
              durationMs,
            });
          }

          logger.error(`Node failed: ${node.id}`, {
            nodeId: node.id,
            error: taskResult.error,
          });

          return {
            nodeId: node.id,
            nodeType,
            status: NODE_RESULT_STATUS.FAILED,
            error: taskResult.error ?? "Unknown error",
            durationMs,
          };
        }
      } catch (error) {
        const durationMs = Date.now() - nodeStartTime;
        const errorMessage = error instanceof Error ? error.message : String(error);

        await metadata.set(`nodeStatuses.${node.id}`, NODE_RESULT_STATUS.FAILED);

        if (nodeRunId) {
          await updateNodeRun({
            nodeRunId,
            status: "failed",
            error: errorMessage,
            durationMs,
          });
        }

        logger.error(`Node execution error: ${node.id}`, {
          nodeId: node.id,
          error: errorMessage,
        });

        return {
          nodeId: node.id,
          nodeType,
          status: NODE_RESULT_STATUS.FAILED,
          error: errorMessage,
          durationMs,
        };
      }
    }

    /**
     * Check if a node can execute (all dependencies completed successfully).
     * A node cannot execute if any dependency failed.
     */
    function canNodeExecute(node: Node<Record<string, unknown>>): boolean {
      const dependencies = (edges as Edge[])
        .filter((e) => e.target === node.id)
        .map((e) => e.source);

      // All dependencies must be completed (not failed)
      for (const depId of dependencies) {
        if (!completedNodeIds.has(depId)) {
          return false; // Dependency not completed
        }
        if (failedNodeIds.has(depId)) {
          return false; // Dependency failed
        }
      }
      return true;
    }

    // Execute nodes in waves (parallel execution of independent nodes)
    let waveNumber = 0;
    
    while (true) {
      waveNumber++;
      
      // Create combined set of all processed nodes (completed + failed)
      // This prevents failed nodes from being picked up again
      const processedNodeIds = new Set([...completedNodeIds, ...failedNodeIds]);
      
      // Get all nodes that are ready to execute (not yet processed, all deps completed)
      const readyNodes = getReadyNodes(sortedNodes, edges as Edge[], completedNodeIds, processedNodeIds)
        .filter((node) => {
          // Skip nodes whose dependencies failed
          if (!canNodeExecute(node)) {
            // Mark as skipped due to dependency failure
            if (!completedNodeIds.has(node.id) && !failedNodeIds.has(node.id)) {
              failedNodeIds.add(node.id);
              nodeResults.push({
                nodeId: node.id,
                nodeType: node.type ?? "unknown",
                status: NODE_RESULT_STATUS.SKIPPED,
                error: "Skipped due to upstream failure",
                durationMs: 0,
              });
              void metadata.set(`nodeStatuses.${node.id}`, NODE_RESULT_STATUS.SKIPPED);
            }
            return false;
          }
          return true;
        });

      if (readyNodes.length === 0) {
        // No more nodes to execute
        break;
      }

      // Separate source nodes (instant, no external task) from task nodes (external execution)
      const sourceNodes = readyNodes.filter((n) => SOURCE_NODE_TYPES.has(n.type ?? ""));
      const taskNodes = readyNodes.filter((n) => !SOURCE_NODE_TYPES.has(n.type ?? ""));

      logger.info(`Wave ${waveNumber}: ${sourceNodes.length} source node(s), ${taskNodes.length} task node(s)`, {
        sourceNodeIds: sourceNodes.map((n) => n.id),
        taskNodeIds: taskNodes.map((n) => n.id),
        waveNumber,
      });

      // 1. Process source nodes first (instant - just data extraction, no external task)
      for (const node of sourceNodes) {
        // Check if this source node should be processed based on execution mode
        const shouldExecute = nodesToActuallyExecute.has(node.id);
        
        if (!shouldExecute) {
          // Use cached data for this source node
          const nodeType = node.type ?? "unknown";
          const nodeData = node.data ?? {};
          const precomputedResult = nodeData.output ?? getSourceNodeOutput(nodeType, nodeData);
          results[node.id] = precomputedResult;
          
          logger.info(`Source node skipped (cached data used): ${node.id}`, {
            nodeId: node.id,
            nodeType,
            executionMode,
          });
          
          nodeResults.push({
            nodeId: node.id,
            nodeType,
            status: NODE_RESULT_STATUS.COMPLETED,
            durationMs: 0,
          });
          completedNodeIds.add(node.id);
          await metadata.set(`nodeStatuses.${node.id}`, NODE_RESULT_STATUS.COMPLETED);
          continue;
        }
        
        const result = await executeNode(node);
        nodeResults.push(result);
        completedNodeIds.add(result.nodeId);
        executedCount++;
      }

      // 2. Process task nodes using FIRE-AND-POLL pattern for optimal parallelism
      // This allows new nodes to start as soon as their dependencies complete,
      // NOT waiting for the entire batch to finish.
      if (taskNodes.length > 0) {
        // Track running tasks: nodeId -> { runId, handle, startTime, node, nodeRunId }
        type RunningTask = {
          runId: string;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          handle: any;
          startTime: number;
          node: typeof taskNodes[0];
          nodeRunId?: string;
        };
        const runningTasks = new Map<string, RunningTask>();
        const nodeRunIds: Record<string, string | undefined> = {};

        // Helper to fire a task for a node
        const fireTaskForNode = async (node: typeof taskNodes[0]) => {
          const nodeType = node.type ?? "unknown";
          
          // CHECK: Should this node actually execute based on execution mode?
          if (!nodesToActuallyExecute.has(node.id)) {
            // Node is not in the execution set - use cached/stored data instead
            const nodeData = node.data ?? {};
            const precomputedResult = nodeData.output ?? getSourceNodeOutput(nodeType, nodeData);
            results[node.id] = precomputedResult;
            
            logger.info(`Task node skipped (cached data used): ${node.id}`, {
              nodeId: node.id,
              nodeType,
              executionMode,
              hasOutput: !!nodeData.output,
            });
            
            nodeResults.push({
              nodeId: node.id,
              nodeType,
              status: NODE_RESULT_STATUS.COMPLETED,
              durationMs: 0,
            });
            completedNodeIds.add(node.id);
            await metadata.set(`nodeStatuses.${node.id}`, NODE_RESULT_STATUS.COMPLETED);
            // Don't increment executedCount - these are skipped, not executed
            return;
          }
          
          const nodeTask = NODE_TASKS[nodeType];

          if (!nodeTask) {
            logger.warn(`Unknown node type, skipping: ${nodeType}`, { nodeId: node.id });
            nodeResults.push({
              nodeId: node.id,
              nodeType,
              status: NODE_RESULT_STATUS.SKIPPED,
              durationMs: 0,
            });
            completedNodeIds.add(node.id);
            executedCount++;
            return;
          }

          // Gather inputs
          const inputs = gatherNodeInputs(node, edges as Edge[], results);
          const startTime = Date.now();

          // Mark as running
          await metadata.set(`nodeStatuses.${node.id}`, WORKFLOW_STATUS.RUNNING);

          // Create NodeRun record
          let nodeRunId: string | undefined;
          if (dbRunId) {
            try {
              nodeRunId = await createNodeRun({
                runId: dbRunId,
                nodeId: node.id,
                nodeType,
                inputs,
              });
              nodeRunIds[node.id] = nodeRunId;
            } catch {
              // Continue without DB tracking
            }
          }

          // Validate required inputs
          const missingInputs = validateRequiredInputs(nodeType, inputs, edges as Edge[], node.id);
          if (missingInputs.length > 0) {
            const errorMessage = `Missing required inputs: ${missingInputs.join(", ")}`;
            await metadata.set(`nodeStatuses.${node.id}`, NODE_RESULT_STATUS.FAILED);

            if (nodeRunId) {
              await updateNodeRun({
                nodeRunId,
                status: "failed",
                error: errorMessage,
                durationMs: Date.now() - startTime,
              });
            }

            nodeResults.push({
              nodeId: node.id,
              nodeType,
              status: NODE_RESULT_STATUS.FAILED,
              error: errorMessage,
              durationMs: Date.now() - startTime,
            });
            failedNodeIds.add(node.id);
            executedCount++;
            return;
          }

          // Fire the task (non-blocking)
          const handle = await nodeTask.trigger({
            nodeId: node.id,
            nodeType,
            inputs,
            config: node.data,
          });

          logger.info(`Fired task: ${node.id}`, {
            nodeId: node.id,
            nodeType,
            runId: handle.id,
          });

          runningTasks.set(node.id, {
            runId: handle.id,
            handle,
            startTime,
            node,
            nodeRunId,
          });
        };

        // Helper to process a completed run
        const processCompletedRun = async (
          nodeId: string,
          runningTask: RunningTask,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          runResult: any
        ) => {
          const { node, startTime, nodeRunId } = runningTask;
          const nodeType = node.type ?? "unknown";
          const durationMs = Date.now() - startTime;

          if (runResult.ok) {
            const output = runResult.output as Record<string, unknown> | undefined;
            const creditsUsed = (output?.creditsUsed as number) ?? 0;
            const providerAttempts = (output?.providerAttempts as ProviderAttemptResult[]) ?? [];

            results[nodeId] = output;
            totalCredits += creditsUsed;

            await metadata.set(`nodeStatuses.${nodeId}`, NODE_RESULT_STATUS.COMPLETED);
            
            // Stream node output via metadata for real-time UI updates
            if (output) {
              await metadata.set(`nodeOutputs.${nodeId}`, JSON.parse(JSON.stringify({
                nodeId,
                nodeType,
                output,
                durationMs,
                creditsUsed,
              })));
            }

            if (nodeRunId) {
              await updateNodeRun({
                nodeRunId,
                status: "completed",
                outputs: output,
                creditsUsed,
                durationMs,
              });
              if (providerAttempts.length > 0) {
                await recordProviderAttempts({ nodeRunId, attempts: providerAttempts });
              }
            }

            nodeResults.push({
              nodeId,
              nodeType,
              status: NODE_RESULT_STATUS.COMPLETED,
              output,
              durationMs,
              creditsUsed,
            });
            completedNodeIds.add(nodeId);

            logger.info(`Node completed: ${nodeId}`, {
              nodeId,
              durationMs,
              creditsUsed,
            });
          } else {
            const errorMessage = String(runResult.error ?? "Unknown error");

            await metadata.set(`nodeStatuses.${nodeId}`, NODE_RESULT_STATUS.FAILED);
            
            // Stream error via metadata for immediate UI feedback
            await metadata.set(`nodeErrors.${nodeId}`, {
              nodeId,
              nodeType,
              error: errorMessage,
              durationMs,
            });

            if (nodeRunId) {
              await updateNodeRun({
                nodeRunId,
                status: "failed",
                error: errorMessage,
                durationMs,
              });
            }

            nodeResults.push({
              nodeId,
              nodeType,
              status: NODE_RESULT_STATUS.FAILED,
              error: errorMessage,
              durationMs,
            });
            failedNodeIds.add(nodeId);

            logger.error(`Node failed: ${nodeId}`, {
              nodeId,
              error: errorMessage,
            });
          }

          executedCount++;
          runningTasks.delete(nodeId);
        };

        // Fire all initial task nodes
        logger.info(`Firing ${taskNodes.length} tasks in parallel (fire-and-poll)`, {
          nodeIds: taskNodes.map((n) => n.id),
        });

        for (const node of taskNodes) {
          await fireTaskForNode(node);
        }

        // Event-driven completion checking: check ALL running tasks each cycle
        // This ensures we detect completions immediately, not waiting for slower tasks
        while (runningTasks.size > 0) {
          logger.info(`Checking ${runningTasks.size} running task(s)`, {
            nodeIds: Array.from(runningTasks.keys()),
          });

          // Check ALL running tasks for completion (non-blocking)
          const completedThisCycle: string[] = [];
          
          for (const [nodeId, runningTask] of runningTasks.entries()) {
            try {
              const run = await runs.retrieve(runningTask.runId);
              
              // Check if run has finished (completed, failed, expired, or timed out)
              const isFinished = run.status === "COMPLETED" || 
                                 run.status === "FAILED" || 
                                 run.status === "CANCELED" ||
                                 run.status === "SYSTEM_FAILURE" ||
                                 run.status === "CRASHED" ||
                                 run.status === "EXPIRED" ||
                                 run.status === "TIMED_OUT";
              
              if (isFinished) {
                logger.info(`Task finished: ${nodeId}`, {
                  nodeId,
                  status: run.status,
                  runId: runningTask.runId,
                });

                // Convert run to result format
                const runResult = {
                  ok: run.status === "COMPLETED",
                  output: run.output,
                  error: run.status !== "COMPLETED" ? (run.error ?? `Task ${run.status}`) : undefined,
                };

                // Process the completed run
                await processCompletedRun(nodeId, runningTask, runResult);
                completedThisCycle.push(nodeId);
              }
            } catch (error) {
              logger.warn(`Failed to check run status for ${nodeId}`, {
                nodeId,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          }

          // If any tasks completed this cycle, check for new ready nodes
          if (completedThisCycle.length > 0) {
            logger.info(`${completedThisCycle.length} task(s) completed this cycle`, {
              completed: completedThisCycle,
            });

            // Check if any NEW nodes are now ready (dependencies just completed)
            const processedNodeIds = new Set([...completedNodeIds, ...failedNodeIds]);
            const newReadyNodes = getReadyNodes(sortedNodes, edges as Edge[], completedNodeIds, processedNodeIds)
              .filter((n) => !SOURCE_NODE_TYPES.has(n.type ?? "")) // Only task nodes
              .filter((n) => !runningTasks.has(n.id)) // Not already running
              .filter((n) => canNodeExecute(n)); // Dependencies didn't fail

            if (newReadyNodes.length > 0) {
              logger.info(`Starting ${newReadyNodes.length} newly ready node(s)`, {
                nodeIds: newReadyNodes.map((n) => n.id),
              });

              for (const node of newReadyNodes) {
                await fireTaskForNode(node);
              }
            }

            // Update progress
            await metadata.set("progress", {
              current: executedCount,
              total: nodesToExecuteCount,
              percentage: Math.round((executedCount / nodesToExecuteCount) * 100),
              currentNode: Array.from(runningTasks.keys()).join(", "),
              currentNodeType: "parallel-event-driven",
              status: WORKFLOW_STATUS.RUNNING,
              wave: waveNumber,
              runningCount: runningTasks.size,
              executionMode,
            });
          }

          // If still have running tasks, wait briefly before next check
          if (runningTasks.size > 0) {
            // Use wait.for() to pause without burning compute (Trigger.dev optimized)
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
        }

        // Check for single-node mode failure
        if (isSingleNodeMode && failedNodeIds.size > 0) {
          const failedNode = Array.from(failedNodeIds)[0];
          const failedResult = nodeResults.find((r) => r.nodeId === failedNode);

          if (dbRunId) {
            await updateWorkflowRun({
              runId: dbRunId,
              status: "failed",
              totalCredits,
            });
          }

          await metadata.set("progress", {
            current: 1,
            total: 1,
            percentage: 100,
            currentNode: failedNode,
            status: WORKFLOW_STATUS.FAILED,
            error: failedResult?.error ?? "Unknown error",
          });

          return {
            workflowId: payload.workflowId,
            runId: dbRunId ?? payload.runId,
            status: WORKFLOW_STATUS.FAILED,
            results,
            nodeResults,
            totalCredits,
            durationMs: Date.now() - startTime,
            error: failedResult?.error,
          };
        }
      }
    }

    logger.info("Event-driven parallel execution completed", {
      totalWaves: waveNumber,
      completedNodes: completedNodeIds.size,
      failedNodes: failedNodeIds.size,
    });

    // Calculate final status
    const totalDuration = Date.now() - startTime;
    const completedCount = nodeResults.filter((r) => r.status === NODE_RESULT_STATUS.COMPLETED).length;
    const failedCount = nodeResults.filter((r) => r.status === NODE_RESULT_STATUS.FAILED).length;
    const finalStatus = failedCount === 0 ? WORKFLOW_STATUS.COMPLETED : WORKFLOW_STATUS.PARTIAL;

    // Update WorkflowRun with final status
    if (dbRunId) {
      await updateWorkflowRun({
        runId: dbRunId,
        status: finalStatus === WORKFLOW_STATUS.COMPLETED ? "completed" : "partial",
        totalCredits,
      });
    }

    // Settle credits - deduct actual cost from user's balance
    if (payload.userId && totalCredits > 0) {
      await settleWorkflowCredits({
        userId: payload.userId,
        workflowRunId: dbRunId ?? payload.runId ?? "unknown",
        actualCredits: totalCredits,
        estimatedCredits: payload.estimatedCredits,
      });
    } else if (!payload.userId) {
      logger.warn("No userId provided, skipping credit settlement", {
        workflowId: payload.workflowId,
        totalCredits,
      });
    }

    // Update final progress metadata
    await metadata.set("progress", {
      current: nodesToExecuteCount,
      total: nodesToExecuteCount,
      percentage: 100,
      currentNode: null,
      status: finalStatus,
      durationMs: totalDuration,
      executionMode,
    });

    logger.info("Workflow execution completed", {
      workflowId: payload.workflowId,
      dbRunId,
      totalDuration,
      completedNodes: completedCount,
      failedNodes: failedCount,
      totalCredits,
    });

    return {
      workflowId: payload.workflowId,
      runId: dbRunId ?? payload.runId,
      status: finalStatus,
      results,
      nodeResults,
      totalCredits,
      durationMs: totalDuration,
    };
  },
});
