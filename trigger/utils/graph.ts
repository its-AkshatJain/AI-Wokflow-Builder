import type { Edge, Node } from "reactflow";
import { getNodeConfigSafe } from "../../src/workflows/nodes/registry";

/**
 * Perform topological sort on workflow nodes.
 * Returns nodes in execution order (dependencies before dependents).
 */
export function topologicalSort<T>(nodes: Node<T>[], edges: Edge[]): Node<T>[] {
  // Build adjacency list and in-degree map
  const adjacency = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  // Initialize
  for (const node of nodes) {
    adjacency.set(node.id, []);
    inDegree.set(node.id, 0);
  }

  // Build graph
  for (const edge of edges) {
    const neighbors = adjacency.get(edge.source);
    if (neighbors) {
      neighbors.push(edge.target);
    }
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  // Find all nodes with no incoming edges (sources)
  const queue: string[] = [];
  for (const [nodeId, degree] of inDegree) {
    if (degree === 0) {
      queue.push(nodeId);
    }
  }

  // Process queue
  const sorted: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    sorted.push(current);

    for (const neighbor of adjacency.get(current) ?? []) {
      const newDegree = (inDegree.get(neighbor) ?? 0) - 1;
      inDegree.set(neighbor, newDegree);
      if (newDegree === 0) {
        queue.push(neighbor);
      }
    }
  }

  // Check for cycles
  if (sorted.length !== nodes.length) {
    const missingIds = nodes.filter((n) => !sorted.includes(n.id)).map((n) => n.id);
    throw new Error(
      `Workflow contains a cycle - cannot determine execution order. ` +
      `Nodes in cycle: ${missingIds.join(", ")}`
    );
  }

  // Map sorted IDs back to nodes (filter out any orphaned edge references)
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  return sorted
    .map((id) => nodeMap.get(id))
    .filter((node): node is Node<T> => node !== undefined);
}

/**
 * Map port value types to their common data key names.
 * This helps extract the right value from source node outputs.
 */
const PORT_TYPE_TO_DATA_KEY: Record<string, string[]> = {
  image: ["imageUrl", "image", "url"],
  video: ["videoUrl", "video", "url"],
  audio: ["audioUrl", "audio", "url"],
  text: ["text", "content", "value"],
  json: ["data", "json", "value"],
  number: ["value", "number", "result"],
  boolean: ["value", "boolean", "result"],
  // "ctrl" type - for control inputs, use the key directly
  ctrl: ["value", "result"],
};

/**
 * Extract a value from an object based on port type.
 * Tries common key names for the given type.
 */
function extractValueByType(
  obj: Record<string, unknown>,
  portType: string
): unknown {
  const keys = PORT_TYPE_TO_DATA_KEY[portType] ?? ["value", "output"];
  for (const key of keys) {
    if (obj[key] !== undefined) {
      return obj[key];
    }
  }
  // Fallback: return the whole object
  return obj;
}

/**
 * Default type-to-schema-key mappings.
 * Used when port doesn't have an explicit schemaKey defined.
 */
const DEFAULT_TYPE_TO_SCHEMA_KEY: Record<string, string> = {
  image: "imageUrl",
  video: "videoUrl",
  audio: "audioUrl",
  text: "text",
  json: "data",
};

/**
 * Get port configuration from the registry.
 * Returns the port definition if found, undefined otherwise.
 */
function getPortConfig(nodeType: string, portId: string) {
  const nodeConfig = getNodeConfigSafe(nodeType);
  if (!nodeConfig) return undefined;
  return nodeConfig.ports.find((p) => p.id === portId);
}

/**
 * Get the expected schema key for an input port.
 * 
 * Priority order:
 * 1. Explicit schemaKey from port config (highest priority)
 * 2. Port key from port ID (e.g., "in:text:prompt" → "prompt")
 * 3. Default type-based mapping (e.g., "image" → "imageUrl")
 * 
 * @param portId - Full port ID (e.g., "in:text:prompt", "in:image:image")
 * @param portConfig - Port configuration from registry
 */
