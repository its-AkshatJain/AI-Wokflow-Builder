import { z } from "zod";
import { Sparkles } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Valid OpenRouter model IDs for this node (FREE models only).
 * Keep in sync with controls options and schema.
 * Updated Jan 2026 - model IDs change frequently on OpenRouter.
 * 
 * TEXT-ONLY models: arcee-ai/trinity-*, tngtech/tng-r1t-chimera
 * MULTIMODAL models (image support): allenai/molmo-2-8b, nvidia/nemotron-nano-12b-v2-vl
 */
const VALID_MODELS = [
  // Text-only models
  "arcee-ai/trinity-large-preview:free",
  "arcee-ai/trinity-mini:free",
  "tngtech/tng-r1t-chimera:free",
  // Multimodal models (support images)
  "allenai/molmo-2-8b:free",
  "nvidia/nemotron-nano-12b-v2-vl:free",
] as const;

const DEFAULT_MODEL = "arcee-ai/trinity-large-preview:free";

// Models that support image input
const MULTIMODAL_MODELS = [
  "allenai/molmo-2-8b:free",
  "nvidia/nemotron-nano-12b-v2-vl:free",
] as const;

/**
 * OpenRouter LLM Node Config
 * Text generation with multimodal support via OpenRouter API.
 */
export const llmNodeConfig = defineNodeConfig({
  // Identity
  type: "llm",
  version: 1,

  // Palette metadata
  title: "LLM",
  subtitle: "Trinity, Nemotron & more (Free)",
  category: "transform",
  icon: Sparkles,
  color: "emerald",

  // Ports
  ports: [
    {
      id: "in:text:prompt",
      dir: "in",
      valueType: "text",
      label: "Prompt",
      description: "The prompt text to send to the LLM",
      required: true,
    },
    {
      id: "in:text:system",
      dir: "in",
      valueType: "text",
      label: "System",
      description: "System prompt to set context",
      required: false,
      advanced: true,
    },
    {
      id: "in:image:images",
      dir: "in",
      valueType: "image",
      label: "Images",
      description: "Images for multimodal models",
      required: false,
      acceptsMultiple: true,
    },
    {
      id: "out:text",
      dir: "out",
      valueType: "text",
      label: "Response",
      description: "Generated text response",
    },
  ],

  // Controls
  controls: [
    {
      type: "select",
      key: "model",
      label: "Model",
      options: [
        // Text-only models
        { value: "arcee-ai/trinity-large-preview:free", label: "Trinity Large 400B (Text)" },
        { value: "arcee-ai/trinity-mini:free", label: "Trinity Mini 26B (Text)" },
        { value: "tngtech/tng-r1t-chimera:free", label: "TNG R1T Chimera (Text)" },
        // Multimodal models - use these if sending images
        { value: "allenai/molmo-2-8b:free", label: "Molmo2 8B (Vision)" },
        { value: "nvidia/nemotron-nano-12b-v2-vl:free", label: "Nemotron VL 12B (Vision)" },
      ],
      defaultValue: DEFAULT_MODEL,
    },
  ],

  // Schemas
  inputSchema: z.object({
    prompt: z.string().min(1, "Prompt is required"),
    system: z.string().optional(),
    images: z.array(z.string().url()).optional(),
    model: z.enum(VALID_MODELS).catch(DEFAULT_MODEL),
    temperature: z.number().min(0).max(2).default(0.7),
    maxTokens: z.number().int().positive().default(4096),
  }),

  outputSchema: z.object({
    text: z.string(),
    usage: z
      .object({
        promptTokens: z.number(),
        completionTokens: z.number(),
        totalTokens: z.number(),
      })
      .optional(),
  }),

  // Providers (config-driven fallback chain)
  providers: [
    {
      id: "openrouter",
      name: "OpenRouter",
      timeout: 120_000,
      retries: 2,
      priority: 1,
    },
    {
      id: "gemini",
      name: "Google Gemini",
      timeout: 60_000,
      retries: 1,
      priority: 2,
    },
  ],

  // Credits (all free models cost 0 credits)
  creditEstimate: () => {
    return 0; // Free models
  },

  // Default data
  createDefaultData: () => ({
    label: "LLM",
    model: DEFAULT_MODEL,
    isLoading: false,
    error: null,
    output: null,
  }),

  // Task ID
  taskId: "node-llm",
});

export type LlmNodeConfig = typeof llmNodeConfig;
