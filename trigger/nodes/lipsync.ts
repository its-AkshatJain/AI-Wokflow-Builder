import { task, logger } from "@trigger.dev/sdk";
import { lipsyncNodeConfig } from "../../src/workflows/nodes/lipsync/config";
import { parseOrThrow } from "../utils/validation";
import { submitFalJobAndWait } from "../utils/webhook-fal";
import { PROVIDER_LIMITS } from "../utils/provider-limits";
import { executeWithProviderFallback, getProvidersFromConfig } from "../utils/providers";
import type { ProviderDef } from "../../src/workflows/nodes/types";

/**
 * fal.ai endpoint IDs for Lipsync providers
 */
const FAL_ENDPOINTS = {
  syncLipsync: "fal-ai/sync-lipsync",
  latentSync: "fal-ai/latent-sync",
} as const;

/**
 * Payload for lipsync task.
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
type FalSyncLipsyncResult = {
  video: { url: string };
};

type FalLatentSyncResult = {
  video: { url: string };
};

/**
 * Validated inputs type
 */
type LipsyncInputs = {
  videoUrl: string;
  audioUrl: string;
};

/**
 * Provider executor for Sync Lipsync 2.0
 */
async function executeSyncLipsync(inputs: LipsyncInputs): Promise<{ videoUrl: string }> {
  const result = await submitFalJobAndWait<FalSyncLipsyncResult>({
    endpoint: FAL_ENDPOINTS.syncLipsync,
    input: {
      video_url: inputs.videoUrl,
      audio_url: inputs.audioUrl,
      model: "lipsync-1.9.0-beta",
      sync_mode: "cut_off",
    },
    timeoutMs: 300_000,
    providerName: "Sync Lipsync",
  });

  const videoUrl = result.video?.url;
  if (!videoUrl) {
    throw new Error("No video returned from Sync Lipsync");
  }

  return { videoUrl };
}

/**
 * Provider executor for Latent Sync (fallback)
 */
async function executeLatentSync(inputs: LipsyncInputs): Promise<{ videoUrl: string }> {
  const result = await submitFalJobAndWait<FalLatentSyncResult>({
    endpoint: FAL_ENDPOINTS.latentSync,
    input: {
      video_url: inputs.videoUrl,
      audio_url: inputs.audioUrl,
    },
    timeoutMs: 300_000,
    providerName: "Latent Sync",
  });

  const videoUrl = result.video?.url;
  if (!videoUrl) {
    throw new Error("No video returned from Latent Sync");
  }

  return { videoUrl };
}

/**
 * Default provider definitions with fallback chain.
 * Sync Lipsync 2.0 (primary) → Latent Sync (fallback)
 * Used as fallback if node config doesn't define providers.
 */
const DEFAULT_PROVIDERS: ProviderDef[] = [
  {
    id: "fal-sync-lipsync",
    name: "Sync Lipsync 2.0",
    timeout: 300_000, // 5 minutes
    retries: 1,
    priority: 1,
  },
  {
    id: "fal-latent-sync",
    name: "Latent Sync",
    timeout: 300_000,
    retries: 1,
    priority: 2,
  },
];

/**
 * Lipsync Task with Provider Fallback
 * 
 * Provider chain: Sync Lipsync 2.0 → Latent Sync (fallback)
 * Uses wait.forToken() for zero-compute-cost waiting.
 */
export const lipsyncTask = task({
  id: lipsyncNodeConfig.taskId,
  retry: {
    maxAttempts: 1, // Let provider fallback handle retries
  },
  run: async (payload: TaskPayload) => {
    const startTime = Date.now();

    logger.info("Lipsync task started", {
      nodeId: payload.nodeId,
    });

    // Validate inputs against schema
    const inputs = parseOrThrow(
      lipsyncNodeConfig.inputSchema,
      { ...payload.config, ...payload.inputs },
      "lipsync inputs"
    ) as LipsyncInputs;

    // Get providers from config (config-driven) with local defaults as fallback
    const providers = getProvidersFromConfig(lipsyncNodeConfig, DEFAULT_PROVIDERS);

    // Note: Full provider limits validation requires fetching media metadata (duration, size)
    // which would add latency. Provider validates on their end.
    logger.info("Starting lipsync with provider fallback", {
      videoUrl: inputs.videoUrl,
      audioUrl: inputs.audioUrl,
      providerCount: providers.length,
      providerIds: providers.map((p) => p.id),
      maxVideoDuration: PROVIDER_LIMITS["fal-lipsync"].maxVideoDuration,
    });

    // Execute with provider fallback
    const { result, attempts } = await executeWithProviderFallback<
      LipsyncInputs,
      { videoUrl: string }
    >(
      providers,
      inputs,
      async (provider, input) => {
        logger.info(`Trying provider: ${provider.name}`, { providerId: provider.id });
        
        switch (provider.id) {
          case "fal-sync-lipsync":
            return executeSyncLipsync(input);
          case "fal-latent-sync":
            return executeLatentSync(input);
          default:
            throw new Error(`Unknown provider: ${provider.id}`);
        }
      }
    );

    const durationMs = Date.now() - startTime;
    const creditsUsed = lipsyncNodeConfig.creditEstimate(inputs);
    const successfulProvider = attempts.find((a) => a.success);

    logger.info("Lipsync completed", {
      nodeId: payload.nodeId,
      durationMs,
      creditsUsed,
      provider: successfulProvider?.providerName,
      attemptCount: attempts.length,
    });

    return {
      videoUrl: result.videoUrl,
      creditsUsed,
      durationMs,
      provider: successfulProvider?.providerName,
      providerAttempts: attempts,
    };
  },
});
