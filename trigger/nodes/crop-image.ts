import { task, logger } from "@trigger.dev/sdk";
import ffmpegStatic from "fluent-ffmpeg";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { cropImageNodeConfig } from "../../src/workflows/nodes/crop-image/config";
import { parseOrThrow } from "../utils/validation";
import { uploadToTransloadit, getMimeType } from "../utils/transloadit";

// Configure FFmpeg paths from environment variables (set in .env for local dev)
// In production (Trigger.dev cloud), these are set automatically by the FFmpeg build extension
const ffmpegPath = process.env.FFMPEG_PATH;
const ffprobePath = process.env.FFPROBE_PATH;

if (ffmpegPath) {
  ffmpegStatic.setFfmpegPath(ffmpegPath);
}
if (ffprobePath) {
  ffmpegStatic.setFfprobePath(ffprobePath);
}

// Use configured ffmpeg instance
const ffmpeg = ffmpegStatic;

/**
 * Payload for crop-image task.
 */
type TaskPayload = {
  nodeId: string;
  nodeType: string;
  inputs: Record<string, unknown>;
  config: Record<string, unknown>;
};

/** Default timeout for network requests (30 seconds) */
const FETCH_TIMEOUT_MS = 30_000;

/**
 * Fetch with timeout support using AbortController.
 */
