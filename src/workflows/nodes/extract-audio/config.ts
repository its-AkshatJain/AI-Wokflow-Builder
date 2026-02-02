import { z } from "zod";
import { AudioWaveform } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Extract Audio from Video Node Config (FFmpeg)
 * Extract audio track from a video file.
 */
export const extractAudioNodeConfig = defineNodeConfig({
  // Identity
  type: "extract-audio",
  version: 1,

  // Palette metadata
  title: "Extract Audio",
  subtitle: "Extract audio track from video",
  category: "media",
  icon: AudioWaveform,
  color: "sky",

  // Ports
  ports: [
    {
      id: "in:video:video",
      dir: "in",
      valueType: "video",
      label: "Video",
      description: "Video to extract audio from",
      required: true,
    },
    {
      id: "out:audio",
      dir: "out",
      valueType: "audio",
      label: "Audio",
      description: "Extracted audio URL",
    },
  ],

  // Controls
  controls: [
    {
      type: "select",
      key: "format",
      label: "Output Format",
      options: [
        { value: "mp3", label: "MP3" },
        { value: "wav", label: "WAV" },
        { value: "aac", label: "AAC" },
        { value: "flac", label: "FLAC" },
      ],
      defaultValue: "mp3",
    },
    {
      type: "select",
      key: "bitrate",
      label: "Bitrate",
      options: [
        { value: "128k", label: "128 kbps" },
        { value: "192k", label: "192 kbps" },
        { value: "256k", label: "256 kbps" },
        { value: "320k", label: "320 kbps" },
      ],
      defaultValue: "192k",
      advanced: true,
    },
    {
      type: "toggle",
      key: "normalize",
      label: "Normalize Volume",
      defaultValue: false,
      advanced: true,
    },
  ],

  // Schemas
  inputSchema: z.object({
    videoUrl: z.string().url("Video URL is required"),
    format: z.enum(["mp3", "wav", "aac", "flac"]),
    bitrate: z.enum(["128k", "192k", "256k", "320k"]),
    normalize: z.boolean(),
  }),

  outputSchema: z.object({
    audioUrl: z.string().url(),
    format: z.string(),
    duration: z.number().optional(),
  }),

  // No external providers - runs locally
  providers: undefined,

  // Credits
  creditEstimate: () => 1,

  // Default data
  createDefaultData: () => ({
    label: "Extract Audio",
    format: "mp3",
    bitrate: "192k",
    normalize: false,
    isLoading: false,
    error: null,
    output: null,
  }),

  // Task ID
  taskId: "node-extract-audio",
});

export type ExtractAudioNodeConfig = typeof extractAudioNodeConfig;
