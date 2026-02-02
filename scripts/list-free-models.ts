/**
 * Script to list free models available on OpenRouter.
 * Run with: npx tsx scripts/list-free-models.ts
 */

import "dotenv/config";

async function listFreeModels() {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    console.error("❌ OPENROUTER_API_KEY environment variable not set");
    console.log("   Make sure your .env file has OPENROUTER_API_KEY=your_key");
    process.exit(1);
  }

  console.log("Fetching models from OpenRouter...\n");

  try {
    const response = await fetch("https://openrouter.ai/api/v1/models", {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    });

    if (!response.ok) {
      console.error("Failed to fetch models:", response.statusText);
      process.exit(1);
    }

    const data = (await response.json()) as {
      data: Array<{
        id: string;
        name: string;
        pricing: {
          prompt: string;
          completion: string;
        };
        context_length?: number;
        top_provider?: {
          max_completion_tokens?: number;
        };
      }>;
    };

    // Filter for free models (pricing is "0" for both prompt and completion)
    const freeModels = data.data.filter(
      (model) =>
        model.pricing &&
        (model.pricing.prompt === "0" ||
          parseFloat(model.pricing.prompt) === 0) &&
        (model.pricing.completion === "0" ||
          parseFloat(model.pricing.completion) === 0)
    );

    console.log("========================================");
    console.log(`   FREE OPENROUTER MODELS (${freeModels.length} total)`);
    console.log("========================================\n");

    // Sort by name for easier reading
    freeModels.sort((a, b) => a.id.localeCompare(b.id));

    freeModels.forEach((model, index) => {
      console.log(`${index + 1}. ${model.id}`);
      console.log(`   Name: ${model.name}`);
      if (model.context_length) {
        console.log(
          `   Context: ${model.context_length.toLocaleString()} tokens`
        );
      }
      console.log("");
    });

    console.log("========================================");
    console.log("\nTo use a model, update VALID_MODELS in trigger/nodes/llm.ts");
    console.log("and the config in src/workflows/nodes/llm/config.ts");
  } catch (error) {
    console.error("Error fetching OpenRouter models:", error);
    process.exit(1);
  }
}

listFreeModels();
