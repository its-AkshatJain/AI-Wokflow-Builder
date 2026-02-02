import { task, logger } from "@trigger.dev/sdk";
import ffmpegStatic from "fluent-ffmpeg";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { mergeVideosNodeConfig } from "../../src/workflows/nodes/merge-videos/config";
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
 * Payload for merge-videos task.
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
  
  const tempPath = path.join(os.tmpdir(), `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}${ext}`);
  await fs.writeFile(tempPath, buffer);
  
  return tempPath;
}

/**
 * Get video stream duration using FFprobe.
 * Uses multiple methods to ensure accurate video (not audio) duration:
 * 1. Video stream duration field
 * 2. Calculate from nb_frames / fps
 * 3. Fallback to format.duration (may include longer audio)
 */
async function getVideoDuration(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, metadata) => {
      if (err) {
        reject(new Error(`FFprobe error: ${err.message}`));
        return;
      }
      
      // Find the video stream
      const videoStream = metadata.streams.find(
        (s) => s.codec_type === "video"
      );
      
      let duration: number | undefined;
      
      // Method 1: Use video stream duration if available
      if (videoStream?.duration) {
        const streamDuration = parseFloat(videoStream.duration);
        if (!isNaN(streamDuration) && streamDuration > 0) {
          duration = streamDuration;
          logger.debug("Using video stream duration", { duration, filePath });
        }
      }
      
      // Method 2: Calculate from frames if duration not available
      if (!duration && videoStream) {
        const nbFrames = videoStream.nb_frames ? parseInt(videoStream.nb_frames, 10) : 0;
        const rFrameRate = videoStream.r_frame_rate; // e.g., "30/1" or "30000/1001"
        
        if (nbFrames > 0 && rFrameRate) {
          const [num, den] = rFrameRate.split("/").map(Number);
          if (num > 0 && den > 0) {
            const fps = num / den;
            duration = nbFrames / fps;
            logger.debug("Calculated duration from frames", { nbFrames, fps, duration, filePath });
          }
        }
      }
      
      // Method 3: Fallback to format duration
      if (!duration && typeof metadata.format.duration === "number") {
        duration = metadata.format.duration;
        logger.warn("Falling back to format.duration (may include longer audio)", { 
          duration, 
          filePath,
          audioStreams: metadata.streams.filter(s => s.codec_type === "audio").length
        });
      }
      
      if (!duration || duration <= 0) {
        reject(new Error("Could not determine video duration"));
        return;
      }
      
      resolve(duration);
    });
  });
}

/**
 * Concatenate videos without transitions using concat demuxer.
 * Uses explicit `duration` directive to override incorrect file metadata.
 * This is the most reliable method for handling audio/video duration mismatches.
 */
