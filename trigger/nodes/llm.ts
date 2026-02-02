import { task, logger } from "@trigger.dev/sdk";
import OpenAI from "openai";
import { GoogleGenAI } from "@google/genai";
import { llmNodeConfig } from "../../src/workflows/nodes/llm/config";
import { parseOrThrow } from "../utils/validation";
import { executeWithProviderFallback, getProvidersFromConfig } from "../utils/providers";
import type { ProviderDef } from "../../src/workflows/nodes/types";

/**
 * Valid OpenRouter model IDs (FREE models) - must match config.
 * Updated Jan 2026 - model IDs change frequently on OpenRouter.
 */
const VALID_MODELS = [
  // Text-only models
  "arcee-ai/trinity-large-preview:free",
  "arcee-ai/trinity-mini:free",
  "tngtech/tng-r1t-chimera:free",
  // Multimodal models (support images)
  "allenai/molmo-2-8b:free",
  "nvidia/nemotron-nano-12b-v2-vl:free",
] as const;

/**
 * Models that support image/vision input.
 */
const MULTIMODAL_MODELS: string[] = [
  "allenai/molmo-2-8b:free",
  "nvidia/nemotron-nano-12b-v2-vl:free",
];

const DEFAULT_MULTIMODAL_MODEL = "allenai/molmo-2-8b:free";

/**
 * Fetch and log free models available on OpenRouter.
 * Call this function to see which models you can use for free.
 */
export async function logFreeOpenRouterModels() {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    console.error("OPENROUTER_API_KEY environment variable not set");
    return;
  }

  try {
    const response = await fetch("https://openrouter.ai/api/v1/models", {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });

    if (!response.ok) {
      console.error("Failed to fetch models:", response.statusText);
      return;
    }

    const data = await response.json() as {
      data: Array<{
        id: string;
        name: string;
        pricing: {
          prompt: string;
          completion: string;
        };
        context_length?: number;
      }>;
    };

    // Filter for free models (pricing is "0" for both prompt and completion)
    const freeModels = data.data.filter(
      (model) =>
        model.pricing &&
        (model.pricing.prompt === "0" || parseFloat(model.pricing.prompt) === 0) &&
        (model.pricing.completion === "0" || parseFloat(model.pricing.completion) === 0)
    );

    console.log("\n========== FREE OPENROUTER MODELS ==========");
    console.log(`Found ${freeModels.length} free models:\n`);

    freeModels.forEach((model) => {
      console.log(`  ID: ${model.id}`);
      console.log(`  Name: ${model.name}`);
      if (model.context_length) {
        console.log(`  Context: ${model.context_length.toLocaleString()} tokens`);
      }
      console.log("");
    });

    console.log("=============================================\n");

    return freeModels;
  } catch (error) {
    console.error("Error fetching OpenRouter models:", error);
  }
}

// Uncomment the line below to log free models when this file is loaded:
// logFreeOpenRouterModels();

const DEFAULT_MODEL = "arcee-ai/trinity-large-preview:free";

/**
 * Payload for LLM task.
 */
type TaskPayload = {
  nodeId: string;
  nodeType: string;
  inputs: Record<string, unknown>;
  config: Record<string, unknown>;
};

/**
 * Validated inputs type for LLM providers
 */
type LLMInputs = {
  prompt: string;
  system?: string;
  images?: string[];
  model: string;
  temperature: number;
  maxTokens: number;
};

/**
 * Output type for LLM providers
 */
type LLMOutput = {
  text: string;
  model: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
};

/**
 * Create OpenAI client configured for OpenRouter.
 * Free models can be slow, so we set a generous timeout.
 */
function createOpenRouterClient() {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY environment variable not set");
  }

  return new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey,
    timeout: 120_000, // 2 minutes - free models can be slow
    defaultHeaders: {
      "HTTP-Referer": process.env.APP_URL ?? "https://workflow.app",
      "X-Title": "Workflow Builder",
    },
  });
}

/**
 * Create Google GenAI client for Gemini API (fallback).
 * Uses official @google/genai SDK.
 */
function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GOOGLE_GEMINI_API_KEY;

  if (!apiKey) {
    return null; // No Gemini key - can't use as fallback
  }

  return new GoogleGenAI({ apiKey });
}

