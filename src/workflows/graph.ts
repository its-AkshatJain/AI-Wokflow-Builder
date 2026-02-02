import type { Edge, Node } from "reactflow";
import type { WorkflowNodeData } from "@src/stores/workflow-store";
import { getNodeConfigSafe } from "@src/workflows/nodes/registry";

type ParsedHandle =
  | { ok: true; dir: "in" | "out"; type: string; key?: string }
  | { ok: false; reason: string };

function parseHandle(handleId: string): ParsedHandle {
  // Supported formats:
  // - "out:text" (legacy)
  // - "in:text" (legacy)
  // - "in:text:systemPrompt" (keyed)
  // - "out:image:image" (keyed)
  const parts = handleId.split(":");
  if (parts.length < 2) return { ok: false, reason: "Invalid handle id." };

  const dir = parts[0];
  if (dir !== "in" && dir !== "out") return { ok: false, reason: "Invalid handle direction." };

  const type = parts[1];
  if (!type) return { ok: false, reason: "Missing handle type." };

  const key = parts.length > 2 ? parts.slice(2).join(":") : undefined;
  return { ok: true, dir, type, key };
}

function buildAdjacency(edges: Edge[]) {
  const adj = new Map<string, Set<string>>();
  for (const e of edges) {
    if (!e.source || !e.target) continue;
    let set = adj.get(e.source);
    if (!set) {
      set = new Set();
      adj.set(e.source, set);
    }
    set.add(e.target);
  }
  return adj;
}

// Adding edge source -> target creates a cycle if target can already reach source.
export function wouldCreateCycle(edges: Edge[], source: string, target: string) {
  const adj = buildAdjacency(edges);
  const stack = [target];
  const seen = new Set<string>();

  while (stack.length) {
    const cur = stack.pop();
    if (!cur) continue;
    if (cur === source) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);

    const next = adj.get(cur);
    if (!next) continue;
    for (const n of next) stack.push(n);
  }
  return false;
}

export type ConnectionValidationResult =
  | { ok: true }
  | { ok: false; reason: string };

/**
 * Validation result for missing required inputs.
 */
export type MissingInputsResult = {
  nodeId: string;
  nodeType: string;
  nodeLabel: string;
  missingPorts: Array<{
    portId: string;
    portLabel: string;
  }>;
};

/**
 * Default type-to-schema-key mappings.
 * Must match the backend mapping in trigger/utils/graph.ts
 */
const DEFAULT_TYPE_TO_SCHEMA_KEY: Record<string, string> = {
  image: "imageUrl",
  video: "videoUrl",
  audio: "audioUrl",
  text: "text",
  json: "data",
};

/**
 * Get the schema key for a port - must match backend and ConfigDrivenNode logic.
 */
function getPortSchemaKey(port: { id: string; valueType: string; schemaKey?: string }): string {
  // 1. Use explicit schemaKey if defined
  if (port.schemaKey) {
    return port.schemaKey;
  }

  // Parse port ID: "in:type:key" or "out:type"
  const parts = port.id.split(":");
  const portType = parts[1] ?? "text";
  const portKey = parts[2]; // May be undefined

  // 2. Use port key if different from type (indicates custom naming)
  if (portKey && portKey !== portType) {
    return portKey;
  }

  // 3. Default type-based mapping
  return DEFAULT_TYPE_TO_SCHEMA_KEY[portType] ?? portType;
}

/**
 * Check if a node has a value for a given port.
 * Returns true if the node data contains a non-empty value for this port.
 */
function hasValueForPort(
  nodeData: Record<string, unknown>,
  port: { id: string; valueType: string; schemaKey?: string }
): boolean {
  // Helper to check if value is non-empty
  const isNonEmpty = (val: unknown): boolean => {
    if (val === undefined || val === null) return false;
    if (typeof val === "string" && val.trim() === "") return false;
    if (Array.isArray(val) && val.length === 0) return false;
    return true;
  };
  
  // Use the EXACT same key that frontend stores and backend expects
  const schemaKey = getPortSchemaKey(port);
  
  return isNonEmpty(nodeData[schemaKey]);
}

/**
 * Validate that all required input ports have values (connected OR uploaded/entered).
 * Returns an array of nodes with missing required inputs.
 * 
 * @param nodes - All nodes in the workflow
 * @param edges - All edges in the workflow
 * @param targetNodeId - Optional: only validate this specific node
 */
