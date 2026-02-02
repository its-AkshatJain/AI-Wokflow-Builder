import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { tasks } from "@trigger.dev/sdk";
import { db } from "@src/lib/db/client";
import type { workflowOrchestrator } from "../../../../../../trigger/orchestrator";

export const dynamic = "force-dynamic";

/**
 * POST /api/workflows/[id]/run
 * Triggers a workflow execution via Trigger.dev.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    // Fetch the workflow
    const workflow = await db.workflow.findUnique({
      where: { id },
    });

    if (!workflow) {
      return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
    }

    // Check ownership
    if (workflow.ownerId && workflow.ownerId !== userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Parse nodes and edges from JSON
    const nodes = workflow.nodes as Array<{
      id: string;
      type: string;
      position: { x: number; y: number };
      data: Record<string, unknown>;
    }>;
    const edges = workflow.edges as Array<{
      id: string;
      source: string;
      target: string;
      sourceHandle?: string | null;
      targetHandle?: string | null;
    }>;

    // Validate workflow has nodes
    if (!nodes || nodes.length === 0) {
      return NextResponse.json(
        { error: "Workflow has no nodes to execute" },
        { status: 400 }
      );
    }

    // Create a workflow run record (if WorkflowRun model exists)
    // const run = await db.workflowRun.create({
    //   data: {
    //     workflowId: id,
    //     status: "pending",
    //   },
    // });

    // Trigger the workflow orchestrator
    const handle = await tasks.trigger<typeof workflowOrchestrator>(
      "workflow-orchestrator",
      {
        workflowId: id,
        // runId: run.id,
        nodes,
        edges,
      }
    );

    // Update run with trigger ID
    // await db.workflowRun.update({
    //   where: { id: run.id },
    //   data: { triggerId: handle.id, status: "running" },
    // });

    return NextResponse.json({
      ok: true,
      triggerId: handle.id,
      // runId: run.id,
      message: "Workflow execution started",
    });
  } catch (error) {
    console.error("Error triggering workflow:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to trigger workflow" },
      { status: 500 }
    );
  }
}

/**
 * GET /api/workflows/[id]/run
 * Gets the status of workflow runs.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    // Fetch the workflow to verify access
    const workflow = await db.workflow.findUnique({
      where: { id },
    });

    if (!workflow) {
      return NextResponse.json({ error: "Workflow not found" }, { status: 404 });
    }

    if (workflow.ownerId && workflow.ownerId !== userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Get workflow runs (when model is available)
    // const runs = await db.workflowRun.findMany({
    //   where: { workflowId: id },
    //   orderBy: { startedAt: "desc" },
    //   take: 10,
    //   include: {
    //     nodeRuns: {
    //       include: {
    //         attempts: true,
    //       },
    //     },
    //   },
    // });

    return NextResponse.json({
      ok: true,
      runs: [], // Placeholder until WorkflowRun model is added
    });
  } catch (error) {
    console.error("Error fetching workflow runs:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to fetch runs" },
      { status: 500 }
    );
  }
}
