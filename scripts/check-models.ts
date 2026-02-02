import "dotenv/config";

async function checkModels() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  const response = await fetch("https://openrouter.ai/api/v1/models", {
    headers: { Authorization: "Bearer " + apiKey },
  });
  const data = (await response.json()) as {
    data: Array<{
      id: string;
      pricing: { prompt: string; completion: string };
    }>;
  };

  const targetModels = [
    "google/gemini-2.5-flash",
    "anthropic/claude-sonnet-4.5",
  ];

  console.log("=== Checking your models ===\n");

  for (const target of targetModels) {
    const model = data.data.find((m) => m.id === target);
    if (model) {
      const promptPrice = parseFloat(model.pricing.prompt);
      const completionPrice = parseFloat(model.pricing.completion);
      const isFree = promptPrice === 0 && completionPrice === 0;
      console.log("Model: " + target);
      console.log("  Found: YES");
      console.log("  Free: " + (isFree ? "YES" : "NO - costs money"));
      console.log("  Prompt price: $" + model.pricing.prompt + "/token");
      console.log("  Completion price: $" + model.pricing.completion + "/token");
      console.log("");
    } else {
      console.log("Model: " + target);
      console.log("  Found: NO - this model ID does not exist!");
      console.log("");
    }
  }

  // Show similar models
  console.log("=== Available Gemini models ===");
  data.data
    .filter((m) => m.id.includes("gemini"))
    .forEach((m) => {
      const isFree =
        parseFloat(m.pricing.prompt) === 0 &&
        parseFloat(m.pricing.completion) === 0;
      console.log("  " + m.id + (isFree ? " (FREE)" : ""));
    });

  console.log("\n=== Available Claude models ===");
  data.data
    .filter((m) => m.id.includes("claude"))
    .forEach((m) => {
      const isFree =
        parseFloat(m.pricing.prompt) === 0 &&
        parseFloat(m.pricing.completion) === 0;
      console.log("  " + m.id + (isFree ? " (FREE)" : ""));
    });
}

checkModels();