async function concatVideosSimple(
  videoPaths: string[],
  outputPath: string,
  normalizeAudio: boolean,
  durations: number[]
): Promise<void> {
  // Create concat file with explicit durations to override incorrect metadata
  // Format: file 'path'\nduration X.XX\n
  const concatFilePath = path.join(os.tmpdir(), `concat_${Date.now()}.txt`);
  const concatLines: string[] = [];
  
  for (let i = 0; i < videoPaths.length; i++) {
    const escapedPath = videoPaths[i].replace(/'/g, "'\\''");
    concatLines.push(`file '${escapedPath}'`);
    // Duration directive tells FFmpeg exactly how long this file is,
    // overriding any incorrect metadata in the file itself
    concatLines.push(`duration ${durations[i]}`);
  }
  
  const concatContent = concatLines.join("\n");
  await fs.writeFile(concatFilePath, concatContent);
  
  logger.info("Concat file created", { 
    concatFilePath,
    content: concatContent,
    durations 
  });

  return new Promise((resolve, reject) => {
    const cmd = ffmpeg();
    
    cmd.input(concatFilePath)
      .inputOptions(["-f", "concat", "-safe", "0"]);

    const outputOptions = [
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "23",
      "-c:a", "aac",
      "-b:a", "192k",
    ];

    if (normalizeAudio) {
      outputOptions.push("-af", "loudnorm=I=-16:TP=-1.5:LRA=11");
    }

    cmd.outputOptions(outputOptions)
      .output(outputPath)
      .on("start", (cmdLine) => {
        logger.debug("FFmpeg concat command", { cmd: cmdLine });
      })
      .on("end", async () => {
        // Cleanup concat file
        try {
          await fs.unlink(concatFilePath);
        } catch {
          // Ignore cleanup errors
        }
        logger.info("FFmpeg concat completed");
        resolve();
      })
      .on("error", async (err) => {
        // Cleanup concat file
        try {
          await fs.unlink(concatFilePath);
        } catch {
          // Ignore cleanup errors
        }
        logger.error("FFmpeg error", { error: err.message });
        reject(new Error(`FFmpeg concat failed: ${err.message}`));
      })
      .run();
  });
}

/**
 * Concatenate videos with xfade transitions.
 * Requires re-encoding for the transition effects.
 */
async function concatVideosWithTransition(
  videoPaths: string[],
  outputPath: string,
  transition: "fade" | "dissolve" | "wipe",
  transitionDuration: number,
  normalizeAudio: boolean,
  durations: number[]
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cmd = ffmpeg();

    // Add all video inputs
    for (const videoPath of videoPaths) {
      cmd.input(videoPath);
    }

    // Build xfade filter chain for video
    // xfade requires calculating offset for each transition
    const videoFilters: string[] = [];
    const audioFilters: string[] = [];
    
    if (videoPaths.length === 2) {
      // Simple case: 2 videos
      const offset = Math.max(0, durations[0] - transitionDuration);
      videoFilters.push(
        `[0:v][1:v]xfade=transition=${transition}:duration=${transitionDuration}:offset=${offset}[vout]`
      );
      audioFilters.push(
        `[0:a][1:a]acrossfade=d=${transitionDuration}[aout]`
      );
    } else {
      // Multiple videos: chain xfade filters
      let currentOffset = 0;
      let lastVideoLabel = "[0:v]";
      let lastAudioLabel = "[0:a]";

      for (let i = 1; i < videoPaths.length; i++) {
        const isLast = i === videoPaths.length - 1;
        const outVideoLabel = isLast ? "[vout]" : `[v${i}]`;
        const outAudioLabel = isLast ? "[aout]" : `[a${i}]`;

        // Calculate offset: sum of previous durations minus accumulated transition durations
        currentOffset += durations[i - 1] - transitionDuration;
        const offset = Math.max(0, currentOffset);

        videoFilters.push(
          `${lastVideoLabel}[${i}:v]xfade=transition=${transition}:duration=${transitionDuration}:offset=${offset}${outVideoLabel}`
        );
        audioFilters.push(
          `${lastAudioLabel}[${i}:a]acrossfade=d=${transitionDuration}${outAudioLabel}`
        );

        lastVideoLabel = outVideoLabel;
        lastAudioLabel = outAudioLabel;
      }
    }

    // Combine video and audio filters
    let filterComplex = videoFilters.join(";");
    if (audioFilters.length > 0) {
      filterComplex += ";" + audioFilters.join(";");
    }

    // Add loudnorm if normalizing audio
    if (normalizeAudio) {
      filterComplex += ";[aout]loudnorm=I=-16:TP=-1.5:LRA=11[afinal]";
    }

    logger.info("Applying xfade filter", { filterComplex });
    cmd.complexFilter(filterComplex);

    const outputOptions = [
      "-map", "[vout]",
      "-map", normalizeAudio ? "[afinal]" : "[aout]",
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "23",
      "-c:a", "aac",
      "-b:a", "192k",
      // Ensure audio/video are synced in output
      "-shortest",
    ];

    cmd.outputOptions(outputOptions)
      .output(outputPath)
      .on("start", (cmdLine) => {
        logger.debug("FFmpeg xfade command", { cmd: cmdLine });
      })
      .on("end", () => {
        logger.info("FFmpeg xfade completed");
        resolve();
      })
      .on("error", (err) => {
        logger.error("FFmpeg error", { error: err.message });
        reject(new Error(`FFmpeg xfade failed: ${err.message}`));
      })
      .run();
  });
}

