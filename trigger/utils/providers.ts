import { logger } from "@trigger.dev/sdk";
import type { ProviderDef } from "../../src/workflows/nodes/types";
import type { NodeConfig } from "../../src/workflows/nodes/types";

/**
 * Result of a provider attempt.
 */
export type ProviderAttemptResult = {
  providerId: string;
  providerName: string;
  success: boolean;
  durationMs: number;
  error?: string;
  result?: unknown;
};

/**
 * Get providers from node config with fallback to default providers.
 * This enables config-driven provider order while allowing local defaults.
 * 
 * @param nodeConfig - The node configuration containing providers
 * @param defaultProviders - Fallback providers if config has none defined
 * @returns Array of provider definitions sorted by priority
 */
export function getProvidersFromConfig(
  nodeConfig: Pick<NodeConfig, "providers">,
  defaultProviders: ProviderDef[]
): ProviderDef[] {
  const providers = nodeConfig.providers?.length 
    ? nodeConfig.providers 
    : defaultProviders;
  
  // Sort by priority (lower = first)
  return [...providers].sort((a, b) => (a.priority ?? 999) - (b.priority ?? 999));
}

/**
 * Execute a function with provider fallback chain.
 * Tries each provider in order until one succeeds.
 */
export async function executeWithProviderFallback<TInput, TOutput>(
  providers: ProviderDef[],
  input: TInput,
  executor: (provider: ProviderDef, input: TInput) => Promise<TOutput>
): Promise<{ result: TOutput; attempts: ProviderAttemptResult[] }> {
  const attempts: ProviderAttemptResult[] = [];

  // Sort providers by priority (lower = first)
  const sortedProviders = [...providers].sort(
    (a, b) => (a.priority ?? 999) - (b.priority ?? 999)
  );

  for (const provider of sortedProviders) {
    const startTime = Date.now();

    for (let attempt = 0; attempt <= provider.retries; attempt++) {
      try {
        logger.info(`Trying provider ${provider.name}`, {
          providerId: provider.id,
          attempt: attempt + 1,
          maxAttempts: provider.retries + 1,
        });

        // Create timeout promise
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(
            () => reject(new Error(`Provider ${provider.name} timed out after ${provider.timeout}ms`)),
            provider.timeout
          );
        });

        // Race between execution and timeout
        const result = await Promise.race([
          executor(provider, input),
          timeoutPromise,
        ]);

        const durationMs = Date.now() - startTime;

        attempts.push({
          providerId: provider.id,
          providerName: provider.name,
          success: true,
          durationMs,
          result,
        });

        logger.info(`Provider ${provider.name} succeeded`, {
          providerId: provider.id,
          durationMs,
        });

        return { result, attempts };
      } catch (error) {
        const durationMs = Date.now() - startTime;
        const errorMessage = error instanceof Error ? error.message : String(error);

        logger.warn(`Provider ${provider.name} failed`, {
          providerId: provider.id,
          attempt: attempt + 1,
          error: errorMessage,
          durationMs,
        });

        // Only record attempt on final retry
        if (attempt === provider.retries) {
          attempts.push({
            providerId: provider.id,
            providerName: provider.name,
            success: false,
            durationMs,
            error: errorMessage,
          });
        }
      }
    }
  }

  // All providers failed
  const providerNames = sortedProviders.map((p) => p.name).join(", ");
  throw new Error(`All providers failed: ${providerNames}. Attempts: ${JSON.stringify(attempts)}`);
}

/**
 * Simple provider executor for HTTP-based providers.
 */
export async function httpProviderExecutor<TInput, TOutput>(
  url: string,
  method: "GET" | "POST" | "PUT" = "POST",
  headers: Record<string, string> = {}
) {
  return async (_provider: ProviderDef, input: TInput): Promise<TOutput> => {
    const response = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: method !== "GET" ? JSON.stringify(input) : undefined,
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`HTTP ${response.status}: ${text}`);
    }

    return response.json() as Promise<TOutput>;
  };
}
