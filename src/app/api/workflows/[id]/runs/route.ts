import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@src/lib/db/client";

/**
 * GET /api/workflows/[id]/runs
 * List workflow runs with pagination
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { status: "error", error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { id: workflowId } = await params;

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

    // Parse pagination params
    const url = new URL(request.url);
    const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "20"), 100);
    const cursor = url.searchParams.get("cursor") ?? undefined;

    // Get total count for proper run numbering (only on initial load)
    const totalCount = cursor 
      ? undefined 
      : await db.workflowRun.count({ where: { workflowId } });

    // Fetch runs - explicitly select fields including new scope fields
    const runs = await db.workflowRun.findMany({
      where: { workflowId },
      orderBy: { startedAt: "desc" },
      take: limit + 1, // +1 to check if there's more
      cursor: cursor ? { id: cursor } : undefined,
      skip: cursor ? 1 : 0, // Skip cursor item
      select: {
        id: true,
        status: true,
        triggerScope: true,
        triggerNodeIds: true,
        startedAt: true,
        completedAt: true,
        totalCredits: true,
        _count: {
          select: { nodeRuns: true },
        },
      },
    });

    // Check if there's more
    const hasMore = runs.length > limit;
    const items = hasMore ? runs.slice(0, -1) : runs;
    const nextCursor = hasMore ? items[items.length - 1]?.id : undefined;

    return NextResponse.json({
      status: "success",
      data: {
        runs: items.map((run) => ({
          id: run.id,
          status: run.status,
          triggerScope: run.triggerScope,
          triggerNodeIds: run.triggerNodeIds as string[],
          startedAt: run.startedAt.toISOString(),
          completedAt: run.completedAt?.toISOString() ?? null,
          totalCredits: run.totalCredits,
          nodeCount: run._count.nodeRuns,
        })),
        pagination: {
          hasMore,
          nextCursor,
          totalCount, // Only included on initial load
        },
      },
    });
  } catch (error) {
    console.error("[GET /api/workflows/[id]/runs] Error:", error);
    return NextResponse.json(
      { status: "error", error: "Failed to fetch workflow runs" },
      { status: 500 }
    );
  }
}
