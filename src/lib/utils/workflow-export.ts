import { z } from "zod";
import { NODE_TYPES, isRegisteredNodeType } from "@src/workflows/nodes/registry";

/**
 * Current workflow export schema version.
 * Increment when making breaking changes to the export format.
 */
export const CURRENT_SCHEMA_VERSION = 1;

/**
 * Zod schema for a React Flow viewport.
 */
export const ViewportSchema = z.object({
  x: z.number(),
  y: z.number(),
  zoom: z.number().min(0.1).max(10),
});

/**
 * Zod schema for a React Flow node position.
 */
export const PositionSchema = z.object({
  x: z.number(),
  y: z.number(),
});

/**
 * Zod schema for a workflow node.
 * Allows additional data properties since node data varies by type.
 */
export const NodeSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  position: PositionSchema,
  data: z.record(z.string(), z.unknown()),
  // Optional properties that React Flow uses
  width: z.number().optional(),
  height: z.number().optional(),
  selected: z.boolean().optional(),
  dragging: z.boolean().optional(),
  positionAbsolute: PositionSchema.optional(),
  measured: z.object({
    width: z.number().optional(),
    height: z.number().optional(),
  }).optional(),
});

/**
 * Zod schema for a workflow edge.
 */
export const EdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().nullish(),
  targetHandle: z.string().nullish(),
  type: z.string().optional(),
  // Additional optional properties
  animated: z.boolean().optional(),
  selected: z.boolean().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Zod schema for workflow export v1.
 */
export const WorkflowExportV1Schema = z.object({
  schemaVersion: z.literal(1).optional().default(1),
  nodes: z.array(NodeSchema),
  edges: z.array(EdgeSchema),
  viewport: ViewportSchema.optional(),
});

export type WorkflowExportV1 = z.infer<typeof WorkflowExportV1Schema>;

/**
 * Validation result for workflow import.
 */
export type ImportValidationResult = {
  valid: boolean;
  errors: string[];
  warnings: string[];
  data?: WorkflowExportV1;
};

/**
 * Validate a workflow export structure.
 * Returns parsed data if valid, or errors if not.
 */
export function validateWorkflowExport(data: unknown): ImportValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Parse with Zod schema
  const parseResult = WorkflowExportV1Schema.safeParse(data);

  if (!parseResult.success) {
    for (const issue of parseResult.error.issues) {
      errors.push(`${issue.path.join(".")}: ${issue.message}`);
    }
    return { valid: false, errors, warnings };
  }

  const workflow = parseResult.data;

  // Validate node types against registry
  const unknownNodeTypes: string[] = [];
  for (const node of workflow.nodes) {
    if (!isRegisteredNodeType(node.type)) {
      unknownNodeTypes.push(node.type);
    }
  }

  if (unknownNodeTypes.length > 0) {
    const unique = [...new Set(unknownNodeTypes)];
    errors.push(`Unknown node type(s): ${unique.join(", ")}. Valid types: ${NODE_TYPES.join(", ")}`);
  }

  // Validate edge connections - check that source and target nodes exist
  const nodeIds = new Set(workflow.nodes.map((n) => n.id));
  const danglingEdges: string[] = [];

  for (const edge of workflow.edges) {
    if (!nodeIds.has(edge.source)) {
      danglingEdges.push(`Edge "${edge.id}" references non-existent source node "${edge.source}"`);
    }
    if (!nodeIds.has(edge.target)) {
      danglingEdges.push(`Edge "${edge.id}" references non-existent target node "${edge.target}"`);
    }
  }

  if (danglingEdges.length > 0) {
    for (const err of danglingEdges) {
      errors.push(err);
    }
  }

  // Check for duplicate node IDs
  const seenIds = new Set<string>();
  const duplicateIds: string[] = [];
  for (const node of workflow.nodes) {
    if (seenIds.has(node.id)) {
      duplicateIds.push(node.id);
    }
    seenIds.add(node.id);
  }

  if (duplicateIds.length > 0) {
    errors.push(`Duplicate node ID(s): ${duplicateIds.join(", ")}`);
  }

  // Warnings for potential issues (non-blocking)
  if (!workflow.viewport) {
    warnings.push("No viewport specified, using default");
  }

  // Check schema version for potential migrations
  const inputSchemaVersion = (data as { schemaVersion?: number }).schemaVersion;
  if (inputSchemaVersion && inputSchemaVersion > CURRENT_SCHEMA_VERSION) {
    warnings.push(
      `Workflow was created with a newer schema version (${inputSchemaVersion}). ` +
      `Some features may not work correctly.`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    data: errors.length === 0 ? workflow : undefined,
  };
}

/**
 * Migrate a workflow export to the current schema version.
 * Currently a no-op since we only have v1, but this is where
 * we would add migration logic for future versions.
 */
export function migrateWorkflowExport(
  data: WorkflowExportV1,
  fromVersion: number
): WorkflowExportV1 {
  // Currently we only have v1, so no migration needed
  if (fromVersion === 1) {
    return data;
  }

  // Future migration logic would go here
  // e.g., if (fromVersion === 1 && CURRENT_SCHEMA_VERSION >= 2) {
  //   // migrate v1 -> v2
  // }

  return data;
}

/**
 * Create an export object from workflow state.
 */
export function createWorkflowExport(
  nodes: WorkflowExportV1["nodes"],
  edges: WorkflowExportV1["edges"],
  viewport: WorkflowExportV1["viewport"]
): WorkflowExportV1 {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    nodes,
    edges,
    viewport,
  };
}
