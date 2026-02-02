import { z } from "zod";
import { ImageIcon } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Seedream 4.5 Image Generation Node Config
 * Generate or edit images using fal.ai Seedream 4.5 API.
 * 
 * Dynamic endpoint selection:
 * - If reference image provided → uses image edit endpoint
 * - Otherwise → uses text-to-image endpoint
 */
export const imageGenNodeConfig = defineNodeConfig({
  // Identity
  type: "image-gen",
  version: 1,

  // Palette metadata
  title: "Image Gen",
  subtitle: "Seedream 4.5 via fal.ai",
  category: "transform",
  icon: ImageIcon,
  color: "fuchsia",

  // Ports
  ports: [
    {
      id: "in:text:prompt",
      dir: "in",
      valueType: "text",
      label: "Prompt",
      description: "Text description of the image to generate or edit instruction",
      required: true,
    },
    {
      id: "in:image:reference",
      dir: "in",
      valueType: "image",
      label: "Reference Image",
      description: "Optional: provide image to edit (switches to edit mode)",
      required: false,
    },
    {
      id: "out:image",
      dir: "out",
      valueType: "image",
      label: "Image",
      description: "Generated or edited image URL",
    },
  ],

  // Controls - kept minimal
  controls: [],

  // Schemas
  inputSchema: z.object({
    prompt: z.string().min(1, "Prompt is required"),
    referenceImage: z.string().url().optional(),
  }),

  outputSchema: z.object({
    imageUrl: z.string().url(),
    mode: z.enum(["text-to-image", "image-edit"]).optional(),
  }),

  // Providers (config-driven fallback chain)
  providers: [
    {
      id: "fal-seedream",
      name: "Seedream 4.5 (fal.ai)",
      timeout: 120_000,
      retries: 1,
      priority: 1,
    },
    {
      id: "fal-flux",
      name: "Flux Schnell (fal.ai)",
      timeout: 60_000,
      retries: 1,
      priority: 2,
    },
  ],

  // Credits
  creditEstimate: () => 5,

  // Default data
  createDefaultData: () => ({
    label: "Image Gen",
    isLoading: false,
    error: null,
    output: null,
  }),

  // Task ID
  taskId: "node-image-gen",
});

export type ImageGenNodeConfig = typeof imageGenNodeConfig;