// Gemini model to use as fallback (free tier)
// gemini-2.0-flash is fast and free, supports text + images
const GEMINI_FALLBACK_MODEL = "gemini-2.0-flash";
const GEMINI_VISION_MODEL = "gemini-2.0-flash"; // Same model supports vision

/**
 * Provider executor for OpenRouter
 */
async function executeOpenRouter(inputs: LLMInputs): Promise<LLMOutput> {
  const openRouterClient = createOpenRouterClient();
  
  // Build messages array
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];
  const hasImages = inputs.images && inputs.images.length > 0;

  // Add system message if provided
  if (inputs.system) {
    messages.push({ role: "system", content: inputs.system });
  }

  // Handle multimodal (text + images) vs text-only
  if (hasImages) {
    const content: OpenAI.Chat.ChatCompletionContentPart[] = [
      { type: "text", text: inputs.prompt },
    ];

    for (const imageUrl of inputs.images!) {
      content.push({
        type: "image_url",
        image_url: { url: imageUrl },
      });
    }

    messages.push({ role: "user", content });
  } else {
    messages.push({ role: "user", content: inputs.prompt });
  }

  logger.info("Calling OpenRouter API", { model: inputs.model, messageCount: messages.length });

  const completion = await openRouterClient.chat.completions.create({
    model: inputs.model,
    messages,
    temperature: inputs.temperature,
    max_tokens: inputs.maxTokens,
  });

  const responseText = completion.choices[0]?.message?.content ?? "";
  const usage = completion.usage;

  return {
    text: responseText,
    model: inputs.model,
    usage: usage
      ? {
          promptTokens: usage.prompt_tokens,
          completionTokens: usage.completion_tokens,
          totalTokens: usage.total_tokens,
        }
      : undefined,
  };
}

/**
 * Provider executor for Google Gemini
 */
async function executeGemini(inputs: LLMInputs): Promise<LLMOutput> {
  const geminiClient = createGeminiClient();
  
  if (!geminiClient) {
    throw new Error("GOOGLE_GEMINI_API_KEY environment variable not set");
  }

  const hasImages = inputs.images && inputs.images.length > 0;
  const usedModel = hasImages ? GEMINI_VISION_MODEL : GEMINI_FALLBACK_MODEL;

  logger.info("Calling Gemini API", { model: usedModel, hasImages });

  // Build Gemini content - supports text and images
  type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } } | { fileData: { mimeType: string; fileUri: string } };
  const geminiContents: GeminiPart[] = [];

  // Add system prompt if provided
  if (inputs.system) {
    geminiContents.push({ text: `System: ${inputs.system}\n\n` });
  }

  // Add user prompt
  geminiContents.push({ text: inputs.prompt });

  // Add images if present (as URLs)
  if (hasImages && inputs.images) {
    for (const imageUrl of inputs.images) {
      geminiContents.push({
        fileData: {
          mimeType: "image/jpeg",
          fileUri: imageUrl,
        },
      });
    }
  }

  const geminiResponse = await geminiClient.models.generateContent({
    model: usedModel,
    contents: geminiContents,
    config: {
      temperature: inputs.temperature,
      maxOutputTokens: inputs.maxTokens,
    },
  });

  const geminiText = geminiResponse.text ?? "";

  return {
    text: geminiText,
    model: usedModel,
    usage: geminiResponse.usageMetadata
      ? {
          promptTokens: geminiResponse.usageMetadata.promptTokenCount ?? 0,
          completionTokens: geminiResponse.usageMetadata.candidatesTokenCount ?? 0,
          totalTokens: geminiResponse.usageMetadata.totalTokenCount ?? 0,
        }
      : undefined,
  };
}

/**
 * Default provider definitions with fallback chain.
 * OpenRouter (primary) → Gemini (fallback)
 * Used as fallback if node config doesn't define providers.
 */
const DEFAULT_PROVIDERS: ProviderDef[] = [
  {
    id: "openrouter",
    name: "OpenRouter",
    timeout: 120_000,
    retries: 2,
    priority: 1,
  },
  {
    id: "gemini",
    name: "Google Gemini",
    timeout: 60_000,
    retries: 1,
    priority: 2,
  },
];

