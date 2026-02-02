import { task, logger } from "@trigger.dev/sdk";
import ffmpegStatic from "fluent-ffmpeg";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { mergeAudioVideoNodeConfig } from "../../src/workflows/nodes/merge-audio-video/config";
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
 * Payload for merge-audio-video task.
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
 * Get media duration using FFprobe.
 */
async function getMediaDuration(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        reject(new Error(`FFprobe error: ${err.message}`));
        return;
      }
      
      const duration = metadata.format.duration;
      if (typeof duration !== "number") {
        reject(new Error("Could not determine media duration"));
        return;
      }
      
      resolve(duration);
    });
  });
}

/**
 * Merge audio with video using FFmpeg.
 * 
 * Modes:
 * - replace: Replace original audio with new audio
 * - mix: Mix new audio with original audio
 */
async function mergeAudioWithVideo(
  videoPath: string,
  audioPath: string,
  outputPath: string,
  options: {
    audioMode: "replace" | "mix";
    audioVolume: number;
    originalVolume: number;
    loop: boolean;
    videoDuration: number;
  }
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cmd = ffmpeg();
    
    // Add video input
    cmd.input(videoPath);
    
    // Add audio input with optional looping
    if (options.loop) {
      cmd.input(audioPath).inputOptions(["-stream_loop", "-1"]);
    } else {
      cmd.input(audioPath);
    }

    if (options.audioMode === "replace") {
      // Replace mode: use video stream from input 0, audio stream from input 1
      cmd.outputOptions([
        "-map", "0:v:0",           // Video from first input
        "-map", "1:a:0",           // Audio from second input
        "-c:v", "copy",            // Copy video codec (fast)
        "-c:a", "aac",             // Encode audio to AAC
        "-b:a", "192k",            // Audio bitrate
        "-t", String(options.videoDuration), // Limit to video duration
      ]);

      // Apply volume adjustment if not 1.0
      if (options.audioVolume !== 1) {
        cmd.audioFilters(`volume=${options.audioVolume}`);
      }
    } else {
      // Mix mode: combine original audio with new audio
      const filterComplex = [
        `[0:a]volume=${options.originalVolume}[a0]`,
        `[1:a]volume=${options.audioVolume}[a1]`,
        `[a0][a1]amix=inputs=2:duration=first:dropout_transition=2[aout]`,
      ].join(";");

      cmd.complexFilter(filterComplex);
      cmd.outputOptions([
        "-map", "0:v:0",           // Video from first input
        "-map", "[aout]",          // Mixed audio
        "-c:v", "copy",            // Copy video codec
        "-c:a", "aac",             // Encode audio to AAC
        "-b:a", "192k",            // Audio bitrate
        "-t", String(options.videoDuration), // Limit to video duration
      ]);
    }

    cmd.output(outputPath)
      .on("start", (cmdLine) => {
        logger.debug("FFmpeg command", { cmd: cmdLine });
      })
      .on("end", () => {
        logger.info("FFmpeg merge completed");
        resolve();
      })
      .on("error", (err) => {
        logger.error("FFmpeg error", { error: err.message });
        reject(new Error(`FFmpeg merge failed: ${err.message}`));
      })
      .run();
  });
}

/**
 * Merge Audio with Video Task (FFmpeg via Trigger.dev)
 * 
 * Combines an audio track with a video file.
 * Supports replacing original audio or mixing with it.
 */
export const mergeAudioVideoTask = task({
  id: mergeAudioVideoNodeConfig.taskId,
  retry: {
    maxAttempts: 2,
  },
  run: async (payload: TaskPayload) => {
    const startTime = Date.now();

    logger.info("Merge audio+video task started", {
      nodeId: payload.nodeId,
    });

    // Validate inputs
    const inputs = parseOrThrow(
      mergeAudioVideoNodeConfig.inputSchema,
      { ...payload.config, ...payload.inputs },
      "merge-audio-video inputs"
    );

    logger.info("Validated inputs", {
      videoUrl: inputs.videoUrl,
      audioUrl: inputs.audioUrl,
      audioMode: inputs.audioMode,
      audioVolume: inputs.audioVolume,
      originalVolume: inputs.originalVolume,
      loop: inputs.loop,
    });

    // Download video and audio to temp files
    logger.info("Downloading video...");
    const videoPath = await downloadToTemp(inputs.videoUrl, "video");
    logger.info("Downloaded video to", { videoPath });

    logger.info("Downloading audio...");
    const audioPath = await downloadToTemp(inputs.audioUrl, "audio");
    logger.info("Downloaded audio to", { audioPath });

    // Get video duration
    const videoDuration = await getMediaDuration(videoPath);
    logger.info("Video duration", { videoDuration });

    // Determine output path
    const outputPath = path.join(os.tmpdir(), `merged_${Date.now()}.mp4`);

    // Perform the merge using FFmpeg
    await mergeAudioWithVideo(videoPath, audioPath, outputPath, {
      audioMode: inputs.audioMode,
      audioVolume: inputs.audioVolume,
      originalVolume: inputs.originalVolume,
      loop: inputs.loop,
      videoDuration,
    });

    // Read the merged file
    const mergedBuffer = await fs.readFile(outputPath);
    logger.info("Merged video size", { bytes: mergedBuffer.length });

    // Upload to Transloadit CDN for storage
    const { url: mergedUrl, assemblyId } = await uploadToTransloadit(
      mergedBuffer,
      "merged.mp4",
      getMimeType("mp4")
    );

    // Cleanup temp files
    try {
      await fs.unlink(videoPath);
      await fs.unlink(audioPath);
      await fs.unlink(outputPath);
    } catch {
      // Ignore cleanup errors
    }

    const durationMs = Date.now() - startTime;

    const output = {
      videoUrl: mergedUrl,
      duration: videoDuration,
    };

    // Validate output
    const validatedOutput = parseOrThrow(
      mergeAudioVideoNodeConfig.outputSchema,
      output,
      "merge-audio-video output"
    );

    logger.info("Merge audio+video task completed", {
      nodeId: payload.nodeId,
      durationMs,
      assemblyId,
      outputUrl: mergedUrl,
    });

    return {
      ...validatedOutput,
      creditsUsed: mergeAudioVideoNodeConfig.creditEstimate(inputs),
      durationMs,
    };
  },
});