function getSchemaKey(portId: string, portConfig?: { schemaKey?: string }): string {
  // 1. Use explicit schemaKey if defined in port config (most reliable)
  if (portConfig?.schemaKey) {
    return portConfig.schemaKey;
  }

  // Parse port ID: "in:type:key" or "in:type"
  const parts = portId.split(":");
  const portType = parts[1] ?? "text";
  const portKey = parts[2]; // May be undefined

  // 2. Use port key if it's different from the type (indicates custom naming)
  // e.g., "in:text:prompt" → "prompt", "in:image:startFrame" → "startFrame"
  if (portKey && portKey !== portType) {
    return portKey;
  }

  // 3. Fallback to default type-based mapping
  // e.g., "in:image:image" or "in:image" → "imageUrl"
  return DEFAULT_TYPE_TO_SCHEMA_KEY[portType] ?? portType;
}

/**
 * Coerce a value to the expected type for a control input.
 * This handles text → number conversion when connecting Text nodes to numeric controls.
 */
function coerceControlValue(value: unknown, controlKey: string, nodeType: string): unknown {
  // Get the node config to find the control definition
  const nodeConfig = getNodeConfigSafe(nodeType);
  if (!nodeConfig) return value;

  // Find the control definition
  const control = nodeConfig.controls.find((c) => c.key === controlKey);
  if (!control) return value;

  // Coerce based on control type
  switch (control.type) {
    case "number":
    case "slider": {
      // Convert string to number
      if (typeof value === "string") {
        const trimmed = value.trim();
        const num = Number(trimmed);
        if (!Number.isNaN(num)) {
          // Apply min/max constraints if defined
          let result = num;
          if ("min" in control && typeof control.min === "number") {
            result = Math.max(control.min, result);
          }
          if ("max" in control && typeof control.max === "number") {
            result = Math.min(control.max, result);
          }
          return result;
        }
        // If not a valid number, return the default value
        return control.defaultValue;
      }
      return value;
    }
    case "toggle": {
      // Convert string to boolean
      if (typeof value === "string") {
        const lower = value.toLowerCase().trim();
        return lower === "true" || lower === "1" || lower === "yes" || lower === "on";
      }
      return Boolean(value);
    }
    case "select": {
      // For selects, just pass through the string value
      // Validation will happen at the node level
      return value;
    }
    default:
      return value;
  }
}

/**
 * Gather inputs for a node from completed node results.
 * Maps edge connections to input values using port configurations.
 * 
 * This is production-grade and scales to 1000+ nodes because:
 * - Uses explicit schemaKey from port config (no string guessing)
 * - Uses acceptsMultiple from port config to determine array inputs
 * - Falls back to sensible defaults for unconfigured ports
 * - Coerces types for control inputs (e.g., text → number)
 */
export function gatherNodeInputs(
  node: Node<Record<string, unknown>>,
  edges: Edge[],
  results: Record<string, unknown>
): Record<string, unknown> {
  const inputs: Record<string, unknown> = {};
  const nodeType = node.type ?? "";

  // Get all edges targeting this node
  const incomingEdges = edges.filter((e) => e.target === node.id);

  // Track which ports accept multiple connections
  const arrayInputKeys = new Set<string>();

  for (const edge of incomingEdges) {
    const sourceResult = results[edge.source];
    if (sourceResult === undefined) {
      continue;
    }

    // Parse the target handle to get port info
    // Handle format: "in:type:key" -> type="text", key="xPercent"
    const targetHandle = edge.targetHandle ?? "";
    const targetParts = targetHandle.split(":");
    const targetKey = targetParts[2] ?? "";

    // Get port config from registry (contains schemaKey and acceptsMultiple)
    const portConfig = getPortConfig(nodeType, targetHandle);
    
    // Get the schema key for this input
    // Uses: 1) explicit schemaKey, 2) port key from ID, 3) type-based default
    const inputKey = getSchemaKey(targetHandle, portConfig);

    // Track if this port accepts multiple connections
    if (portConfig?.acceptsMultiple) {
      arrayInputKeys.add(inputKey);
    }

    // Parse the source handle
    const sourceHandle = edge.sourceHandle ?? "";
    const sourceParts = sourceHandle.split(":");
    const sourceType = sourceParts.length >= 2 ? sourceParts[1] : "text";

    // Extract value from source result
    let value: unknown;
    if (typeof sourceResult === "object" && sourceResult !== null) {
      const resultObj = sourceResult as Record<string, unknown>;
      // Try to get value based on source port type
      value = extractValueByType(resultObj, sourceType);
    } else {
      value = sourceResult;
    }

    // Coerce value for control inputs (e.g., text → number)
    // Check if this key corresponds to a control in the node config
    if (targetKey) {
      value = coerceControlValue(value, targetKey, nodeType);
    }

    // Handle multiple connections to same input (for acceptsMultiple ports)
    if (inputs[inputKey] !== undefined) {
      // Convert to array if not already
      if (!Array.isArray(inputs[inputKey])) {
        inputs[inputKey] = [inputs[inputKey]];
      }
      (inputs[inputKey] as unknown[]).push(value);
    } else if (arrayInputKeys.has(inputKey)) {
      // For acceptsMultiple ports, always store as array even with single connection
      inputs[inputKey] = [value];
    } else {
      inputs[inputKey] = value;
    }
  }

  // Merge with node's configured data (settings take precedence for non-connected inputs)
  const nodeData = node.data ?? {};
  for (const [key, value] of Object.entries(nodeData)) {
    if (inputs[key] === undefined && key !== "label" && key !== "isLoading" && key !== "error" && key !== "output") {
      inputs[key] = value;
    }
  }

  return inputs;
}

