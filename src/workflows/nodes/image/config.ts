import { z } from "zod";
import { FileImage } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Image source node config.
 * Uploads an image via Transloadit and outputs `imageUrl`.
 */
export const imageNodeConfig = defineNodeConfig({
  type: "image",
  version: 1,

  title: "Image",
  subtitle: "Upload an image (source).",
  category: "source",
  icon: FileImage,
  color: "fuchsia",

  ports: [
    {
      id: "out:image",
      dir: "out",
      valueType: "image",
      label: "Image",
      description: "Image URL output",
    },
  ],

  controls: [
    {
      type: "fileUpload",
      key: "imageUrl",
      label: "Upload image",
      description: "Uploads to Transloadit and stores the URL",
      accept: "image/*",
      mediaType: "image",
    },
  ],

  inputSchema: z.object({
    imageUrl: z.string().url("Image URL is required"),
  }),

  outputSchema: z.object({
    imageUrl: z.string().url(),
    fileName: z.string().optional(),
  }),

  providers: undefined,

  creditEstimate: () => 0,

  createDefaultData: () => ({
    label: "Image",
    imageUrl: "",
    imageFileName: "",
    isUploading: false,
    uploadError: null,
    transloaditAssemblyId: "",
    transloaditFileId: "",
  }),

  taskId: "source-image",
});

export type ImageNodeConfig = typeof imageNodeConfig;
