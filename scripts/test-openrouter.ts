/**
 * Test OpenRouter API connection with free model.
 * Run with: pnpm exec tsx scripts/test-openrouter.ts
 */
import "dotenv/config";
import OpenAI from "openai";

async function testOpenRouter() {
  const apiKey = process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    console.error("OPENROUTER_API_KEY not set in .env");
    process.exit(1);
  }

  console.log("Testing OpenRouter API...\n");
  console.log("API Key (first 10 chars):", apiKey.substring(0, 10) + "...");

  const client = new OpenAI({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey,
    timeout: 60_000,
    defaultHeaders: {
      "HTTP-Referer": "https://workflow.app",
      "X-Title": "Workflow Builder Test",
    },
  });

  // Try different models - some may be temporarily unavailable
  const model = "google/gemma-3-27b-it:free";
  console.log("\nModel:", model);
  console.log("Sending test prompt: 'Say hello in 5 words or less'\n");

  const startTime = Date.now();

  try {
    const completion = await client.chat.completions.create({
      model,
      messages: [{ role: "user", content: "Say hello in 5 words or less" }],
      temperature: 0.7,
      max_tokens: 50,
    });

    const duration = Date.now() - startTime;

    console.log("SUCCESS!");
    console.log("Response:", completion.choices[0]?.message?.content);
    console.log("Duration:", duration, "ms");
    console.log("Usage:", completion.usage);
  } catch (error) {
    const duration = Date.now() - startTime;
    console.error("\nFAILED after", duration, "ms");
    
    if (error instanceof OpenAI.APIError) {
      console.error("Status:", error.status);
      console.error("Message:", error.message);
      console.error("Code:", error.code);
      console.error("Type:", error.type);
    } else {
      console.error("Error:", error);
    }
    process.exit(1);
  }
}

testOpenRouter();