/**
 * Validate that all required inputs are present for a node.
 * Returns an array of missing required input names, or empty array if all present.
 */
export function validateRequiredInputs(
  nodeType: string,
  inputs: Record<string, unknown>,
  edges: Edge[],
  nodeId: string
): string[] {
  const nodeConfig = getNodeConfigSafe(nodeType);
  if (!nodeConfig) return []; // Can't validate unknown node types

  const missingInputs: string[] = [];

  // Get all edges targeting this node
  const incomingEdges = edges.filter((e) => e.target === nodeId);
  const connectedPortIds = new Set(incomingEdges.map((e) => e.targetHandle ?? ""));

  // Check each required input port
  for (const port of nodeConfig.ports) {
    if (port.dir !== "in" || !port.required) continue;

    // Get the schema key for this port
    const schemaKey = getSchemaKey(port.id, port);

    // Check if port is connected OR has a value in inputs
    const isConnected = connectedPortIds.has(port.id);
    const hasValue = inputs[schemaKey] !== undefined && inputs[schemaKey] !== null && inputs[schemaKey] !== "";

    if (!isConnected && !hasValue) {
      missingInputs.push(port.label || schemaKey);
    }
  }

  return missingInputs;
}

/**
 * Get nodes that are ready to execute (all dependencies completed, node not already processed).
 * 
 * @param nodes - All nodes in the workflow
 * @param edges - All edges in the workflow
 * @param completedNodeIds - Set of node IDs that have completed successfully
 * @param processedNodeIds - Optional set of node IDs that have been processed (completed OR failed). 
 *                           If not provided, defaults to completedNodeIds.
 */
export function getReadyNodes<T>(
  nodes: Node<T>[],
  edges: Edge[],
  completedNodeIds: Set<string>,
  processedNodeIds?: Set<string>
): Node<T>[] {
  // Use processedNodeIds if provided, otherwise use completedNodeIds
  const alreadyProcessed = processedNodeIds ?? completedNodeIds;

  return nodes.filter((node) => {
    // Skip already processed nodes (completed OR failed)
    if (alreadyProcessed.has(node.id)) {
      return false;
    }

    // Check if all dependencies are completed (not just processed - dependencies must succeed)
    const dependencies = edges
      .filter((e) => e.target === node.id)
      .map((e) => e.source);

    return dependencies.every((depId) => completedNodeIds.has(depId));
  });
}

/**
 * Get upstream subgraph for a target node.
 * Returns only the target node and all nodes that feed into it (recursively).
 * This is used for single-node execution to avoid running the entire workflow.
 */
export function getUpstreamSubgraph<T>(
  nodes: Node<T>[],
  edges: Edge[],
  targetNodeId: string
): { nodes: Node<T>[]; edges: Edge[] } {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const includedNodeIds = new Set<string>();

  // BFS to find all upstream nodes
  const queue: string[] = [targetNodeId];
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    if (includedNodeIds.has(currentId)) continue;

    const node = nodeMap.get(currentId);
    if (!node) continue;

    includedNodeIds.add(currentId);

    // Find all nodes that feed into this node
    const upstreamEdges = edges.filter((e) => e.target === currentId);
    for (const edge of upstreamEdges) {
      if (!includedNodeIds.has(edge.source)) {
        queue.push(edge.source);
      }
    }
  }

  // Filter nodes and edges to only include the subgraph
  const filteredNodes = nodes.filter((n) => includedNodeIds.has(n.id));
  const filteredEdges = edges.filter(
    (e) => includedNodeIds.has(e.source) && includedNodeIds.has(e.target)
  );

  return { nodes: filteredNodes, edges: filteredEdges };
}
