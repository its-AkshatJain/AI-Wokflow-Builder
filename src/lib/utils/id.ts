/**
 * Generate a unique node ID with type prefix.
 * Format: {type}-{timestamp}-{random}
 */
export function createNodeId(type: string): string {
  return `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Generate a unique edge ID from connection details.
 * Format: {source}:{sourceHandle}->{target}:{targetHandle}
 */
export function createEdgeId(
  source: string,
  target: string,
  sourceHandle: string,
  targetHandle: string
): string {
  return `${source}:${sourceHandle}->${target}:${targetHandle}`;
}

/**
 * Generate a simple unique ID (for general use).
 */
export function createId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
