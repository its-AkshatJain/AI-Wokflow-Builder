import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { Prisma } from "@prisma/client";
import { db } from "@src/lib/db/client";
import { createTRPCRouter, protectedProcedure } from "@src/lib/trpc/server";

/**
 * Schema for creating a new workflow.
 */
const createWorkflowSchema = z.object({
  name: z.string().min(1).optional(),
  nodes: z.unknown().default([]),
  edges: z.unknown().default([]),
  viewport: z.unknown().default({ x: 0, y: 0, zoom: 1 }),
  schemaVer: z.number().int().positive().optional(),
});

/**
 * Schema for updating an existing workflow.
 */
const updateWorkflowSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).optional(),
  nodes: z.unknown().optional(),
  edges: z.unknown().optional(),
  viewport: z.unknown().optional(),
  schemaVer: z.number().int().positive().optional(),
});

/**
 * Workflow router - CRUD operations for workflows.
 */
export const workflowRouter = createTRPCRouter({
  /**
   * List all workflows for the current user.
   */
  list: protectedProcedure.query(async ({ ctx }) => {
    const workflows = await db.workflow.findMany({
      where: { OR: [{ ownerId: ctx.userId }, { ownerId: null }] },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, createdAt: true, updatedAt: true },
    });

    return workflows.map((w) => ({
      ...w,
      createdAt: w.createdAt.toISOString(),
      updatedAt: w.updatedAt.toISOString(),
    }));
  }),

  /**
   * Get a single workflow by ID.
   */
  get: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const workflow = await db.workflow.findUnique({
        where: { id: input.id },
      });

      if (!workflow) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Workflow not found" });
      }

      if (workflow.ownerId && workflow.ownerId !== ctx.userId) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Workflow not found" });
      }

      return {
        ...workflow,
        createdAt: workflow.createdAt.toISOString(),
        updatedAt: workflow.updatedAt.toISOString(),
      };
    }),

  /**
   * Create a new workflow.
   */
  create: protectedProcedure
    .input(createWorkflowSchema)
    .mutation(async ({ ctx, input }) => {
      const created = await db.workflow.create({
        data: {
          name: input.name ?? "untitled",
          ownerId: ctx.userId,
          nodes: input.nodes as Prisma.InputJsonValue,
          edges: input.edges as Prisma.InputJsonValue,
          viewport: input.viewport as Prisma.InputJsonValue,
          schemaVer: input.schemaVer ?? 1,
        },
      });

      return { id: created.id };
    }),

  /**
   * Update an existing workflow.
   */
  update: protectedProcedure
    .input(updateWorkflowSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...patch } = input;

      try {
        const updated = await db.workflow.update({
          where: { id },
          data: {
            // Claim ownership on first write if record was created before auth
            ...(patch.name || patch.nodes !== undefined || patch.edges !== undefined || patch.viewport !== undefined
              ? { ownerId: ctx.userId }
              : {}),
            ...(patch.name ? { name: patch.name } : {}),
            ...(patch.nodes !== undefined ? { nodes: patch.nodes as Prisma.InputJsonValue } : {}),
            ...(patch.edges !== undefined ? { edges: patch.edges as Prisma.InputJsonValue } : {}),
            ...(patch.viewport !== undefined ? { viewport: patch.viewport as Prisma.InputJsonValue } : {}),
            ...(patch.schemaVer !== undefined ? { schemaVer: patch.schemaVer } : {}),
          },
        });

        return {
          ok: true,
          id: updated.id,
          updatedAt: updated.updatedAt.toISOString(),
        };
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Workflow not found" });
        }
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to update workflow" });
      }
    }),

  /**
   * Delete a workflow.
   */
  delete: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      try {
        const workflow = await db.workflow.findUnique({
          where: { id: input.id },
        });

        if (!workflow) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Workflow not found" });
        }

        if (workflow.ownerId && workflow.ownerId !== ctx.userId) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Workflow not found" });
        }

        await db.workflow.delete({ where: { id: input.id } });

        return { ok: true };
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Workflow not found" });
        }
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to delete workflow" });
      }
    }),
});