async function fetchWithTimeout(url: string, timeoutMs: number = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  
  try {
    const response = await fetch(url, { signal: controller.signal });
    return response;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Request timed out after ${timeoutMs}ms: ${url}`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Download file from URL to temp directory.
 */
async function downloadToTemp(url: string, prefix: string): Promise<string> {
  // Validate URL is not empty
  if (!url || url.trim() === "") {
    throw new Error("No image URL provided. Please upload an image to the Image node or provide a valid URL.");
  }

  // Check for blob URLs (temporary browser-only URLs)
  if (url.startsWith("blob:")) {
    throw new Error("Image is still uploading. Please wait for the upload to complete (loading indicator disappears), then save your workflow and try again.");
  }

  const response = await fetchWithTimeout(url);
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error("Image not found (404). Please wait for upload to complete, save your workflow, and try again.");
    }
    if (response.status === 403) {
      throw new Error("Access denied (403). The image URL may have expired. Please re-upload the image.");
    }
    throw new Error(`Failed to download image: ${response.status} ${response.statusText}`);
  }
  
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  
  if (buffer.length === 0) {
    throw new Error("Downloaded image is empty. Please check the image URL and try again.");
  }
  
  // Get extension from URL
  const urlPath = new URL(url).pathname;
  const ext = path.extname(urlPath) || ".png";
  
  const tempPath = path.join(os.tmpdir(), `${prefix}_${Date.now()}${ext}`);
  await fs.writeFile(tempPath, buffer);
  
  return tempPath;
}

/**
 * Get image dimensions using FFprobe.
 */
async function getImageDimensions(filePath: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        reject(new Error(`FFprobe error: ${err.message}`));
        return;
      }
      
      const stream = metadata.streams.find(s => s.codec_type === "video" || s.width);
      if (!stream || !stream.width || !stream.height) {
        reject(new Error("Could not determine image dimensions"));
        return;
      }
      
      resolve({
        width: stream.width,
        height: stream.height,
      });
    });
  });
}

/**
 * Crop image using FFmpeg.
 * Uses the crop filter: crop=out_w:out_h:x:y
 */
async function cropImageWithFFmpeg(
  inputPath: string,
  outputPath: string,
  x: number,
  y: number,
  width: number,
  height: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .outputOptions([
        `-vf`, `crop=${width}:${height}:${x}:${y}`,
        `-frames:v`, `1`, // Single frame for images
      ])
      .output(outputPath)
      .on("start", (cmd) => {
        logger.debug("FFmpeg command", { cmd });
      })
      .on("end", () => {
        logger.info("FFmpeg crop completed");
        resolve();
      })
      .on("error", (err) => {
        logger.error("FFmpeg error", { error: err.message });
        reject(new Error(`FFmpeg crop failed: ${err.message}`));
      })
      .run();
  });
}

/**
 * Crop Image Task (FFmpeg via Trigger.dev)
 * 
 * Crops an image using percentage-based positioning.
 * Uses native FFmpeg installed locally (dev) or via Trigger.dev build extension (production).
 * 
 * This same approach will be used for:
 * - Merge Audio with Video
 * - Merge Multiple Videos  
 * - Extract Audio from Video
 */
export const cropImageTask = task({
  id: cropImageNodeConfig.taskId,
  retry: {
    maxAttempts: 2,
  },
  run: async (payload: TaskPayload) => {
    const startTime = Date.now();

    logger.info("Crop image task started", {
      nodeId: payload.nodeId,
    });

    // Validate inputs
    const inputs = parseOrThrow(
      cropImageNodeConfig.inputSchema,
      { ...payload.config, ...payload.inputs },
      "crop-image inputs"
    );

    logger.info("Validated inputs", {
      imageUrl: inputs.imageUrl,
      imageUrlType: inputs.imageUrl?.startsWith("blob:") ? "blob (local)" : "remote",
      xPercent: inputs.xPercent,
      yPercent: inputs.yPercent,
      widthPercent: inputs.widthPercent,
      heightPercent: inputs.heightPercent,
    });

    // Download image to temp file
    logger.info("Downloading image...");
    const inputPath = await downloadToTemp(inputs.imageUrl, "input");
    logger.info("Downloaded to", { inputPath });

    // Get original dimensions using FFprobe
    const dimensions = await getImageDimensions(inputPath);
    logger.info("Original dimensions", dimensions);

    // Calculate crop parameters in pixels from percentages
    const x = Math.round((inputs.xPercent / 100) * dimensions.width);
    const y = Math.round((inputs.yPercent / 100) * dimensions.height);
    const cropWidth = Math.round((inputs.widthPercent / 100) * dimensions.width);
    const cropHeight = Math.round((inputs.heightPercent / 100) * dimensions.height);

    // Clamp to valid bounds
    const clampedWidth = Math.min(Math.max(cropWidth, 1), dimensions.width - x);
    const clampedHeight = Math.min(Math.max(cropHeight, 1), dimensions.height - y);

    logger.info("Crop parameters (pixels)", {
      x,
      y,
      width: clampedWidth,
      height: clampedHeight,
    });

    // Determine output format (same as input)
    const ext = path.extname(inputPath) || ".png";
    const outputPath = path.join(os.tmpdir(), `cropped_${Date.now()}${ext}`);

    // Perform the crop using FFmpeg
    await cropImageWithFFmpeg(inputPath, outputPath, x, y, clampedWidth, clampedHeight);

    // Read the cropped file
    const croppedBuffer = await fs.readFile(outputPath);
    logger.info("Cropped image size", { bytes: croppedBuffer.length });

    // Upload to Transloadit CDN for storage
    const outputFormat = ext.replace(".", "") || "png";
    const { url: croppedUrl, assemblyId } = await uploadToTransloadit(
      croppedBuffer,
      `cropped.${outputFormat}`,
      getMimeType(outputFormat)
    );

    // Cleanup temp files
    try {
      await fs.unlink(inputPath);
      await fs.unlink(outputPath);
    } catch {
      // Ignore cleanup errors
    }

    const durationMs = Date.now() - startTime;

    const output = {
      imageUrl: croppedUrl,
      width: clampedWidth,
      height: clampedHeight,
    };

    // Validate output
    const validatedOutput = parseOrThrow(
      cropImageNodeConfig.outputSchema,
      output,
      "crop-image output"
    );

    logger.info("Crop image task completed", {
      nodeId: payload.nodeId,
      durationMs,
      assemblyId,
      outputUrl: croppedUrl,
      cropWidth: clampedWidth,
      cropHeight: clampedHeight,
    });

    return {
      ...validatedOutput,
      creditsUsed: cropImageNodeConfig.creditEstimate(inputs),
      durationMs,
    };
  },
});
