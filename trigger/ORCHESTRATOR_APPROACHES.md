# Workflow Orchestrator Parallel Execution Approaches

This document contains two different approaches for parallel execution in the workflow orchestrator.
The **current active approach** in `orchestrator.ts` is the **Event-Driven Polling** approach.

---

## Approach 1: Batch `triggerByTaskAndWait` (Simpler, but waits for entire batch)

**Pros:**
- Simpler code
- Uses Trigger.dev's native batch API
- No polling overhead

**Cons:**
- Waits for ALL tasks in a batch to complete before starting dependent nodes
- A fast task's dependents wait for slow tasks in the same batch

**When to use:**
- When all tasks in a wave have similar execution times
- When simplicity is preferred over optimal parallelism

### Code Snippet (Wave Execution Section)

Replace the task node processing section (after source nodes) with:

```typescript
// 2. Process task nodes using batch.triggerByTaskAndWait for TRUE parallel execution
if (taskNodes.length > 0) {
  // Update progress
  await metadata.set("progress", {
    current: executedCount,
    total: nodesToExecute,
    percentage: Math.round((executedCount / nodesToExecute) * 100),
    currentNode: taskNodes.map((n) => n.id).join(", "),
    currentNodeType: "parallel-batch",
    status: WORKFLOW_STATUS.RUNNING,
    wave: waveNumber,
    parallelCount: taskNodes.length,
  });

  // Prepare batch items
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const batchItems: Array<{ task: any; payload: any }> = [];
  const nodeRunIds: Record<string, string | undefined> = {};
  const nodeStartTimes: Record<string, number> = {};
  const nodeMap: Record<string, typeof taskNodes[0]> = {};

  for (const node of taskNodes) {
    const nodeType = node.type ?? "unknown";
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
      continue;
    }

    // Gather inputs
    const inputs = gatherNodeInputs(node, edges as Edge[], results);
    nodeStartTimes[node.id] = Date.now();
    nodeMap[node.id] = node;

    // Mark as running
    await metadata.set(`nodeStatuses.${node.id}`, WORKFLOW_STATUS.RUNNING);

    // Create NodeRun record
    if (dbRunId) {
      try {
        nodeRunIds[node.id] = await createNodeRun({
          runId: dbRunId,
          nodeId: node.id,
          nodeType,
          inputs,
        });
      } catch {
        // Continue without DB tracking
      }
    }

    // Validate required inputs
    const missingInputs = validateRequiredInputs(nodeType, inputs, edges as Edge[], node.id);
    if (missingInputs.length > 0) {
      const errorMessage = `Missing required inputs: ${missingInputs.join(", ")}`;
      await metadata.set(`nodeStatuses.${node.id}`, NODE_RESULT_STATUS.FAILED);

      if (nodeRunIds[node.id]) {
        await updateNodeRun({
          nodeRunId: nodeRunIds[node.id]!,
          status: "failed",
          error: errorMessage,
          durationMs: Date.now() - nodeStartTimes[node.id],
        });
      }

      nodeResults.push({
        nodeId: node.id,
        nodeType,
        status: NODE_RESULT_STATUS.FAILED,
        error: errorMessage,
        durationMs: Date.now() - nodeStartTimes[node.id],
      });
      failedNodeIds.add(node.id);
      executedCount++;
      continue;
    }

    // Add to batch
    batchItems.push({
      task: nodeTask,
      payload: {
        nodeId: node.id,
        nodeType,
        inputs,
        config: node.data,
      },
    });

    logger.info(`Queued for parallel batch: ${node.id}`, {
      nodeId: node.id,
      nodeType,
      taskId: nodeTask.id,
    });
  }

  // Execute batch if we have items
  if (batchItems.length > 0) {
    logger.info(`Executing ${batchItems.length} tasks in PARALLEL via batch.triggerByTaskAndWait`, {
      taskIds: batchItems.map((b) => b.task.id),
      waveNumber,
    });

    try {
      // Use batch.triggerByTaskAndWait for TRUE parallel execution
      // This properly supports waiting on multiple tasks simultaneously
      const { runs: batchRuns } = await batch.triggerByTaskAndWait(batchItems);

      // Process batch results - runs are in the SAME ORDER as batchItems
      for (let i = 0; i < batchRuns.length; i++) {
        const run = batchRuns[i];
        const batchItem = batchItems[i];

        // Get nodeId from original payload (not from run result)
        const nodeId = batchItem.payload.nodeId as string;
        const node = nodeMap[nodeId];
        if (!node) continue;

        const nodeType = node.type ?? "unknown";
        const durationMs = Date.now() - (nodeStartTimes[nodeId] ?? Date.now());

        if (run.ok) {
          const output = run.output as Record<string, unknown> | undefined;
          const creditsUsed = (output?.creditsUsed as number) ?? 0;
          const providerAttempts = (output?.providerAttempts as ProviderAttemptResult[]) ?? [];

          results[nodeId] = output;
          totalCredits += creditsUsed;

          await metadata.set(`nodeStatuses.${nodeId}`, NODE_RESULT_STATUS.COMPLETED);

          if (nodeRunIds[nodeId]) {
            await updateNodeRun({
              nodeRunId: nodeRunIds[nodeId]!,
              status: "completed",
              outputs: output,
              creditsUsed,
              durationMs,
            });
            if (providerAttempts.length > 0) {
              await recordProviderAttempts({ nodeRunId: nodeRunIds[nodeId]!, attempts: providerAttempts });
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

          logger.info(`Node completed (parallel): ${nodeId}`, {
            nodeId,
            durationMs,
            creditsUsed,
          });
        } else {
          const errorMessage = String(run.error ?? "Unknown error");

          await metadata.set(`nodeStatuses.${nodeId}`, NODE_RESULT_STATUS.FAILED);

          if (nodeRunIds[nodeId]) {
            await updateNodeRun({
              nodeRunId: nodeRunIds[nodeId]!,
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

          logger.error(`Node failed (parallel): ${nodeId}`, {
            nodeId,
            error: errorMessage,
          });
        }

        executedCount++;
      }
    } catch (batchError) {
      // If batch API fails entirely, fall back to sequential execution
      const errorMessage = batchError instanceof Error ? batchError.message : String(batchError);
      logger.warn(`Batch execution failed, falling back to sequential: ${errorMessage}`);

      // Execute remaining nodes sequentially
      for (const item of batchItems) {
        const nodeId = item.payload.nodeId as string;
        const node = nodeMap[nodeId];
        if (!node || completedNodeIds.has(nodeId) || failedNodeIds.has(nodeId)) continue;

        const result = await executeNode(node);
        nodeResults.push(result);

        if (result.status === NODE_RESULT_STATUS.COMPLETED) {
          completedNodeIds.add(result.nodeId);
          totalCredits += result.creditsUsed ?? 0;
        } else if (result.status === NODE_RESULT_STATUS.FAILED) {
          failedNodeIds.add(result.nodeId);
        } else {
          completedNodeIds.add(result.nodeId);
        }

        executedCount++;
      }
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
```

