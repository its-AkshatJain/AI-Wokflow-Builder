import { z } from "zod";
import { Video } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Video source node config.
 * Uploads a video file via Transloadit and outputs `videoUrl`.
 */
export const videoNodeConfig = defineNodeConfig({
  type: "video",
  version: 1,

  title: "Video",
  subtitle: "Upload a video file (source).",
  category: "source",
  icon: Video,
  color: "violet",

  ports: [
    {
      id: "out:video",
      dir: "out",
      valueType: "video",
      label: "Video",
      description: "Video URL output",
    },
  ],

  controls: [
    {
      type: "fileUpload",
      key: "videoUrl",
      label: "Upload video",
      description: "Supports MP4, MOV, WebM, M4V, GIF",
      accept: "video/*",
      mediaType: "video",
    },
  ],

  inputSchema: z.object({
    videoUrl: z.string().url("Video URL is required"),
  }),

  outputSchema: z.object({
    videoUrl: z.string().url(),
    fileName: z.string().optional(),
  }),

  providers: undefined,

  creditEstimate: () => 0,

  createDefaultData: () => ({
    label: "Video",
    videoUrl: "",
    fileName: "",
    isUploading: false,
    uploadError: null,
    transloaditAssemblyId: "",
    transloaditFileId: "",
  }),

  taskId: "source-video",
});

export type VideoNodeConfig = typeof videoNodeConfig;
