import { task, logger } from "@trigger.dev/sdk";
import { imageGenNodeConfig } from "../../src/workflows/nodes/image-gen/config";
import { parseOrThrow } from "../utils/validation";
import { executeWithProviderFallback, getProvidersFromConfig } from "../utils/providers";
import { submitFalJobAndWait } from "../utils/webhook-fal";
import { validateImageGenInputs, PROVIDER_LIMITS } from "../utils/provider-limits";
import type { ProviderDef } from "../../src/workflows/nodes/types";

/**
 * fal.ai endpoint IDs for different models
 */
const FAL_ENDPOINTS = {
  seedream: {
    textToImage: "fal-ai/bytedance/seedream/v4.5/text-to-image",
    imageEdit: "fal-ai/bytedance/seedream/v4.5/edit",
  },
  flux: {
    textToImage: "fal-ai/flux/schnell",
  },
} as const;

/**
 * Payload for image-gen task.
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
type FalImageResult = {
  images: Array<{ url: string; width?: number; height?: number }>;
  seed?: number;
};

/**
 * Validated inputs type
 */
type ImageGenInputs = {
  prompt: string;
  referenceImage?: string;
};

/**
 * Provider executor for fal.ai Seedream
 * Uses wait.forToken() for zero-compute-cost waiting
 */
async function executeSeedream(inputs: ImageGenInputs): Promise<{ imageUrl: string; seed?: number; mode: string }> {
  const hasReferenceImage = !!inputs.referenceImage;
  const mode = hasReferenceImage ? "image-edit" : "text-to-image";
  const endpoint = hasReferenceImage 
    ? FAL_ENDPOINTS.seedream.imageEdit 
    : FAL_ENDPOINTS.seedream.textToImage;

  const falInput = hasReferenceImage
    ? {
        prompt: inputs.prompt,
        image_urls: [inputs.referenceImage],
        image_size: "square_hd",
        num_images: 1,
        enable_safety_checker: true,
      }
    : {
        prompt: inputs.prompt,
        image_size: "square_hd",
        num_images: 1,
        enable_safety_checker: true,
      };

  // Use smart submission: webhook in production, sync in development
  const result = await submitFalJobAndWait<FalImageResult>({
    endpoint,
    input: falInput,
    timeoutMs: 120_000, // 2 minutes for image gen
    providerName: "Seedream 4.5",
  });

  const imageUrl = result.images?.[0]?.url;
  if (!imageUrl) {
    throw new Error(`No image returned from Seedream`);
  }

  return { imageUrl, seed: result.seed, mode };
}

/**
 * Provider executor for fal.ai Flux (fallback, text-to-image only)
 * Uses wait.forToken() for zero-compute-cost waiting
 */
async function executeFlux(inputs: ImageGenInputs): Promise<{ imageUrl: string; seed?: number; mode: string }> {
  if (inputs.referenceImage) {
    throw new Error("Flux does not support image editing");
  }

  // Use smart submission: webhook in production, sync in development
  const result = await submitFalJobAndWait<FalImageResult>({
    endpoint: FAL_ENDPOINTS.flux.textToImage,
    input: {
      prompt: inputs.prompt,
      image_size: "square_hd",
      num_images: 1,
    },
    timeoutMs: 60_000, // 1 minute for Flux (faster model)
    providerName: "Flux Schnell",
  });

  const imageUrl = result.images?.[0]?.url;
  if (!imageUrl) {
    throw new Error(`No image returned from Flux`);
  }

  return { imageUrl, seed: result.seed, mode: "text-to-image" };
}

/**
 * Default provider definitions with fallback chain.
 * Used as fallback if node config doesn't define providers.
 */
const DEFAULT_PROVIDERS: ProviderDef[] = [
  {
    id: "fal-seedream",
    name: "Seedream 4.5",
    timeout: 120_000,
    retries: 1,
    priority: 1,
  },
  {
    id: "fal-flux",
    name: "Flux Schnell",
    timeout: 60_000,
    retries: 1,
    priority: 2,
  },
];

/**
 * Image Generation Task with Provider Fallback
 * 
 * Provider chain: Seedream 4.5 → Flux Schnell (fallback)
 * 
 * Dynamic endpoint selection:
 * - If reference image(s) provided → uses image edit endpoint (Seedream only)
 * - Otherwise → uses text-to-image endpoint
 */
export const imageGenTask = task({
  id: imageGenNodeConfig.taskId,
  retry: {
    maxAttempts: 1, // Let provider fallback handle retries
  },
  run: async (payload: TaskPayload) => {
    const startTime = Date.now();

    logger.info("Image generation task started", {
      nodeId: payload.nodeId,
    });

    // Validate inputs against schema
    const inputs = parseOrThrow(
      imageGenNodeConfig.inputSchema,
      { ...payload.config, ...payload.inputs },
      "image-gen inputs"
    ) as ImageGenInputs;

    const hasReferenceImage = !!inputs.referenceImage;

    // Validate against provider-specific limits BEFORE execution
    const limitsValidation = validateImageGenInputs("fal-flux", {
      prompt: inputs.prompt,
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
    const providers = getProvidersFromConfig(imageGenNodeConfig, DEFAULT_PROVIDERS);

    logger.info("Starting image generation with provider fallback", {
      promptLength: inputs.prompt.length,
      hasReferenceImage,
      providerCount: providers.length,
      providerIds: providers.map((p) => p.id),
      maxPromptLength: PROVIDER_LIMITS["fal-flux"].maxPromptLength,
    });

    // Execute with provider fallback
    const { result, attempts } = await executeWithProviderFallback<
      ImageGenInputs,
      { imageUrl: string; seed?: number; mode: string }
    >(
      providers,
      inputs,
      async (provider, input) => {
        logger.info(`Trying provider: ${provider.name}`, { providerId: provider.id });
        
        switch (provider.id) {
          case "fal-seedream":
            return executeSeedream(input);
          case "fal-flux":
            return executeFlux(input);
          default:
            throw new Error(`Unknown provider: ${provider.id}`);
        }
      }
    );

    const durationMs = Date.now() - startTime;
    const creditsUsed = imageGenNodeConfig.creditEstimate(inputs);
    const successfulProvider = attempts.find((a) => a.success);

    logger.info("Image generation completed", {
      nodeId: payload.nodeId,
      mode: result.mode,
      durationMs,
      creditsUsed,
      seed: result.seed,
      provider: successfulProvider?.providerName,
      attemptCount: attempts.length,
    });

    return {
      imageUrl: result.imageUrl,
      seed: result.seed,
      mode: result.mode,
      creditsUsed,
      durationMs,
      provider: successfulProvider?.providerName,
      providerAttempts: attempts,
    };
  },
});
