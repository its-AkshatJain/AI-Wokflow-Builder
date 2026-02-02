import { z } from "zod";
import type { LucideIcon } from "lucide-react";

/**
 * Port value types supported by the workflow system.
 */
export type PortValueType = "text" | "image" | "video" | "audio" | "json";

/**
 * Port direction.
 */
export type PortDirection = "in" | "out";

/**
 * A single input or output connector definition.
 */
export type PortDef = {
  /** Unique port ID, e.g. "in:text:prompt", "out:video" */
  id: string;
  /** Port direction */
  dir: PortDirection;
  /** Data type this port accepts/emits */
  valueType: PortValueType;
  /** Display label */
  label: string;
  /** Optional description for tooltip */
  description?: string;
  /** Whether this input is required (default: true for inputs) */
  required?: boolean;
  /** Can multiple edges connect to this port? */
  acceptsMultiple?: boolean;
  /** Hide when advanced section is collapsed */
  advanced?: boolean;
  /** 
   * Explicit schema key for this port (used by orchestrator to map inputs).
   * If not specified, defaults to type-based mapping (e.g., video -> videoUrl).
   * Use this for array inputs (e.g., "videoUrls") or custom mappings.
   */
  schemaKey?: string;
};

/**
 * Select option for dropdown controls.
 */
export type SelectOption = {
  value: string;
  label: string;
};

/**
 * Base control properties shared by all control types.
 */
type BaseControlDef = {
  /** Unique key for this control (maps to node data) */
  key: string;
  /** Display label */
  label: string;
  /** Optional description shown in the UI beside the label */
  description?: string;
  /** Hide when advanced section is collapsed */
  advanced?: boolean;
  /** If defined, this control can also receive input via a port */
  connectable?: Omit<PortDef, "dir"> & { dir?: "in" };
};

/**
 * Select dropdown control.
 */
export type SelectControlDef = BaseControlDef & {
  type: "select";
  options: SelectOption[];
  defaultValue: string;
};

/**
 * Number input control.
 */
export type NumberControlDef = BaseControlDef & {
  type: "number";
  min?: number;
  max?: number;
  step?: number;
  defaultValue: number;
};

/**
 * Text input control.
 */
export type TextControlDef = BaseControlDef & {
  type: "text";
  placeholder?: string;
  defaultValue: string;
};

/**
 * Textarea control.
 */
export type TextareaControlDef = BaseControlDef & {
  type: "textarea";
  rows?: number;
  placeholder?: string;
  defaultValue: string;
};

/**
 * File upload control.
 * Stores the resulting URL into `key` (e.g. `imageUrl`, `audioUrl`, `videoUrl`) via Transloadit.
 */
export type FileUploadControlDef = BaseControlDef & {
  type: "fileUpload";
  /** Accept attribute for file input */
  accept?: string;
  /** Media type for preview rendering */
  mediaType: "image" | "audio" | "video";
};

/**
 * Toggle/checkbox control.
 */
export type ToggleControlDef = BaseControlDef & {
  type: "toggle";
  defaultValue: boolean;
};

/**
 * Slider control.
 */
export type SliderControlDef = BaseControlDef & {
  type: "slider";
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
};

/**
 * Union of all control definition types.
 */
export type ControlDef =
  | SelectControlDef
  | NumberControlDef
  | TextControlDef
  | TextareaControlDef
  | FileUploadControlDef
  | ToggleControlDef
  | SliderControlDef;

/**
 * Provider definition for external API nodes with fallback support.
 */
export type ProviderDef = {
  /** Unique provider ID, e.g. "openrouter", "seedream" */
  id: string;
  /** Display name */
  name: string;
  /** Request timeout in milliseconds */
  timeout: number;
  /** Number of retries on failure */
  retries: number;
  /** Priority order (lower = try first) */
  priority?: number;
};

/**
 * Node category for organizing in palette.
 */
export type NodeCategory = "source" | "transform" | "output" | "media";

/**
 * Node color theme.
 */
export type NodeColor =
  | "sky"
  | "fuchsia"
  | "emerald"
  | "amber"
  | "rose"
  | "violet"
  | "cyan"
  | "slate"
  | "orange"
  | "lime";

/**
 * The master config for one node type.
 * This is the single source of truth for UI, validation, and execution.
 */
export type NodeConfig<
  TType extends string = string,
  TInput extends z.ZodTypeAny = z.ZodTypeAny,
  TOutput extends z.ZodTypeAny = z.ZodTypeAny,
> = {
  // ─────────────────────────────────────────────────────────────────
  // Identity
  // ─────────────────────────────────────────────────────────────────
  /** Unique node type identifier */
  type: TType;
  /** Schema version (bump when breaking changes occur) */
  version: number;

  // ─────────────────────────────────────────────────────────────────
  // Palette Metadata
  // ─────────────────────────────────────────────────────────────────
  /** Display title */
  title: string;
  /** Short description shown in palette */
  subtitle: string;
  /** Category for grouping in palette */
  category: NodeCategory;
  /** Lucide icon component */
  icon: LucideIcon;
  /** Color theme for node header/accents */
  color: NodeColor;

  // ─────────────────────────────────────────────────────────────────
  // Ports (Connectors)
  // ─────────────────────────────────────────────────────────────────
  /** Input and output port definitions */
  ports: PortDef[];

  // ─────────────────────────────────────────────────────────────────
  // UI Controls
  // ─────────────────────────────────────────────────────────────────
  /** Controls rendered inside the node */
  controls: ControlDef[];

  // ─────────────────────────────────────────────────────────────────
  // Validation Schemas
  // ─────────────────────────────────────────────────────────────────
  /** Zod schema for validating node input at execution time */
  inputSchema: TInput;
  /** Zod schema for validating node output at execution time */
  outputSchema: TOutput;

  // ─────────────────────────────────────────────────────────────────
  // Providers (for external API nodes)
  // ─────────────────────────────────────────────────────────────────
  /** Provider definitions with fallback order */
  providers?: ProviderDef[];

  // ─────────────────────────────────────────────────────────────────
  // Credits
  // ─────────────────────────────────────────────────────────────────
  /** Estimate credits needed based on config */
  creditEstimate: (config: Record<string, unknown>) => number;

  // ─────────────────────────────────────────────────────────────────
  // Data Factory
  // ─────────────────────────────────────────────────────────────────
  /** Create default node data when adding to canvas */
  createDefaultData: () => Record<string, unknown>;

  // ─────────────────────────────────────────────────────────────────
  // Trigger.dev Integration
  // ─────────────────────────────────────────────────────────────────
  /** Task ID matching the Trigger.dev task file */
  taskId: string;
};

/**
 * Helper type to extract the node type string from a config.
 */
export type NodeTypeFromConfig<T extends NodeConfig> = T["type"];

/**
 * Helper to create a type-safe node config.
 */
export function defineNodeConfig<
  TType extends string,
  TInput extends z.ZodTypeAny,
  TOutput extends z.ZodTypeAny,
>(config: NodeConfig<TType, TInput, TOutput>): NodeConfig<TType, TInput, TOutput> {
  return config;
}
