import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter } from "@src/lib/trpc/root";
import { createTRPCContext } from "@src/lib/trpc/context";

function handler(req: Request) {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createTRPCContext(),
  });
}

export { handler as GET, handler as POST };
