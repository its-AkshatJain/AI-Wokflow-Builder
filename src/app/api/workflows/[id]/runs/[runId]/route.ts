import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@src/lib/db/client";

/**
 * GET /api/workflows/[id]/runs/[runId]
 * Get detailed workflow run with all node runs and provider attempts
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; runId: string }> }
) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { status: "error", error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { id: workflowId, runId } = await params;

    // Verify workflow ownership
    const workflow = await db.workflow.findUnique({
      where: { id: workflowId },
      select: { ownerId: true },
    });

    if (!workflow) {
      return NextResponse.json(
        { status: "error", error: "Workflow not found" },
        { status: 404 }
      );
    }

    if (workflow.ownerId && workflow.ownerId !== userId) {
      return NextResponse.json(
        { status: "error", error: "Forbidden" },
        { status: 403 }
      );
    }

    // Fetch run with all details
    const run = await db.workflowRun.findUnique({
      where: { id: runId },
      include: {
        nodeRuns: {
          include: {
            attempts: {
              orderBy: { createdAt: "asc" },
            },
          },
          orderBy: { startedAt: "asc" },
        },
      },
    });

    if (!run) {
      return NextResponse.json(
        { status: "error", error: "Run not found" },
        { status: 404 }
      );
    }

    // Verify run belongs to workflow
    if (run.workflowId !== workflowId) {
      return NextResponse.json(
        { status: "error", error: "Run not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      status: "success",
      data: {
        id: run.id,
        workflowId: run.workflowId,
        status: run.status,
        triggerScope: run.triggerScope,
        triggerNodeIds: run.triggerNodeIds as string[],
        triggerId: run.triggerId,
        startedAt: run.startedAt.toISOString(),
        completedAt: run.completedAt?.toISOString() ?? null,
        totalCredits: run.totalCredits,
        durationMs: run.completedAt
          ? run.completedAt.getTime() - run.startedAt.getTime()
          : null,
        nodeRuns: run.nodeRuns.map((nodeRun) => ({
          id: nodeRun.id,
          nodeId: nodeRun.nodeId,
          nodeType: nodeRun.nodeType,
          status: nodeRun.status,
          inputs: nodeRun.inputs,
          outputs: nodeRun.outputs,
          error: nodeRun.error,
          creditsUsed: nodeRun.creditsUsed,
          startedAt: nodeRun.startedAt.toISOString(),
          completedAt: nodeRun.completedAt?.toISOString() ?? null,
          durationMs: nodeRun.durationMs,
          providerAttempts: nodeRun.attempts.map((attempt) => ({
            id: attempt.id,
            providerId: attempt.providerId,
            providerName: attempt.providerName,
            success: attempt.success,
            error: attempt.error,
            durationMs: attempt.durationMs,
          })),
        })),
      },
    });
  } catch (error) {
    console.error("[GET /api/workflows/[id]/runs/[runId]] Error:", error);
    return NextResponse.json(
      { status: "error", error: "Failed to fetch workflow run" },
      { status: 500 }
    );
  }
}
