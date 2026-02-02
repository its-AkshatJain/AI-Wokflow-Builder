import { z } from "zod";
import { AudioLines } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * ElevenLabs V3 Text-to-Speech Node Config
 * Generate speech audio from text using fal.ai ElevenLabs V3 endpoint.
 */
export const ttsNodeConfig = defineNodeConfig({
  // Identity
  type: "tts",
  version: 1,

  // Palette metadata
  title: "Text to Speech",
  subtitle: "ElevenLabs V3 via fal.ai",
  category: "transform",
  icon: AudioLines,
  color: "amber",

  // Ports
  ports: [
    {
      id: "in:text:text",
      dir: "in",
      valueType: "text",
      label: "Text",
      description: "Text to convert to speech",
      required: true,
    },
    {
      id: "out:audio",
      dir: "out",
      valueType: "audio",
      label: "Audio",
      description: "Generated audio URL",
    },
  ],

  // Controls - kept minimal
  controls: [],

  // Schemas
  inputSchema: z.object({
    text: z.string().min(1, "Text is required"),
  }),

  outputSchema: z.object({
    audioUrl: z.string().url(),
  }),

  // Providers (config-driven fallback chain)
  providers: [
    {
      id: "fal-elevenlabs-v3",
      name: "ElevenLabs V3 (fal.ai)",
      timeout: 60_000,
      retries: 1,
      priority: 1,
    },
    {
      id: "fal-f5-tts",
      name: "F5-TTS (fal.ai)",
      timeout: 60_000,
      retries: 1,
      priority: 2,
    },
  ],

  // Credits
  creditEstimate: () => 2,

  // Default data
  createDefaultData: () => ({
    label: "Text to Speech",
    isLoading: false,
    error: null,
    output: null,
  }),

  // Task ID
  taskId: "node-tts",
});

export type TtsNodeConfig = typeof ttsNodeConfig;
