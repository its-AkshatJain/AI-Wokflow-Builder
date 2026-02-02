import { NextRequest } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@src/lib/db/client";
import { Prisma } from "@prisma/client";
import {
  apiSuccess,
  unauthorized,
  notFound,
  invalidJson,
  internalError,
} from "@src/lib/api/response";

type RouteParams = {
  params: Promise<{ id: string }>;
};

/**
 * GET /api/workflows/[id] - Get a single workflow.
 */
export async function GET(_req: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session.userId) {
      return unauthorized();
    }

    const { id } = await params;

    const workflow = await db.workflow.findUnique({
      where: { id },
    });

    if (!workflow) {
      return notFound("Workflow not found");
    }

    if (workflow.ownerId && workflow.ownerId !== session.userId) {
      return notFound("Workflow not found");
    }

    return apiSuccess({
      workflow: {
        ...workflow,
        createdAt: workflow.createdAt.toISOString(),
        updatedAt: workflow.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Error fetching workflow:", error);
    return internalError("Failed to fetch workflow");
  }
}

/**
 * PUT /api/workflows/[id] - Update a workflow.
 */
export async function PUT(req: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session.userId) {
      return unauthorized();
    }

    const { id } = await params;

    // Parse request body with error handling
    let body: {
      name?: string;
      nodes?: unknown;
      edges?: unknown;
      viewport?: unknown;
      schemaVer?: number;
    };
    try {
      body = await req.json();
    } catch {
      return invalidJson();
    }

    // Check ownership before update (same pattern as GET/DELETE)
    const existing = await db.workflow.findUnique({
      where: { id },
      select: { ownerId: true },
    });

    if (!existing) {
      return notFound("Workflow not found");
    }

    // Allow update if: user owns it OR workflow is unowned (first claim)
    if (existing.ownerId && existing.ownerId !== session.userId) {
      return notFound("Workflow not found");
    }

    const updated = await db.workflow.update({
      where: { id },
      data: {
        // Claim ownership on first write if needed
        ...(!existing.ownerId ? { ownerId: session.userId } : {}),
        ...(body.name ? { name: body.name } : {}),
        ...(body.nodes !== undefined ? { nodes: body.nodes as Prisma.InputJsonValue } : {}),
        ...(body.edges !== undefined ? { edges: body.edges as Prisma.InputJsonValue } : {}),
        ...(body.viewport !== undefined ? { viewport: body.viewport as Prisma.InputJsonValue } : {}),
        ...(body.schemaVer !== undefined ? { schemaVer: body.schemaVer } : {}),
      },
    });

    return apiSuccess({
      id: updated.id,
      updatedAt: updated.updatedAt.toISOString(),
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return notFound("Workflow not found");
    }
    console.error("Error updating workflow:", error);
    return internalError("Failed to update workflow");
  }
}

/**
 * DELETE /api/workflows/[id] - Delete a workflow.
 */
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    if (!session.userId) {
      return unauthorized();
    }

    const { id } = await params;

    const workflow = await db.workflow.findUnique({
      where: { id },
    });

    if (!workflow) {
      return notFound("Workflow not found");
    }

    if (workflow.ownerId && workflow.ownerId !== session.userId) {
      return notFound("Workflow not found");
    }

    await db.workflow.delete({ where: { id } });

    return apiSuccess({ deleted: true });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return notFound("Workflow not found");
    }
    console.error("Error deleting workflow:", error);
    return internalError("Failed to delete workflow");
  }
}