/**
 * Merge Multiple Videos Task (FFmpeg via Trigger.dev)
 * 
 * Concatenates multiple videos with optional transitions.
 */
export const mergeVideosTask = task({
  id: mergeVideosNodeConfig.taskId,
  retry: {
    maxAttempts: 2,
  },
  run: async (payload: TaskPayload) => {
    const startTime = Date.now();

    logger.info("Merge videos task started", {
      nodeId: payload.nodeId,
    });

    // Validate inputs
    const inputs = parseOrThrow(
      mergeVideosNodeConfig.inputSchema,
      { ...payload.config, ...payload.inputs },
      "merge-videos inputs"
    );

    logger.info("Validated inputs", {
      videoCount: inputs.videoUrls.length,
      transition: inputs.transition,
      transitionDuration: inputs.transitionDuration,
      normalizeAudio: inputs.normalizeAudio,
    });

    if (inputs.videoUrls.length < 2) {
      throw new Error("At least 2 videos are required to merge");
    }

    // Download all videos to temp files
    logger.info("Downloading videos...");
    const videoPaths: string[] = [];
    for (let i = 0; i < inputs.videoUrls.length; i++) {
      const videoPath = await downloadToTemp(inputs.videoUrls[i], `video_${i}`);
      videoPaths.push(videoPath);
      logger.info(`Downloaded video ${i + 1}/${inputs.videoUrls.length}`, { videoPath });
    }

    // Get durations for all videos (needed for transition calculations)
    const durations: number[] = [];
    for (let i = 0; i < videoPaths.length; i++) {
      const duration = await getVideoDuration(videoPaths[i]);
      durations.push(duration);
      logger.info(`Video ${i + 1} duration: ${duration.toFixed(2)}s`, { 
        videoPath: videoPaths[i],
        duration 
      });
    }
    
    // Calculate expected output duration
    const totalDuration = durations.reduce((a, b) => a + b, 0);
    const transitionOverlap = inputs.transition !== "none" 
      ? inputs.transitionDuration * (durations.length - 1)
      : 0;
    const expectedDuration = totalDuration - transitionOverlap;
    
    logger.info("Merge calculation", { 
      durations,
      totalDuration,
      transition: inputs.transition,
      transitionDuration: inputs.transitionDuration,
      transitionOverlap,
      expectedDuration: expectedDuration.toFixed(2)
    });

    // Determine output path
    const outputPath = path.join(os.tmpdir(), `merged_${Date.now()}.mp4`);

    // Perform the merge using FFmpeg
    if (inputs.transition === "none") {
      await concatVideosSimple(videoPaths, outputPath, inputs.normalizeAudio, durations);
    } else {
      await concatVideosWithTransition(
        videoPaths,
        outputPath,
        inputs.transition,
        inputs.transitionDuration,
        inputs.normalizeAudio,
        durations
      );
    }

    // Get output duration and compare to expected
    const outputDuration = await getVideoDuration(outputPath);
    logger.info("Merge output comparison", {
      expectedDuration: expectedDuration.toFixed(2),
      actualDuration: outputDuration.toFixed(2),
      difference: (outputDuration - expectedDuration).toFixed(2)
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
      for (const videoPath of videoPaths) {
        await fs.unlink(videoPath);
      }
      await fs.unlink(outputPath);
    } catch {
      // Ignore cleanup errors
    }

    const durationMs = Date.now() - startTime;

    const output = {
      videoUrl: mergedUrl,
      duration: outputDuration,
      segmentCount: inputs.videoUrls.length,
    };

    // Validate output
    const validatedOutput = parseOrThrow(
      mergeVideosNodeConfig.outputSchema,
      output,
      "merge-videos output"
    );

    logger.info("Merge videos task completed", {
      nodeId: payload.nodeId,
      durationMs,
      assemblyId,
      outputUrl: mergedUrl,
      outputDuration,
      segmentCount: inputs.videoUrls.length,
    });

    return {
      ...validatedOutput,
      creditsUsed: mergeVideosNodeConfig.creditEstimate(inputs),
      durationMs,
    };
  },
});
