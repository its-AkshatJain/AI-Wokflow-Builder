import { NextRequest } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { db } from "@src/lib/db/client";
import { Prisma } from "@prisma/client";
import {
  apiSuccess,
  unauthorized,
  invalidJson,
  internalError,
} from "@src/lib/api/response";

/**
 * GET /api/workflows - List all workflows for the current user.
 */
export async function GET() {
  try {
    const session = await auth();
    if (!session.userId) {
      return unauthorized();
    }

    const workflows = await db.workflow.findMany({
      where: { OR: [{ ownerId: session.userId }, { ownerId: null }] },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, createdAt: true, updatedAt: true },
    });

    return apiSuccess({
      workflows: workflows.map((w) => ({
        ...w,
        createdAt: w.createdAt.toISOString(),
        updatedAt: w.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    console.error("Error listing workflows:", error);
    return internalError("Failed to list workflows");
  }
}

/**
 * POST /api/workflows - Create a new workflow.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session.userId) {
      return unauthorized();
    }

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

    const created = await db.workflow.create({
      data: {
        name: body.name ?? "untitled",
        ownerId: session.userId,
        nodes: (body.nodes ?? []) as Prisma.InputJsonValue,
        edges: (body.edges ?? []) as Prisma.InputJsonValue,
        viewport: (body.viewport ?? { x: 0, y: 0, zoom: 1 }) as Prisma.InputJsonValue,
        schemaVer: body.schemaVer ?? 1,
      },
    });

    return apiSuccess(
      {
        workflow: {
          id: created.id,
          name: created.name,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      },
      201
    );
  } catch (error) {
    console.error("Error creating workflow:", error);
    return internalError("Failed to create workflow");
  }
}
