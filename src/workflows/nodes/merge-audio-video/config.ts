import { z } from "zod";
import { Combine } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Merge Audio with Video Node Config (FFmpeg)
 * Combine an audio track with a video.
 */
export const mergeAudioVideoNodeConfig = defineNodeConfig({
  // Identity
  type: "merge-audio-video",
  version: 1,

  // Palette metadata
  title: "Merge Audio + Video",
  subtitle: "Combine audio track with video",
  category: "media",
  icon: Combine,
  color: "orange",

  // Ports
  ports: [
    {
      id: "in:video:video",
      dir: "in",
      valueType: "video",
      label: "Video",
      description: "Video file",
      required: true,
    },
    {
      id: "in:audio:audio",
      dir: "in",
      valueType: "audio",
      label: "Audio",
      description: "Audio file to merge",
      required: true,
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
      key: "audioMode",
      label: "Audio Mode",
      options: [
        { value: "replace", label: "Replace Original" },
        { value: "mix", label: "Mix with Original" },
      ],
      defaultValue: "replace",
    },
    {
      type: "slider",
      key: "audioVolume",
      label: "Audio Volume",
      description: "Volume of merged audio (1 = 100%)",
      min: 0,
      max: 2,
      step: 0.1,
      defaultValue: 1,
      advanced: true,
    },
    {
      type: "slider",
      key: "originalVolume",
      label: "Original Volume",
      description: "Volume of original audio when mixing",
      min: 0,
      max: 1,
      step: 0.1,
      defaultValue: 0.5,
      advanced: true,
    },
    {
      type: "toggle",
      key: "loop",
      label: "Loop Audio",
      defaultValue: false,
      advanced: true,
    },
  ],

  // Schemas
  inputSchema: z.object({
    videoUrl: z.string().url("Video URL is required"),
    audioUrl: z.string().url("Audio URL is required"),
    audioMode: z.enum(["replace", "mix"]),
    audioVolume: z.number().min(0).max(2),
    originalVolume: z.number().min(0).max(1),
    loop: z.boolean(),
  }),

  outputSchema: z.object({
    videoUrl: z.string().url(),
    duration: z.number().optional(),
  }),

  // No external providers - runs locally
  providers: undefined,

  // Credits
  creditEstimate: () => 2,

  // Default data
  createDefaultData: () => ({
    label: "Merge Audio + Video",
    audioMode: "replace",
    audioVolume: 1,
    originalVolume: 0.5,
    loop: false,
    isLoading: false,
    error: null,
    output: null,
  }),

  // Task ID
  taskId: "node-merge-audio-video",
});

export type MergeAudioVideoNodeConfig = typeof mergeAudioVideoNodeConfig;
