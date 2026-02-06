import { defineConfig } from "@trigger.dev/sdk";
import { ffmpeg } from "@trigger.dev/build/extensions/core";

export default defineConfig({
  project: "proj_wdxzfhzgsounoncwxfrz",
  runtime: "node",
  logLevel: "log",
  maxDuration: 300, // 5 minutes max per task
  retries: {
    enabledInDev: true,
    default: {
      maxAttempts: 3,
      minTimeoutInMs: 1000,
      maxTimeoutInMs: 10000,
      factor: 2,
      randomize: true,
    },
  },
  dirs: ["trigger"],
  // Build configuration for FFmpeg
  build: {
    // Install FFmpeg in the build environment
    extensions: [ffmpeg()],
    // fluent-ffmpeg needs to be external
    external: ["fluent-ffmpeg"],
  },
});
