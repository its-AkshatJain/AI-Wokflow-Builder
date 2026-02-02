import { z } from "zod";
import { Layers } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Merge Multiple Videos Node Config (FFmpeg)
 * Concatenate multiple videos into one.
 */
export const mergeVideosNodeConfig = defineNodeConfig({
  // Identity
  type: "merge-videos",
  version: 1,

  // Palette metadata
  title: "Merge Videos",
  subtitle: "Concatenate multiple videos",
  category: "media",
  icon: Layers,
  color: "lime",

  // Ports
  ports: [
    {
      id: "in:video:videos",
      dir: "in",
      valueType: "video",
      label: "Videos",
      description: "Videos to concatenate (connect multiple)",
      required: true,
      acceptsMultiple: true,
      schemaKey: "videoUrls", // Explicit mapping to input schema
    },
    {
      id: "out:video",
      dir: "out",
      valueType: "video",
      label: "Video",
      description: "Merged video URL",
    },
  ],

  // Controls
  controls: [
    {
      type: "select",
      key: "transition",
      label: "Transition",
      options: [
        { value: "none", label: "None (Cut)" },
        { value: "fade", label: "Fade" },
        { value: "dissolve", label: "Dissolve" },
        { value: "wipe", label: "Wipe" },
      ],
      defaultValue: "none",
    },
    {
      type: "number",
      key: "transitionDuration",
      label: "Transition Duration",
      description: "Duration of transition in seconds",
      min: 0,
      max: 5,
      step: 0.1,
      defaultValue: 0.5,
      advanced: true,
    },
    {
      type: "toggle",
      key: "normalizeAudio",
      label: "Normalize Audio",
      defaultValue: true,
      advanced: true,
    },
  ],

  // Schemas
  inputSchema: z.object({
    videoUrls: z.array(z.string().url()).min(1, "At least one video is required"),
    transition: z.enum(["none", "fade", "dissolve", "wipe"]),
    transitionDuration: z.number().min(0).max(5),
    normalizeAudio: z.boolean(),
  }),

  outputSchema: z.object({
    videoUrl: z.string().url(),
    duration: z.number(),
    segmentCount: z.number(),
  }),

  // No external providers - runs locally
  providers: undefined,

  // Credits
  creditEstimate: (config) => {
    // 1 credit per video segment
    const urls = config.videoUrls as string[] | undefined;
    return urls?.length ?? 2;
  },

  // Default data
  createDefaultData: () => ({
    label: "Merge Videos",
    transition: "none",
    transitionDuration: 0.5,
    normalizeAudio: true,
    isLoading: false,
    error: null,
    output: null,
  }),

  // Task ID
  taskId: "node-merge-videos",
});

export type MergeVideosNodeConfig = typeof mergeVideosNodeConfig;
