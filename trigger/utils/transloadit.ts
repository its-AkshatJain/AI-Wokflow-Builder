import { logger } from "@trigger.dev/sdk";
import crypto from "crypto";

// These match the variable names in .env
const TRANSLOADIT_AUTH_KEY = process.env.TRANSLOADIT_KEY;
const TRANSLOADIT_AUTH_SECRET = process.env.TRANSLOADIT_SECRET;

/**
 * Create signature for Transloadit request.
 * Format: "sha384:HEXDIGEST" (Transloadit requires the algorithm prefix)
 */
function createSignature(params: string): string {
  if (!TRANSLOADIT_AUTH_SECRET) {
    throw new Error("TRANSLOADIT_SECRET not set in environment variables");
  }
  const hash = crypto
    .createHmac("sha384", TRANSLOADIT_AUTH_SECRET)
    .update(params)
    .digest("hex");
  // Transloadit requires the algorithm prefix for SHA-384
  return `sha384:${hash}`;
}

/**
 * Get expiry timestamp for Transloadit (10 minutes from now).
 */
function getExpiry(): string {
  const date = new Date(Date.now() + 10 * 60 * 1000);
  return date.toISOString();
}

/**
 * Upload a buffer to Transloadit and get the CDN URL.
 * 
 * @param buffer - File buffer to upload
 * @param filename - Filename for the upload
 * @param mimeType - MIME type of the file
 * @returns CDN URL of the uploaded file
 */
export async function uploadToTransloadit(
  buffer: Uint8Array,
  filename: string,
  mimeType: string
): Promise<{ url: string; assemblyId: string }> {
  if (!TRANSLOADIT_AUTH_KEY) {
    throw new Error("TRANSLOADIT_KEY not set in environment variables");
  }

  logger.info("Uploading to Transloadit...", { filename, mimeType });

  // Create params for the assembly
  const params = JSON.stringify({
    auth: {
      key: TRANSLOADIT_AUTH_KEY,
      expires: getExpiry(),
    },
    steps: {
      ":original": {
        robot: "/upload/handle",
      },
    },
  });

  const signature = createSignature(params);

  // Create FormData for multipart upload
  const formData = new FormData();
  formData.append("params", params);
  formData.append("signature", signature);
  
  // Convert Uint8Array to a new ArrayBuffer for Blob compatibility
  const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
  formData.append("file", blob, filename);

  // Submit assembly
  const response = await fetch("https://api2.transloadit.com/assemblies", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Transloadit upload failed: ${response.status} - ${text}`);
  }

  const result = await response.json() as {
    ok: string;
    assembly_id: string;
    assembly_ssl_url: string;
    uploads?: Array<{ ssl_url: string }>;
    results?: { ":original"?: Array<{ ssl_url: string }> };
  };

  logger.debug("Transloadit response", { 
    ok: result.ok, 
    assemblyId: result.assembly_id 
  });

  // If assembly is still executing, poll for completion
  if (result.ok === "ASSEMBLY_EXECUTING") {
    return await pollAssembly(result.assembly_ssl_url);
  }

  // Get the uploaded file URL
  const uploadedFile = result.uploads?.[0] ?? result.results?.[":original"]?.[0];
  if (!uploadedFile?.ssl_url) {
    throw new Error("Transloadit response missing file URL");
  }

  logger.info("Upload complete", { url: uploadedFile.ssl_url });

  return {
    url: uploadedFile.ssl_url,
    assemblyId: result.assembly_id,
  };
}

/**
 * Poll Transloadit assembly until complete.
 */
async function pollAssembly(
  assemblyUrl: string,
  maxAttempts = 30,
  intervalMs = 2000
): Promise<{ url: string; assemblyId: string }> {
  logger.info("Polling assembly for completion...", { assemblyUrl });

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));

    const response = await fetch(assemblyUrl);
    if (!response.ok) {
      throw new Error(`Failed to poll assembly: ${response.status}`);
    }

    const result = await response.json() as {
      ok: string;
      assembly_id: string;
      uploads?: Array<{ ssl_url: string }>;
      results?: { ":original"?: Array<{ ssl_url: string }> };
      error?: string;
    };

    if (result.ok === "ASSEMBLY_COMPLETED") {
      const uploadedFile = result.uploads?.[0] ?? result.results?.[":original"]?.[0];
      if (!uploadedFile?.ssl_url) {
        throw new Error("Transloadit response missing file URL after completion");
      }

      logger.info("Assembly completed", { url: uploadedFile.ssl_url });
      return {
        url: uploadedFile.ssl_url,
        assemblyId: result.assembly_id,
      };
    }

    if (result.ok === "REQUEST_ABORTED" || result.error) {
      throw new Error(`Assembly failed: ${result.error ?? result.ok}`);
    }

    logger.debug(`Assembly status: ${result.ok}, attempt ${attempt + 1}/${maxAttempts}`);
  }

  throw new Error("Assembly polling timed out");
}

/**
 * Get MIME type from format.
 */
export function getMimeType(format: string): string {
  const mimeTypes: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    avif: "image/avif",
    mp4: "video/mp4",
    webm: "video/webm",
    mp3: "audio/mpeg",
    wav: "audio/wav",
  };
  return mimeTypes[format.toLowerCase()] ?? "application/octet-stream";
}
