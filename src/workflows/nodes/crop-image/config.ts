import { z } from "zod";
import { Crop } from "lucide-react";
import { defineNodeConfig } from "@src/workflows/nodes/types";

/**
 * Crop Image Node Config (FFmpeg)
 * Crop an image using percentage-based positioning.
 * 
 * Supported formats: jpg, jpeg, png, webp, gif, avif
 */
export const cropImageNodeConfig = defineNodeConfig({
  // Identity
  type: "crop-image",
  version: 1,

  // Palette metadata
  title: "Crop Image",
  subtitle: "Crop image region (FFmpeg)",
  category: "media",
  icon: Crop,
  color: "slate",

  // Ports
  ports: [
    {
      id: "in:image:image",
      dir: "in",
      valueType: "image",
      label: "Image",
      description: "Image to crop (jpg, png, webp, gif, avif)",
      required: true,
    },
    {
      id: "out:image",
      dir: "out",
      valueType: "image",
      label: "Image",
      description: "Cropped image URL",
    },
  ],

  // Controls - percentage-based (0-100)
  // All controls visible: X, Y position and Width, Height
  controls: [
    {
      type: "number",
      key: "xPercent",
      label: "X Position (%)",
      description: "From left (0–100)",
      min: 0,
      max: 100,
      step: 1,
      defaultValue: 0,
    },
    {
      type: "number",
      key: "yPercent",
      label: "Y Position (%)",
      description: "From top (0–100)",
      min: 0,
      max: 100,
      step: 1,
      defaultValue: 0,
    },
    {
      type: "number",
      key: "widthPercent",
      label: "Width (%)",
      description: "Crop width (1–100)",
      min: 1,
      max: 100,
      step: 1,
      defaultValue: 100,
    },
    {
      type: "number",
      key: "heightPercent",
      label: "Height (%)",
      description: "Crop height (1–100)",
      min: 1,
      max: 100,
      step: 1,
      defaultValue: 100,
    },
  ],

  // Schemas
  inputSchema: z.object({
    imageUrl: z.string().min(1, "Image URL is required").url("Invalid image URL"),
    xPercent: z.number().min(0).max(100).default(0),
    yPercent: z.number().min(0).max(100).default(0),
    widthPercent: z.number().min(1).max(100).default(100),
    heightPercent: z.number().min(1).max(100).default(100),
  }),

  outputSchema: z.object({
    imageUrl: z.string().url(),
    width: z.number(),
    height: z.number(),
  }),

  // No external providers - runs via FFmpeg WASM
  providers: undefined,

  // Credits
  creditEstimate: () => 1,

  // Default data
  createDefaultData: () => ({
    label: "Crop Image",
    xPercent: 0,
    yPercent: 0,
    widthPercent: 100,
    heightPercent: 100,
    isLoading: false,
    error: null,
    output: null,
  }),

  // Task ID
  taskId: "node-crop-image",
});

export type CropImageNodeConfig = typeof cropImageNodeConfig;
