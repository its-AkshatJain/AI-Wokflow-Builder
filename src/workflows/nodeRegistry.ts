import { z } from "zod";

export type PortType = "text" | "image" | "json";
export type PortDirection = "input" | "output";

export type PortDefinition = {
  id: string;
  label: string;
  type: PortType;
  direction: PortDirection;
};

export type NodeDefinition = {
  type: string;
  label: string;
  description?: string;
  input: z.ZodTypeAny;
  output: z.ZodTypeAny;
  ports: PortDefinition[];
  defaultConfig?: Record<string, unknown>;
};

export const PORT_TYPES = ["text", "image", "json"] as const;

// Minimal "non-negotiable" set for the builder:
// - enough types to demonstrate type-safe edges (text↔text, image↔image)
// - schemas can be expanded later without changing the builder contract
const NODES: NodeDefinition[] = [
  {
    type: "text.input",
    label: "Text Input",
    description: "Start node that provides text.",
    input: z.object({}),
    output: z.object({ text: z.string().min(1) }),
    ports: [
      { id: "out:text", label: "text", type: "text", direction: "output" },
    ],
  },
  {
    type: "image.input",
    label: "Image Input",
    description: "Start node that provides an image reference.",
    input: z.object({}),
    output: z.object({ image: z.string().min(1) }),
    ports: [
      { id: "out:image", label: "image", type: "image", direction: "output" },
    ],
  },
  {
    type: "text.prompt",
    label: "Prompt",
    description: "Transforms text into a prompt (text → text).",
    input: z.object({ text: z.string().min(1) }),
    output: z.object({ prompt: z.string().min(1) }),
    ports: [
      { id: "in:text", label: "text", type: "text", direction: "input" },
      { id: "out:text", label: "text", type: "text", direction: "output" },
    ],
    defaultConfig: { template: "{{text}}" },
  },
  {
    type: "image.generate",
    label: "Image Gen",
    description: "Generates an image from text (text → image).",
    input: z.object({ text: z.string().min(1) }),
    output: z.object({ image: z.string().min(1) }),
    ports: [
      { id: "in:text", label: "text", type: "text", direction: "input" },
      { id: "out:image", label: "image", type: "image", direction: "output" },
    ],
    defaultConfig: { model: "fal" },
  },
  {
    type: "text.output",
    label: "Text Output",
    description: "End node that consumes text.",
    input: z.object({ text: z.string().min(1) }),
    output: z.object({}),
    ports: [{ id: "in:text", label: "text", type: "text", direction: "input" }],
  },
  {
    type: "image.output",
    label: "Image Output",
    description: "End node that consumes an image reference.",
    input: z.object({ image: z.string().min(1) }),
    output: z.object({}),
    ports: [
      { id: "in:image", label: "image", type: "image", direction: "input" },
    ],
  },
];

export const NODE_REGISTRY = Object.freeze(
  Object.fromEntries(NODES.map((n) => [n.type, n] as const)),
);

export type NodeType = keyof typeof NODE_REGISTRY;

export function getNodeDefinition(type: string): NodeDefinition | undefined {
  return (NODE_REGISTRY as Record<string, NodeDefinition | undefined>)[type];
}

export function listNodeDefinitions(): NodeDefinition[] {
  return NODES;
}

export function getPort(def: NodeDefinition, portId: string) {
  return def.ports.find((p) => p.id === portId);
}

