import { auth } from "@clerk/nextjs/server";

/**
 * Context available to all tRPC procedures.
 */
export type TRPCContext = {
  userId: string | null;
  sessionId: string | null;
  orgId: string | null;
};

/**
 * Creates the tRPC context from the current request.
 * Called for each tRPC request.
 */
export async function createTRPCContext(): Promise<TRPCContext> {
  const session = await auth();
  return {
    userId: session.userId ?? null,
    sessionId: session.sessionId ?? null,
    orgId: session.orgId ?? null,
  };
}
