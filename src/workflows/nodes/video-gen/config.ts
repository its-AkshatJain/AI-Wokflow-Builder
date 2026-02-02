import { z } from "zod";
import { Video } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Seedance 1.5 Video Generation Node Config
 * Generate video with audio from text prompt and optional start frame via fal.ai.
 * 
 * Dynamic endpoint selection:
 * - If start frame image provided → uses image-to-video endpoint
 * - Otherwise → uses text-to-video endpoint
 */
export const videoGenNodeConfig = defineNodeConfig({
  // Identity
  type: "video-gen",
  version: 1,

  // Palette metadata
  title: "Video Gen",
  subtitle: "Seedance 1.5 Pro via fal.ai",
  category: "transform",
  icon: Video,
  color: "violet",

  // Ports
  ports: [
    {
      id: "in:text:prompt",
      dir: "in",
      valueType: "text",
      label: "Prompt",
      description: "Text description of the video to generate",
      required: true,
    },
    {
      id: "in:image:startFrame",
      dir: "in",
      valueType: "image",
      label: "Start Frame",
      description: "Optional: provide an image to animate (switches to image-to-video mode)",
      required: false,
    },
    {
      id: "out:video",
      dir: "out",
      valueType: "video",
      label: "Video",
      description: "Generated video with audio",
    },
  ],

  // Controls - kept minimal
  controls: [],

  // Schemas
  inputSchema: z.object({
    prompt: z.string().min(1, "Prompt is required"),
    startFrame: z.string().url().optional(),
  }),

  outputSchema: z.object({
    videoUrl: z.string().url(),
    mode: z.enum(["text-to-video", "image-to-video"]).optional(),
  }),

  // Providers (config-driven fallback chain)
  providers: [
    {
      id: "fal-seedance",
      name: "Seedance 1.5 Pro (fal.ai)",
      timeout: 300_000,
      retries: 1,
      priority: 1,
    },
    {
      id: "fal-kling",
      name: "Kling Video 1.6 (fal.ai)",
      timeout: 300_000,
      retries: 1,
      priority: 2,
    },
  ],

  // Credits
  creditEstimate: () => 10,

  // Default data
  createDefaultData: () => ({
    label: "Video Gen",
    isLoading: false,
    error: null,
    output: null,
  }),

  // Task ID
  taskId: "node-video-gen",
});

export type VideoGenNodeConfig = typeof videoGenNodeConfig;
