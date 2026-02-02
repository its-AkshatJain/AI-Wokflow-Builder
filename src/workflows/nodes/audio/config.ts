import { z } from "zod";
import { Music } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Audio source node config.
 * Uploads an audio file via Transloadit and outputs `audioUrl`.
 */
export const audioNodeConfig = defineNodeConfig({
  type: "audio",
  version: 1,

  title: "Audio",
  subtitle: "Upload an audio file (source).",
  category: "source",
  icon: Music,
  color: "amber",

  ports: [
    {
      id: "out:audio",
      dir: "out",
      valueType: "audio",
      label: "Audio",
      description: "Audio URL output",
    },
  ],

  controls: [
    {
      type: "fileUpload",
      key: "audioUrl",
      label: "Upload audio",
      description: "Supports MP3, WAV, OGG, M4A, AAC",
      accept: "audio/*",
      mediaType: "audio",
    },
  ],

  inputSchema: z.object({
    audioUrl: z.string().url("Audio URL is required"),
  }),

  outputSchema: z.object({
    audioUrl: z.string().url(),
    fileName: z.string().optional(),
  }),

  providers: undefined,

  creditEstimate: () => 0,

  createDefaultData: () => ({
    label: "Audio",
    audioUrl: "",
    fileName: "",
    isUploading: false,
    uploadError: null,
    transloaditAssemblyId: "",
    transloaditFileId: "",
  }),

  taskId: "source-audio",
});

export type AudioNodeConfig = typeof audioNodeConfig;
