import { task, logger } from "@trigger.dev/sdk";
import { videoGenNodeConfig } from "../../src/workflows/nodes/video-gen/config";
import { parseOrThrow } from "../utils/validation";
import { executeWithProviderFallback, getProvidersFromConfig } from "../utils/providers";
import { submitFalJobAndWait } from "../utils/webhook-fal";
import { validateVideoGenInputs, PROVIDER_LIMITS } from "../utils/provider-limits";
import type { ProviderDef } from "../../src/workflows/nodes/types";

/**
 * fal.ai endpoint IDs for video generation
 */
const FAL_ENDPOINTS = {
  seedance: {
    textToVideo: "fal-ai/bytedance/seedance/v1.5/pro/text-to-video",
    imageToVideo: "fal-ai/bytedance/seedance/v1.5/pro/image-to-video",
  },
  kling: {
    textToVideo: "fal-ai/kling-video/v1.6/standard/text-to-video",
    imageToVideo: "fal-ai/kling-video/v1.6/standard/image-to-video",
  },
} as const;

/**
 * Payload for video-gen task.
 */
type TaskPayload = {
  nodeId: string;
  nodeType: string;
  inputs: Record<string, unknown>;
  config: Record<string, unknown>;
};

/**
 * fal.ai response types
 */
type FalVideoResult = {
  video: { url: string };
  seed?: number;
};

/**
 * Validated inputs type
 */
type VideoGenInputs = {
  prompt: string;
  startFrame?: string;
};

/**
 * Provider executor for Seedance 1.5 Pro
 * Uses wait.forToken() for zero-compute-cost waiting
 */
async function executeSeedance(inputs: VideoGenInputs): Promise<{ videoUrl: string; mode: string }> {
  const hasStartFrame = !!inputs.startFrame;
  const mode = hasStartFrame ? "image-to-video" : "text-to-video";
  const endpoint = hasStartFrame 
    ? FAL_ENDPOINTS.seedance.imageToVideo 
    : FAL_ENDPOINTS.seedance.textToVideo;

  const commonInput = {
    prompt: inputs.prompt,
    aspect_ratio: "16:9",
    resolution: "720p",
    duration: "5",
    generate_audio: true,
    enable_safety_checker: true,
  };

  const falInput = hasStartFrame 
    ? { ...commonInput, image_url: inputs.startFrame }
    : commonInput;

  // Use smart submission: webhook in production, sync in development
  const result = await submitFalJobAndWait<FalVideoResult>({
    endpoint,
    input: falInput,
    timeoutMs: 300_000, // 5 minutes for video gen
    providerName: "Seedance 1.5 Pro",
  });

  const videoUrl = result.video?.url;
  if (!videoUrl) {
    throw new Error("No video returned from Seedance");
  }

  return { videoUrl, mode };
}

/**
 * Provider executor for Kling Video (fallback)
 * Uses wait.forToken() for zero-compute-cost waiting
 */
async function executeKling(inputs: VideoGenInputs): Promise<{ videoUrl: string; mode: string }> {
  const hasStartFrame = !!inputs.startFrame;
  const mode = hasStartFrame ? "image-to-video" : "text-to-video";
  const endpoint = hasStartFrame 
    ? FAL_ENDPOINTS.kling.imageToVideo 
    : FAL_ENDPOINTS.kling.textToVideo;

  const commonInput = {
    prompt: inputs.prompt,
    duration: "5" as const,
    aspect_ratio: "16:9" as const,
  };

  const falInput = hasStartFrame && inputs.startFrame
    ? { ...commonInput, image_url: inputs.startFrame }
    : commonInput;

  // Use smart submission: webhook in production, sync in development
  const result = await submitFalJobAndWait<FalVideoResult>({
    endpoint,
    input: falInput,
    timeoutMs: 300_000, // 5 minutes for video gen
    providerName: "Kling Video 1.6",
  });

  const videoUrl = result.video?.url;
  if (!videoUrl) {
    throw new Error("No video returned from Kling");
  }

  return { videoUrl, mode };
}

/**
 * Default provider definitions with fallback chain.
 * Used as fallback if node config doesn't define providers.
 */
const DEFAULT_PROVIDERS: ProviderDef[] = [
  {
    id: "fal-seedance",
    name: "Seedance 1.5 Pro",
    timeout: 300_000, // 5 min for video
    retries: 1,
    priority: 1,
  },
  {
    id: "fal-kling",
    name: "Kling Video 1.6",
    timeout: 300_000,
    retries: 1,
    priority: 2,
  },
];

/**
 * Video Generation Task with Provider Fallback
 * 
 * Provider chain: Seedance 1.5 Pro → Kling Video 1.6 (fallback)
 * 
 * Dynamic endpoint selection:
 * - If start frame image provided → uses image-to-video endpoint
 * - Otherwise → uses text-to-video endpoint
 */
export const videoGenTask = task({
  id: videoGenNodeConfig.taskId,
  retry: {
    maxAttempts: 1,
  },
  run: async (payload: TaskPayload) => {
    const startTime = Date.now();

    logger.info("Video generation task started", {
      nodeId: payload.nodeId,
    });

    // Validate inputs against schema
    const inputs = parseOrThrow(
      videoGenNodeConfig.inputSchema,
      { ...payload.config, ...payload.inputs },
      "video-gen inputs"
    ) as VideoGenInputs;

    const hasStartFrame = !!inputs.startFrame;

    // Validate against provider-specific limits BEFORE execution
    const limitsValidation = validateVideoGenInputs("fal-seedance", {
      prompt: inputs.prompt,
      // Note: In production, we'd fetch image metadata from the URL
      // For now, we validate what we can (prompt length)
    });

    if (!limitsValidation.valid) {
      logger.error("Provider limits validation failed", {
        nodeId: payload.nodeId,
        error: limitsValidation.error,
        field: limitsValidation.field,
      });
      throw new Error(`Input validation failed: ${limitsValidation.error}`);
    }

    // Get providers from config (config-driven) with local defaults as fallback
    const providers = getProvidersFromConfig(videoGenNodeConfig, DEFAULT_PROVIDERS);

    logger.info("Starting video generation with provider fallback", {
      promptLength: inputs.prompt.length,
      hasStartFrame,
      providerCount: providers.length,
      providerIds: providers.map((p) => p.id),
      maxPromptLength: PROVIDER_LIMITS["fal-seedance"].maxPromptLength,
    });

    // Execute with provider fallback
    const { result, attempts } = await executeWithProviderFallback<
      VideoGenInputs,
      { videoUrl: string; mode: string }
    >(
      providers,
      inputs,
      async (provider, input) => {
        logger.info(`Trying provider: ${provider.name}`, { providerId: provider.id });
        
        switch (provider.id) {
          case "fal-seedance":
            return executeSeedance(input);
          case "fal-kling":
            return executeKling(input);
          default:
            throw new Error(`Unknown provider: ${provider.id}`);
        }
      }
    );

    const durationMs = Date.now() - startTime;
    const creditsUsed = videoGenNodeConfig.creditEstimate({});
    const successfulProvider = attempts.find((a) => a.success);

    logger.info("Video generation completed", {
      nodeId: payload.nodeId,
      mode: result.mode,
      durationMs,
      creditsUsed,
      provider: successfulProvider?.providerName,
      attemptCount: attempts.length,
    });

    return {
      videoUrl: result.videoUrl,
      mode: result.mode,
      creditsUsed,
      durationMs,
      provider: successfulProvider?.providerName,
      providerAttempts: attempts,
    };
  },
});
