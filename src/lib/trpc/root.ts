import { createTRPCRouter } from "@src/lib/trpc/server";
import { workflowRouter } from "@src/lib/trpc/routers/workflow";

/**
 * Root tRPC router - combines all sub-routers.
 */
export const appRouter = createTRPCRouter({
  workflow: workflowRouter,
});

/**
 * Type definition for the complete API.
 * Used for type-safe client calls.
 */
export type AppRouter = typeof appRouter;
