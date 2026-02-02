/**
 * Query keys for React Query / tRPC.
 * Centralized for consistent cache management.
 */
export const QUERY_KEYS = {
  // Workflows
  workflows: ["workflows"] as const,
  workflow: (id: string) => ["workflow", id] as const,

  // Future: Add more query keys as needed
  // user: ["user"] as const,
  // credits: ["credits"] as const,
  // assets: ["assets"] as const,
} as const;

/**
 * Type helper for query key values.
 */
export type QueryKey = (typeof QUERY_KEYS)[keyof typeof QUERY_KEYS];
