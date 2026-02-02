import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import type { TRPCContext } from "./context";

/**
 * Initialize tRPC with context and superjson transformer.
 */
const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
});

/**
 * Create a tRPC router.
 */
export const createTRPCRouter = t.router;

/**
 * Public procedure - no authentication required.
 */
export const publicProcedure = t.procedure;

/**
 * Middleware that enforces authentication.
 */
const enforceAuth = t.middleware(({ ctx, next }) => {
  if (!ctx.userId) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({
    ctx: {
      ...ctx,
      // Narrow the type to non-null
      userId: ctx.userId,
    },
  });
});

/**
 * Protected procedure - requires authenticated user.
 */
export const protectedProcedure = t.procedure.use(enforceAuth);
