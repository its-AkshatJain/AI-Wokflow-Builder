import { z } from "zod";
import { Type } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Text source node config.
 * Outputs user-provided text.
 */
export const textNodeConfig = defineNodeConfig({
  type: "text",
  version: 1,

  title: "Text",
  subtitle: "Outputs text you type (source).",
  category: "source",
  icon: Type,
  color: "sky",

  ports: [
    {
      id: "out:text",
      dir: "out",
      valueType: "text",
      label: "Text",
      description: "Text output",
    },
  ],

  controls: [
    {
      type: "textarea",
      key: "content",
      label: "Text",
      description: "What you want to pass to downstream nodes",
      rows: 6,
      placeholder: "Type text…",
      defaultValue: "",
    },
  ],

  inputSchema: z.object({
    // Source nodes still validate their “output-ish” fields for orchestration.
    content: z.string().default(""),
  }),

  outputSchema: z.object({
    text: z.string(),
  }),

  providers: undefined,

  creditEstimate: () => 0,

  createDefaultData: () => ({
    label: "Text",
    content: "",
  }),

  // No task – source node, orchestrator reads node.data directly.
  taskId: "source-text",
});

export type TextNodeConfig = typeof textNodeConfig;
