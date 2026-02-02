import { z } from "zod";
import { Film } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Kling O1 Video Edit Node Config
 * Edit video using AI via fal.ai Kling O1.
 * 
 * Dynamic endpoint selection:
 * - If reference image provided → uses edit endpoint
 * - Otherwise → uses reference endpoint
 */
export const videoEditNodeConfig = defineNodeConfig({
  // Identity
  type: "video-edit",
  version: 1,

  // Palette metadata
  title: "Video Edit",
  subtitle: "Kling O1 via fal.ai",
  category: "transform",
  icon: Film,
  color: "cyan",

  // Ports
  ports: [
    {
      id: "in:video:video",
      dir: "in",
      valueType: "video",
      label: "Video",
      description: "Video to edit (3-10 seconds, 720-2160px)",
      required: true,
    },
    {
      id: "in:text:prompt",
      dir: "in",
      valueType: "text",
      label: "Prompt",
      description: "Instructions for editing the video",
      required: true,
    },
    {
      id: "in:image:reference",
      dir: "in",
      valueType: "image",
      label: "Reference Image",
      description: "Optional: style/appearance reference (switches to edit mode)",
      required: false,
    },
    {
      id: "out:video",
      dir: "out",
      valueType: "video",
      label: "Video",
      description: "Edited video URL",
    },
  ],

  // Controls - kept minimal
  controls: [],

  // Schemas
  inputSchema: z.object({
    videoUrl: z.string().url("Video URL is required"),
    prompt: z.string().min(1, "Prompt is required"),
    referenceImage: z.string().url().optional(),
  }),

  outputSchema: z.object({
    videoUrl: z.string().url(),
    mode: z.enum(["reference", "edit"]).optional(),
  }),

  // Providers (config-driven fallback chain)
  providers: [
    {
      id: "fal-kling-o1",
      name: "Kling O1 (fal.ai)",
      timeout: 600_000, // 10 minutes
      retries: 1,
      priority: 1,
    },
    {
      id: "fal-minimax",
      name: "Minimax (fal.ai)",
      timeout: 600_000,
      retries: 1,
      priority: 2,
    },
  ],

  // Credits
  creditEstimate: () => 15,

  // Default data
  createDefaultData: () => ({
    label: "Video Edit",
    isLoading: false,
    error: null,
    output: null,
  }),

  // Task ID
  taskId: "node-video-edit",
});

export type VideoEditNodeConfig = typeof videoEditNodeConfig;