export function validateRequiredInputs(
  nodes: Node<WorkflowNodeData>[],
  edges: Edge[],
  targetNodeId?: string
): MissingInputsResult[] {
  const results: MissingInputsResult[] = [];

  // Build set of connected input handles
  const connectedInputs = new Set<string>();
  for (const edge of edges) {
    if (edge.target && edge.targetHandle) {
      connectedInputs.add(`${edge.target}:${edge.targetHandle}`);
    }
  }

  // Check each node (or just the target node if specified)
  const nodesToCheck = targetNodeId
    ? nodes.filter((n) => n.id === targetNodeId)
    : nodes;

  for (const node of nodesToCheck) {
    const nodeType = node.type ?? "";
    const config = getNodeConfigSafe(nodeType);
    
    if (!config) continue; // Skip unknown node types

    // Find required input ports that have no value
    const missingPorts: MissingInputsResult["missingPorts"] = [];
    const nodeData = (node.data ?? {}) as Record<string, unknown>;
    
    for (const port of config.ports) {
      if (port.dir !== "in") continue;
      if (!port.required) continue;

      const isConnected = connectedInputs.has(`${node.id}:${port.id}`);
      const hasValue = hasValueForPort(nodeData, port as { id: string; valueType: string; schemaKey?: string });
      
      // Only missing if NOT connected AND has no value
      if (!isConnected && !hasValue) {
        missingPorts.push({
          portId: port.id,
          portLabel: port.label,
        });
      }
    }

    if (missingPorts.length > 0) {
      results.push({
        nodeId: node.id,
        nodeType,
        nodeLabel: (node.data as { label?: string })?.label ?? config.title,
        missingPorts,
      });
    }
  }

  return results;
}

/**
 * Format missing inputs validation result into a user-friendly message.
 */
export function formatMissingInputsMessage(results: MissingInputsResult[]): string {
  if (results.length === 0) return "";

  if (results.length === 1) {
    const node = results[0];
    if (node.missingPorts.length === 1) {
      return `Connect a "${node.missingPorts[0].portLabel}" input to the ${node.nodeLabel} node`;
    }
    const portNames = node.missingPorts.map((p) => `"${p.portLabel}"`).join(" and ");
    return `Connect ${portNames} inputs to the ${node.nodeLabel} node`;
  }

  // Multiple nodes with missing inputs
  const nodeCount = results.length;
  const totalMissing = results.reduce((sum, r) => sum + r.missingPorts.length, 0);
  
  return `${nodeCount} nodes have missing connections (${totalMissing} inputs needed)`;
}

export function validateConnection(args: {
  nodes: Node<WorkflowNodeData>[];
  edges: Edge[];
  source?: string | null;
  target?: string | null;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}): ConnectionValidationResult {
  const { nodes, edges, source, target, sourceHandle, targetHandle } = args;

  if (!source || !target) return { ok: false, reason: "Missing source/target." };
  if (!sourceHandle || !targetHandle)
    return { ok: false, reason: "Missing handle ids." };
  if (source === target) return { ok: false, reason: "Self connections disabled." };
  if (wouldCreateCycle(edges, source, target))
    return { ok: false, reason: "This would create a cycle." };

  const sourceNode = nodes.find((n) => n.id === source);
  const targetNode = nodes.find((n) => n.id === target);
  if (!sourceNode || !targetNode)
    return { ok: false, reason: "Node not found." };

  // Handle-level type safety (handle-id encoded).
  // We enforce: output → input AND matching port types.
  const sParsed = parseHandle(sourceHandle);
  const tParsed = parseHandle(targetHandle);
  if (!sParsed.ok) return { ok: false, reason: sParsed.reason };
  if (!tParsed.ok) return { ok: false, reason: tParsed.reason };
  if (sParsed.dir !== "out" || tParsed.dir !== "in")
    return { ok: false, reason: "Direction must be output → input." };
  
  // Type compatibility check - strict type matching
  // Text → Text, Image → Image, etc.
  if (sParsed.type !== tParsed.type)
    return { ok: false, reason: `Type mismatch: ${sParsed.type} → ${tParsed.type}` };

  // Prevent multiple connections into a single input handle unless explicitly allowed.
  // This avoids cases like crop-image receiving `imageUrl` as an array.
  const alreadyConnected = edges.some(
    (e) => e.target === target && String(e.targetHandle ?? "") === targetHandle
  );
  if (alreadyConnected) {
    const targetType = String(targetNode.type ?? "");
    const cfg = getNodeConfigSafe(targetType);
    const port = cfg?.ports.find((p) => p.id === targetHandle);
    const allowMultiple = Boolean(port?.acceptsMultiple);
    if (!allowMultiple) {
      return { ok: false, reason: "This input already has a connection." };
    }
  }

  return { ok: true };
}