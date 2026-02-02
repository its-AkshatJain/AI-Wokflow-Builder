/**
 * Webhook-based fal.ai execution using wait.forToken()
 * 
 * This utility enables zero-compute-cost waiting for AI jobs:
 * 1. Submit job to fal.ai with Trigger.dev webhook URL
 * 2. Task pauses via wait.forToken() - NO compute billing
 * 3. fal.ai calls webhook when job completes
 * 4. Task resumes with the result
 * 
 * This is critical for cost optimization as AI jobs can take minutes.
 */

import { wait, logger } from "@trigger.dev/sdk";
import { fal } from "@fal-ai/client";

// Configure fal client
fal.config({
  credentials: process.env.FAL_KEY,
});

/**
 * Result type from fal.ai webhook callback
 */
export type FalWebhookPayload<T = unknown> = {
  request_id: string;
  status: "OK" | "ERROR";
  payload?: T;
  error?: string;
};

/**
 * Options for submitting a fal.ai job with webhook
 */
export type FalQueueOptions<TInput> = {
  /** fal.ai endpoint ID (e.g., "fal-ai/flux/schnell") */
  endpoint: string;
  /** Input payload for the model */
  input: TInput;
  /** Optional timeout in ms (default: 5 minutes) */
  timeoutMs?: number;
  /** Provider name for logging */
  providerName?: string;
};

/**
 * Submit a job to fal.ai and wait for completion via webhook.
 * 
 * Uses wait.forToken() to pause execution without compute billing.
 * The fal.ai webhook will resume the task when the job completes.
 * 
 * @example
 * ```ts
 * const result = await submitFalJobAndWait<FalImageResult>({
 *   endpoint: "fal-ai/flux/schnell",
 *   input: { prompt: "a cat" },
 *   providerName: "Flux",
 * });
 * ```
 */
export async function submitFalJobAndWait<TOutput, TInput = Record<string, unknown>>(
  options: FalQueueOptions<TInput>
): Promise<TOutput> {
  const { endpoint, input, timeoutMs = 300_000, providerName = "fal.ai" } = options;

  // Convert ms to duration string for Trigger.dev (e.g., "5m", "300s")
  const timeoutSeconds = Math.ceil(timeoutMs / 1000);
  const timeoutDuration = `${timeoutSeconds}s`;

  logger.info(`Submitting job to ${providerName}`, {
    endpoint,
    timeoutMs,
    timeoutDuration,
  });

  // Submit job to fal.ai queue with webhook URL
  // The webhook URL is automatically provided by Trigger.dev's wait.createToken()
  const tokenResult = await wait.createToken({
    timeout: timeoutDuration,
  });

  const { id: tokenId, url: webhookUrl } = tokenResult;

  logger.info(`Created wait token, submitting to fal.ai`, {
    endpoint,
    tokenId,
    hasWebhookUrl: !!webhookUrl,
  });

  try {
    // Log the webhook URL for debugging
    logger.info(`Webhook URL for ${providerName}`, {
      webhookUrl: webhookUrl ? webhookUrl.substring(0, 80) + "..." : "NONE",
      endpoint,
    });

    // Submit to fal.ai queue with webhook
    let queueResult;
    try {
      queueResult = await fal.queue.submit(endpoint, {
        input: input as Record<string, unknown>,
        webhookUrl,
      });
    } catch (submitError) {
      const errorMsg = submitError instanceof Error ? submitError.message : String(submitError);
      logger.error(`Failed to submit to fal.ai queue`, {
        endpoint,
        error: errorMsg,
        webhookUrl: webhookUrl ? "present" : "missing",
      });
      throw new Error(`Failed to submit job to ${providerName}: ${errorMsg}`);
    }

    logger.info(`Job submitted to ${providerName}`, {
      requestId: queueResult.request_id,
      endpoint,
    });

    // Wait for the webhook callback - NO COMPUTE BILLING during this wait
    logger.info(`Waiting for ${providerName} completion via webhook (no compute billing)...`, {
      requestId: queueResult.request_id,
    });

    const webhookResult = await wait.forToken<FalWebhookPayload<TOutput>>(tokenId);

    // Handle the discriminated union result
    if (!webhookResult.ok) {
      logger.error(`Wait token failed for ${providerName}`, {
        requestId: queueResult.request_id,
        error: webhookResult.error.message,
      });
      throw webhookResult.error;
    }

    const payload = webhookResult.output;

    logger.info(`Webhook received from ${providerName}`, {
      requestId: queueResult.request_id,
      status: payload.status,
      hasPayload: !!payload.payload,
    });

    // Check for fal.ai-level errors
    if (payload.status === "ERROR" || !payload.payload) {
      throw new Error(payload.error ?? `${providerName} job failed with no result`);
    }

    return payload.payload;
  } catch (error) {
    // If it's a timeout, provide clear message
    if (error instanceof Error && error.message.includes("timeout")) {
      throw new Error(`${providerName} job timed out after ${timeoutMs / 1000}s`);
    }
    throw error;
  }
}

/**
 * Use fal.subscribe() for synchronous execution.
 * This DOES burn compute while waiting but works reliably.
 * 
 * Used as fallback when webhook mode fails (e.g., in dev environments
 * where Trigger.dev webhook URLs may not be publicly accessible).
 */
export async function submitFalJobSync<TOutput, TInput = Record<string, unknown>>(
  endpoint: string,
  input: TInput,
  providerName = "fal.ai"
): Promise<TOutput> {
  logger.info(`[SYNC] Submitting job to ${providerName} (compute billing during wait)`, {
    endpoint,
  });

  const result = await fal.subscribe(endpoint, {
    input: input as Record<string, unknown>,
  });

  logger.info(`[SYNC] Job completed from ${providerName}`, {
    endpoint,
  });

  return result as TOutput;
}

/**
 * Smart submission: tries webhook mode first, falls back to sync if it fails.
 * 
 * Set FAL_USE_SYNC=true to force synchronous mode (useful if webhooks don't work).
 * Set FAL_USE_WEBHOOK=true to force webhook mode (for testing).
 */
export async function submitFalJobSmart<TOutput, TInput = Record<string, unknown>>(
  options: FalQueueOptions<TInput>
): Promise<TOutput> {
  const { endpoint, input, providerName = "fal.ai" } = options;

  // Check environment flags
  const forceSync = process.env.FAL_USE_SYNC === "true";
  const forceWebhook = process.env.FAL_USE_WEBHOOK === "true";

  if (forceSync && !forceWebhook) {
    logger.info(`Using synchronous mode for ${providerName} (FAL_USE_SYNC=true)`, { endpoint });
    return submitFalJobSync<TOutput, TInput>(endpoint, input, providerName);
  }

  // Try webhook mode first (cost-effective)
  logger.info(`Attempting webhook mode for ${providerName}...`, { endpoint });
  
  try {
    return await submitFalJobAndWait<TOutput, TInput>(options);
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    
    logger.warn(`Webhook mode failed for ${providerName}`, {
      endpoint,
      error: errorMsg,
    });
    
    // If forced webhook mode, don't fall back
    if (forceWebhook) {
      throw error;
    }
    
    // Fall back to sync mode
    logger.info(`Falling back to synchronous mode for ${providerName}`, { endpoint });
    return submitFalJobSync<TOutput, TInput>(endpoint, input, providerName);
  }
}
