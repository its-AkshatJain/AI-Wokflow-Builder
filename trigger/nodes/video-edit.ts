import { task, logger } from "@trigger.dev/sdk";
import { videoEditNodeConfig } from "../../src/workflows/nodes/video-edit/config";
import { parseOrThrow } from "../utils/validation";
import { submitFalJobAndWait } from "../utils/webhook-fal";
import { PROVIDER_LIMITS } from "../utils/provider-limits";
import { executeWithProviderFallback, getProvidersFromConfig } from "../utils/providers";
import type { ProviderDef } from "../../src/workflows/nodes/types";

/**
 * fal.ai endpoint IDs for video editing providers
 */
const FAL_ENDPOINTS = {
  klingReference: "fal-ai/kling-video/o1/video-to-video/reference",
  klingEdit: "fal-ai/kling-video/o1/video-to-video/edit",
  minimax: "fal-ai/minimax-video/video-to-video",
} as const;

/**
 * Payload for video-edit task.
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
type FalKlingResult = {
  video: { url: string };
};

type FalMinimaxResult = {
  video: { url: string };
};

/**
 * Validated inputs type
 */
type VideoEditInputs = {
  videoUrl: string;
  prompt: string;
  referenceImage?: string;
};

/**
 * Provider executor for Kling O1
 */
async function executeKlingO1(inputs: VideoEditInputs): Promise<{ videoUrl: string; mode: string }> {
  const hasReferenceImage = !!inputs.referenceImage;
  const endpoint = hasReferenceImage ? FAL_ENDPOINTS.klingEdit : FAL_ENDPOINTS.klingReference;
  const mode = hasReferenceImage ? "edit" : "reference";

  const falInput = hasReferenceImage && inputs.referenceImage
    ? {
        prompt: `Transform the video using @Image1 as reference. ${inputs.prompt}`,
        video_url: inputs.videoUrl,
        image_urls: [inputs.referenceImage],
        keep_audio: true,
      }
    : {
        prompt: inputs.prompt,
        video_url: inputs.videoUrl,
        keep_audio: true,
        duration: "5",
        aspect_ratio: "auto",
      };

  const result = await submitFalJobAndWait<FalKlingResult>({
    endpoint,
    input: falInput,
    timeoutMs: 600_000, // 10 minutes
    providerName: "Kling O1",
  });

  const videoUrl = result.video?.url;
  if (!videoUrl) {
    throw new Error("No video returned from Kling O1");
  }

  return { videoUrl, mode };
}

/**
 * Provider executor for Minimax (fallback, text-only)
 */
async function executeMinimax(inputs: VideoEditInputs): Promise<{ videoUrl: string; mode: string }> {
  // Minimax doesn't support reference images, only text prompts
  const result = await submitFalJobAndWait<FalMinimaxResult>({
    endpoint: FAL_ENDPOINTS.minimax,
    input: {
      prompt: inputs.prompt,
      video_url: inputs.videoUrl,
    },
    timeoutMs: 600_000, // 10 minutes
    providerName: "Minimax",
  });

  const videoUrl = result.video?.url;
  if (!videoUrl) {
    throw new Error("No video returned from Minimax");
  }

  return { videoUrl, mode: "text-only" };
}

/**
 * Default provider definitions with fallback chain.
 * Kling O1 (primary) → Minimax (fallback)
 * Used as fallback if node config doesn't define providers.
 */
const DEFAULT_PROVIDERS: ProviderDef[] = [
  {
    id: "fal-kling-o1",
    name: "Kling O1",
    timeout: 600_000, // 10 minutes
    retries: 1,
    priority: 1,
  },
  {
    id: "fal-minimax",
    name: "Minimax",
    timeout: 600_000,
    retries: 1,
    priority: 2,
  },
];

/**
 * Video Edit Task with Provider Fallback
 * 
 * Provider chain: Kling O1 → Minimax (fallback)
 * Uses wait.forToken() for zero-compute-cost waiting.
 */
export const videoEditTask = task({
  id: videoEditNodeConfig.taskId,
  retry: {
    maxAttempts: 1, // Let provider fallback handle retries
  },
  run: async (payload: TaskPayload) => {
    const startTime = Date.now();

    logger.info("Video edit task started", {
      nodeId: payload.nodeId,
    });

    // Validate inputs against schema
    const inputs = parseOrThrow(
      videoEditNodeConfig.inputSchema,
      { ...payload.config, ...payload.inputs },
      "video-edit inputs"
    ) as VideoEditInputs;

    // Get providers from config (config-driven) with local defaults as fallback
    const providers = getProvidersFromConfig(videoEditNodeConfig, DEFAULT_PROVIDERS);

    // Note: Full provider limits validation requires fetching video metadata
    // Provider validates on their end with clear error messages
    logger.info("Starting video edit with provider fallback", {
      videoUrl: inputs.videoUrl,
      promptLength: inputs.prompt.length,
      hasReferenceImage: !!inputs.referenceImage,
      providerCount: providers.length,
      providerIds: providers.map((p) => p.id),
      maxVideoDuration: PROVIDER_LIMITS["fal-video-edit"].maxVideoDuration,
    });

    // Execute with provider fallback
    const { result, attempts } = await executeWithProviderFallback<
      VideoEditInputs,
      { videoUrl: string; mode: string }
    >(
      providers,
      inputs,
      async (provider, input) => {
        logger.info(`Trying provider: ${provider.name}`, { providerId: provider.id });
        
        switch (provider.id) {
          case "fal-kling-o1":
            return executeKlingO1(input);
          case "fal-minimax":
            // Minimax doesn't support reference images
            if (input.referenceImage) {
              throw new Error("Minimax does not support reference images, skipping");
            }
            return executeMinimax(input);
          default:
            throw new Error(`Unknown provider: ${provider.id}`);
        }
      }
    );

    const durationMs = Date.now() - startTime;
    const creditsUsed = videoEditNodeConfig.creditEstimate(inputs);
    const successfulProvider = attempts.find((a) => a.success);

    logger.info("Video edit completed", {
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
