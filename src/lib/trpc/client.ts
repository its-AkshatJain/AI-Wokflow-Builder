"use client";

import { createTRPCReact } from "@trpc/react-query";
import type { AppRouter } from "@src/lib/trpc/root";

/**
 * tRPC React client hooks.
 * Usage: trpc.workflow.list.useQuery()
 */
export const trpc = createTRPCReact<AppRouter>();