/**
 * LLM Task with Provider Fallback
 * 
 * Provider chain: OpenRouter → Google Gemini (fallback)
 * Uses the unified executeWithProviderFallback pattern for consistent provider handling.
 * Supports multimodal (text + images) for vision-capable models.
 */
export const llmTask = task({
  id: llmNodeConfig.taskId,
  retry: {
    maxAttempts: 1, // Let provider fallback handle retries
  },
  queue: {
    concurrencyLimit: 10, // Allow multiple LLM tasks to run in parallel
  },
  run: async (payload: TaskPayload) => {
    const startTime = Date.now();

    logger.info("=== LLM TASK STARTED ===", { 
      nodeId: payload.nodeId,
      configModel: payload.config?.model,
      inputsPrompt: (payload.inputs?.prompt as string)?.substring(0, 50),
    });

    // Merge config and inputs
    const rawInput = { ...payload.config, ...payload.inputs };

    // Validate inputs using schema
    const inputs = parseOrThrow(
      llmNodeConfig.inputSchema,
      rawInput,
      "llm inputs"
    );

    // Ensure valid model (schema catch should handle this, but double-check)
    const isValidModel = VALID_MODELS.includes(inputs.model as typeof VALID_MODELS[number]);
    let model = isValidModel ? inputs.model : DEFAULT_MODEL;

    if (!isValidModel) {
      logger.warn("Invalid model replaced with default", {
        original: inputs.model,
        replacement: model,
      });
    }

    const hasImages = inputs.images && inputs.images.length > 0;
    const isMultimodalModel = MULTIMODAL_MODELS.includes(model);

    // Auto-switch to multimodal model if images provided but text-only model selected
    if (hasImages && !isMultimodalModel) {
      logger.warn("Images provided but text-only model selected - switching to multimodal model", {
        originalModel: model,
        newModel: DEFAULT_MULTIMODAL_MODEL,
        imageCount: inputs.images?.length ?? 0,
      });
      model = DEFAULT_MULTIMODAL_MODEL;
    }

    // Get providers from config (config-driven) with local defaults as fallback
    const providers = getProvidersFromConfig(llmNodeConfig, DEFAULT_PROVIDERS);

    logger.info("LLM request with provider fallback", {
      model,
      promptLength: inputs.prompt.length,
      hasSystem: !!inputs.system,
      imageCount: inputs.images?.length ?? 0,
      mode: hasImages ? "multimodal" : "text-only",
      isMultimodalModel: MULTIMODAL_MODELS.includes(model),
      providerCount: providers.length,
      providerIds: providers.map((p) => p.id),
    });

    // Prepare LLM inputs
    const llmInputs: LLMInputs = {
      prompt: inputs.prompt,
      system: inputs.system,
      images: inputs.images,
      model,
      temperature: inputs.temperature,
      maxTokens: inputs.maxTokens,
    };

    // Execute with provider fallback
    const { result, attempts } = await executeWithProviderFallback<LLMInputs, LLMOutput>(
      providers,
      llmInputs,
      async (provider, input) => {
        logger.info(`Trying provider: ${provider.name}`, { providerId: provider.id });

        switch (provider.id) {
          case "openrouter":
            return executeOpenRouter(input);
          case "gemini":
            return executeGemini(input);
          default:
            throw new Error(`Unknown provider: ${provider.id}`);
        }
      }
    );

    const durationMs = Date.now() - startTime;
    const creditsUsed = llmNodeConfig.creditEstimate({ model: result.model });
    const successfulProvider = attempts.find((a) => a.success);

    if (!result.text) {
      logger.warn("Empty response from LLM", {
        provider: successfulProvider?.providerName,
        model: result.model,
      });
    }

    logger.info("LLM task completed", {
      nodeId: payload.nodeId,
      durationMs,
      creditsUsed,
      outputLength: result.text.length,
      provider: successfulProvider?.providerName,
      model: result.model,
      attemptCount: attempts.length,
      usage: result.usage,
    });

    return {
      text: result.text,
      usage: result.usage,
      creditsUsed,
      durationMs,
      provider: successfulProvider?.providerName,
      model: result.model,
      providerAttempts: attempts,
    };
  },
});