---

## Approach 2: Event-Driven Fire-and-Poll (CURRENT - Optimal parallelism)

**Pros:**
- Nodes start immediately when their specific dependencies complete
- Don't wait for unrelated slow tasks
- Optimal parallelism for complex DAGs

**Cons:**
- More complex code
- Polling overhead (1 API call per running task per second)
- Burns some compute during polling

**When to use:**
- When tasks have varying execution times
- When optimal parallelism is critical
- For AI workflows where some tasks are much slower than others

### Code Snippet (Wave Execution Section)

Replace the task node processing section (after source nodes) with:

```typescript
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
        total: nodesToExecute,
        percentage: Math.round((executedCount / nodesToExecute) * 100),
        currentNode: Array.from(runningTasks.keys()).join(", "),
        currentNodeType: "parallel-event-driven",
        status: WORKFLOW_STATUS.RUNNING,
        wave: waveNumber,
        runningCount: runningTasks.size,
      });
    }

    // If still have running tasks, wait briefly before next check
    if (runningTasks.size > 0) {
      // Brief pause before next check cycle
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
```

---

## Comparison

| Feature | Batch Approach | Fire-and-Poll Approach |
|---------|---------------|------------------------|
| Code Complexity | Simpler | More Complex |
| Parallelism | All tasks in wave run parallel | All tasks run parallel + new tasks start immediately |
| Dependency Handling | Waits for entire batch | Starts new tasks as deps complete |
| API Overhead | 1 batch call per wave | N retrieve calls per second |
| Best For | Similar task durations | Varying task durations |
| Current Status | **BACKUP** | **ACTIVE** |

---

## How to Switch

### To use Batch approach:
1. Copy the "Approach 1" code snippet
2. Replace the task node processing section in `orchestrator.ts` (lines ~565-888)
3. Change final log message to "Parallel batch execution completed"

### To use Fire-and-Poll approach (CURRENT):
1. Copy the "Approach 2" code snippet  
2. Replace the task node processing section in `orchestrator.ts` (lines ~565-888)
3. Change final log message to "Event-driven parallel execution completed"
