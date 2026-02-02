import { task, logger } from "@trigger.dev/sdk";
import { ttsNodeConfig } from "../../src/workflows/nodes/tts/config";
import { parseOrThrow } from "../utils/validation";
import { submitFalJobAndWait } from "../utils/webhook-fal";
import { validateTTSInputs, PROVIDER_LIMITS } from "../utils/provider-limits";
import { executeWithProviderFallback, getProvidersFromConfig } from "../utils/providers";
import type { ProviderDef } from "../../src/workflows/nodes/types";

/**
 * fal.ai endpoint IDs for TTS providers
 */
const FAL_ENDPOINTS = {
  elevenlabs: "fal-ai/elevenlabs/tts/eleven-v3",
  f5tts: "fal-ai/f5-tts",
} as const;

/**
 * Payload for TTS task.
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
type FalElevenLabsResult = {
  audio: { url: string };
};

type FalF5TTSResult = {
  audio_url: { url: string };
};

/**
 * Validated inputs type
 */
type TTSInputs = {
  text: string;
  referenceAudio?: string;
};

/**
 * Provider executor for ElevenLabs V3
 */
async function executeElevenLabs(inputs: TTSInputs): Promise<{ audioUrl: string }> {
  const result = await submitFalJobAndWait<FalElevenLabsResult>({
    endpoint: FAL_ENDPOINTS.elevenlabs,
    input: {
      text: inputs.text,
      voice: "Rachel",
      stability: 0.5,
      similarity_boost: 0.75,
      speed: 1,
    },
    timeoutMs: 60_000,
    providerName: "ElevenLabs V3",
  });

  const audioUrl = result.audio?.url;
  if (!audioUrl) {
    throw new Error("No audio returned from ElevenLabs");
  }

  return { audioUrl };
}

/**
 * Provider executor for F5-TTS (fallback)
 */
async function executeF5TTS(inputs: TTSInputs): Promise<{ audioUrl: string }> {
  const result = await submitFalJobAndWait<FalF5TTSResult>({
    endpoint: FAL_ENDPOINTS.f5tts,
    input: {
      gen_text: inputs.text,
      ref_audio_url: inputs.referenceAudio,
      model_type: "F5-TTS",
    },
    timeoutMs: 60_000,
    providerName: "F5-TTS",
  });

  const audioUrl = result.audio_url?.url;
  if (!audioUrl) {
    throw new Error("No audio returned from F5-TTS");
  }

  return { audioUrl };
}

/**
 * Default provider definitions with fallback chain.
 * ElevenLabs V3 (primary) → F5-TTS (fallback)
 * Used as fallback if node config doesn't define providers.
 */
const DEFAULT_PROVIDERS: ProviderDef[] = [
  {
    id: "fal-elevenlabs-v3",
    name: "ElevenLabs V3",
    timeout: 60_000,
    retries: 1,
    priority: 1,
  },
  {
    id: "fal-f5-tts",
    name: "F5-TTS",
    timeout: 60_000,
    retries: 1,
    priority: 2,
  },
];

/**
 * Text-to-Speech Task with Provider Fallback
 * 
 * Provider chain: ElevenLabs V3 → F5-TTS (fallback)
 * Uses wait.forToken() for zero-compute-cost waiting.
 */
export const ttsTask = task({
  id: ttsNodeConfig.taskId,
  retry: {
    maxAttempts: 1, // Let provider fallback handle retries
  },
  run: async (payload: TaskPayload) => {
    const startTime = Date.now();

    logger.info("TTS task started", {
      nodeId: payload.nodeId,
    });

    // Validate inputs against schema
    const inputs = parseOrThrow(
      ttsNodeConfig.inputSchema,
      { ...payload.config, ...payload.inputs },
      "tts inputs"
    ) as TTSInputs;

    // Validate against provider-specific limits BEFORE execution
    const limitsValidation = validateTTSInputs("fal-f5-tts", {
      text: inputs.text,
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
    const providers = getProvidersFromConfig(ttsNodeConfig, DEFAULT_PROVIDERS);

    logger.info("Starting TTS with provider fallback", {
      textLength: inputs.text.length,
      providerCount: providers.length,
      providerIds: providers.map((p) => p.id),
      maxTextLength: PROVIDER_LIMITS["fal-f5-tts"].maxTextLength,
    });

    // Execute with provider fallback
    const { result, attempts } = await executeWithProviderFallback<
      TTSInputs,
      { audioUrl: string }
    >(
      providers,
      inputs,
      async (provider, input) => {
        logger.info(`Trying provider: ${provider.name}`, { providerId: provider.id });
        
        switch (provider.id) {
          case "fal-elevenlabs-v3":
            return executeElevenLabs(input);
          case "fal-f5-tts":
            return executeF5TTS(input);
          default:
            throw new Error(`Unknown provider: ${provider.id}`);
        }
      }
    );

    const durationMs = Date.now() - startTime;
    const creditsUsed = ttsNodeConfig.creditEstimate(inputs);
    const successfulProvider = attempts.find((a) => a.success);

    logger.info("TTS completed", {
      nodeId: payload.nodeId,
      durationMs,
      creditsUsed,
      provider: successfulProvider?.providerName,
      attemptCount: attempts.length,
    });

    return {
      audioUrl: result.audioUrl,
      creditsUsed,
      durationMs,
      provider: successfulProvider?.providerName,
      providerAttempts: attempts,
    };
  },
});
