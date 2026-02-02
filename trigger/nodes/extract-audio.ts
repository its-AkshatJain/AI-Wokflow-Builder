import { task, logger } from "@trigger.dev/sdk";
import ffmpegStatic from "fluent-ffmpeg";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { extractAudioNodeConfig } from "../../src/workflows/nodes/extract-audio/config";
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
 * Payload for extract-audio task.
 */
type TaskPayload = {
  nodeId: string;
  nodeType: string;
  inputs: Record<string, unknown>;
  config: Record<string, unknown>;
};

/**
 * Download file from URL to temp directory.
 */
async function downloadToTemp(url: string, prefix: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download: ${response.status} ${response.statusText}`);
  }
  
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  
  // Get extension from URL
  const urlPath = new URL(url).pathname;
  const ext = path.extname(urlPath) || ".mp4";
  
  const tempPath = path.join(os.tmpdir(), `${prefix}_${Date.now()}${ext}`);
  await fs.writeFile(tempPath, buffer);
  
  return tempPath;
}

/**
 * Get audio duration using FFprobe.
 */
async function getAudioDuration(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        reject(new Error(`FFprobe error: ${err.message}`));
        return;
      }
      
      const duration = metadata.format.duration;
      if (typeof duration !== "number") {
        // Default to 0 if duration can't be determined
        resolve(0);
        return;
      }
      
      resolve(duration);
    });
  });
}

/**
 * Get audio codec for output format.
 */
function getAudioCodec(format: string): string {
  const codecMap: Record<string, string> = {
    mp3: "libmp3lame",
    wav: "pcm_s16le",
    aac: "aac",
    flac: "flac",
    ogg: "libvorbis",
  };
  return codecMap[format] ?? "libmp3lame";
}

/**
 * Extract audio from video using FFmpeg.
 */
async function extractAudioFromVideo(
  videoPath: string,
  outputPath: string,
  options: {
    format: string;
    bitrate: string;
    normalize: boolean;
  }
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cmd = ffmpeg(videoPath);
    
    // Set output audio codec
    const audioCodec = getAudioCodec(options.format);
    cmd.audioCodec(audioCodec);
    
    // Set bitrate (not applicable for lossless formats like WAV/FLAC)
    if (options.format !== "wav" && options.format !== "flac") {
      cmd.audioBitrate(options.bitrate);
    }
    
    // No video output
    cmd.noVideo();
    
    // Add normalization filter if requested
    if (options.normalize) {
      cmd.audioFilters("loudnorm=I=-16:TP=-1.5:LRA=11");
    }

    cmd.output(outputPath)
      .on("start", (cmdLine) => {
        logger.debug("FFmpeg extract audio command", { cmd: cmdLine });
      })
      .on("end", () => {
        logger.info("FFmpeg audio extraction completed");
        resolve();
      })
      .on("error", (err) => {
        logger.error("FFmpeg error", { error: err.message });
        reject(new Error(`FFmpeg extract audio failed: ${err.message}`));
      })
      .run();
  });
}

/**
 * Extract Audio from Video Task (FFmpeg via Trigger.dev)
 * 
 * Extracts the audio track from a video file.
 */
export const extractAudioTask = task({
  id: extractAudioNodeConfig.taskId,
  retry: {
    maxAttempts: 2,
  },
  run: async (payload: TaskPayload) => {
    const startTime = Date.now();

    logger.info("Extract audio task started", {
      nodeId: payload.nodeId,
    });

    // Validate inputs
    const inputs = parseOrThrow(
      extractAudioNodeConfig.inputSchema,
      { ...payload.config, ...payload.inputs },
      "extract-audio inputs"
    );

    logger.info("Validated inputs", {
      videoUrl: inputs.videoUrl,
      format: inputs.format,
      bitrate: inputs.bitrate,
      normalize: inputs.normalize,
    });

    // Download video to temp file
    logger.info("Downloading video...");
    const videoPath = await downloadToTemp(inputs.videoUrl, "video");
    logger.info("Downloaded video to", { videoPath });

    // Determine output path
    const outputPath = path.join(os.tmpdir(), `audio_${Date.now()}.${inputs.format}`);

    // Perform the extraction using FFmpeg
    await extractAudioFromVideo(videoPath, outputPath, {
      format: inputs.format,
      bitrate: inputs.bitrate,
      normalize: inputs.normalize,
    });

    // Get audio duration
    const duration = await getAudioDuration(outputPath);
    logger.info("Audio duration", { duration });

    // Read the extracted file
    const audioBuffer = await fs.readFile(outputPath);
    logger.info("Extracted audio size", { bytes: audioBuffer.length });

    // Upload to Transloadit CDN for storage
    const { url: audioUrl, assemblyId } = await uploadToTransloadit(
      audioBuffer,
      `audio.${inputs.format}`,
      getMimeType(inputs.format)
    );

    // Cleanup temp files
    try {
      await fs.unlink(videoPath);
      await fs.unlink(outputPath);
    } catch {
      // Ignore cleanup errors
    }

    const durationMs = Date.now() - startTime;

    const output = {
      audioUrl,
      format: inputs.format,
      duration,
    };

    // Validate output
    const validatedOutput = parseOrThrow(
      extractAudioNodeConfig.outputSchema,
      output,
      "extract-audio output"
    );

    logger.info("Extract audio task completed", {
      nodeId: payload.nodeId,
      durationMs,
      assemblyId,
      outputUrl: audioUrl,
      format: inputs.format,
      duration,
    });

    return {
      ...validatedOutput,
      creditsUsed: extractAudioNodeConfig.creditEstimate(inputs),
      durationMs,
    };
  },
});
