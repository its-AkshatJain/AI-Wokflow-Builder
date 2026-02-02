import { z } from "zod";
import { Mic } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Sync Lipsync Node Config
 * Sync lips in video to match audio using fal.ai Sync Lipsync.
 */
export const lipsyncNodeConfig = defineNodeConfig({
  // Identity
  type: "lipsync",
  version: 1,

  // Palette metadata
  title: "Lipsync",
  subtitle: "Sync Lipsync via fal.ai",
  category: "transform",
  icon: Mic,
  color: "rose",

  // Ports
  ports: [
    {
      id: "in:video:video",
      dir: "in",
      valueType: "video",
      label: "Video",
      description: "Video with face to lipsync",
      required: true,
    },
    {
      id: "in:audio:audio",
      dir: "in",
      valueType: "audio",
      label: "Audio",
      description: "Audio to sync lips to",
      required: true,
    },
    {
      id: "out:video",
      dir: "out",
      valueType: "video",
      label: "Video",
      description: "Lipsynced video URL",
    },
  ],

  // Controls - kept minimal
  controls: [],

  // Schemas
  inputSchema: z.object({
    videoUrl: z.string().url("Video URL is required"),
    audioUrl: z.string().url("Audio URL is required"),
  }),

  outputSchema: z.object({
    videoUrl: z.string().url(),
  }),

  // Providers (config-driven fallback chain)
  providers: [
    {
      id: "fal-sync-lipsync",
      name: "Sync Lipsync 2.0 (fal.ai)",
      timeout: 300_000, // 5 minutes
      retries: 1,
      priority: 1,
    },
    {
      id: "fal-latent-sync",
      name: "Latent Sync (fal.ai)",
      timeout: 300_000,
      retries: 1,
      priority: 2,
    },
  ],

  // Credits
  creditEstimate: () => 10,

  // Default data
  createDefaultData: () => ({
    label: "Lipsync",
    isLoading: false,
    error: null,
    output: null,
  }),

  // Task ID
  taskId: "node-lipsync",
});

export type LipsyncNodeConfig = typeof lipsyncNodeConfig;
