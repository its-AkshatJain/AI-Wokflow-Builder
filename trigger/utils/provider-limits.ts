/**
 * Provider Limits Validation Utility
 * 
 * Validates inputs against provider-specific constraints BEFORE job submission.
 * This ensures invalid inputs are rejected early with clear error messages.
 */

import { z } from "zod";

/**
 * Size in bytes helpers
 */
const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;

/**
 * Duration in seconds helpers
 */
const SECONDS = 1;
const MINUTES = 60 * SECONDS;

/**
 * Provider-specific limits for different media types
 */
export const PROVIDER_LIMITS = {
  // Image Generation Providers
  "fal-flux": {
    name: "FLUX.1 (fal.ai)",
    maxPromptLength: 2000,
    supportedResolutions: ["1024x1024", "1024x768", "768x1024", "1280x720", "720x1280"],
    maxOutputWidth: 1280,
    maxOutputHeight: 1280,
  },
  "fal-recraft": {
    name: "Recraft V3 (fal.ai)",
    maxPromptLength: 2000,
    supportedResolutions: ["1024x1024", "1365x1024", "1024x1365", "1536x1024", "1024x1536"],
    maxOutputWidth: 1536,
    maxOutputHeight: 1536,
  },
  
  // Video Generation Providers
  "fal-seedance": {
    name: "Seedance 1.5 Pro (fal.ai)",
    maxPromptLength: 2000,
    maxInputImageSize: 10 * MB,
    supportedInputFormats: ["image/jpeg", "image/png", "image/webp"],
    maxInputResolution: { width: 1920, height: 1080 },
    supportedAspectRatios: ["16:9", "9:16", "1:1"],
    supportedDurations: [5], // seconds
    maxOutputDuration: 5 * SECONDS,
  },
  "fal-kling": {
    name: "Kling Video 1.6 (fal.ai)",
    maxPromptLength: 2500,
    maxInputImageSize: 20 * MB,
    supportedInputFormats: ["image/jpeg", "image/png", "image/webp"],
    maxInputResolution: { width: 1920, height: 1080 },
    supportedAspectRatios: ["16:9", "9:16", "1:1"],
    supportedDurations: [5, 10], // seconds
    maxOutputDuration: 10 * SECONDS,
  },
  
  // TTS Providers
  "fal-f5-tts": {
    name: "F5-TTS (fal.ai)",
    maxTextLength: 5000,
    maxReferenceAudioSize: 50 * MB,
    maxReferenceAudioDuration: 30 * SECONDS,
    supportedAudioFormats: ["audio/wav", "audio/mp3", "audio/mpeg", "audio/ogg"],
  },
  "fal-mms-tts": {
    name: "MMS-TTS (fal.ai)",
    maxTextLength: 10000,
    supportedLanguages: ["eng", "spa", "fra", "deu", "ita", "por", "rus", "zho", "jpn", "kor"],
  },
  
  // Lipsync Providers
  "fal-lipsync": {
    name: "Lipsync (fal.ai)",
    maxVideoSize: 100 * MB,
    maxAudioSize: 50 * MB,
    maxVideoDuration: 60 * SECONDS,
    maxAudioDuration: 60 * SECONDS,
    supportedVideoFormats: ["video/mp4", "video/webm"],
    supportedAudioFormats: ["audio/wav", "audio/mp3", "audio/mpeg"],
    maxVideoResolution: { width: 1920, height: 1080 },
  },
  
  // Video Edit Providers
  "fal-video-edit": {
    name: "Video Edit (fal.ai)",
    maxVideoSize: 500 * MB,
    maxVideoDuration: 5 * MINUTES,
    supportedVideoFormats: ["video/mp4", "video/webm"],
    maxVideoResolution: { width: 1920, height: 1080 },
  },
  
  // Image Processing
  "transloadit-crop": {
    name: "Transloadit Crop",
    maxImageSize: 100 * MB,
    supportedFormats: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    maxResolution: { width: 10000, height: 10000 },
  },
  
  // Audio Processing
  "transloadit-audio": {
    name: "Transloadit Audio",
    maxAudioSize: 500 * MB,
    maxAudioDuration: 60 * MINUTES,
    supportedFormats: ["audio/wav", "audio/mp3", "audio/mpeg", "audio/ogg", "audio/flac"],
  },
  
  // LLM Providers
  "openrouter-llm": {
    name: "OpenRouter LLM",
    maxPromptTokens: 8192,
    maxOutputTokens: 4096,
    maxTotalTokens: 16384,
  },
} as const;

export type ProviderId = keyof typeof PROVIDER_LIMITS;

/**
 * Validation result type
 */
export type ValidationResult = 
  | { valid: true }
  | { valid: false; error: string; field?: string };

/**
 * Media metadata for validation
 */
export type MediaMetadata = {
  sizeBytes?: number;
  durationSeconds?: number;
  width?: number;
  height?: number;
  mimeType?: string;
};

/**
 * Validate file size against provider limit
 */
export function validateFileSize(
  sizeBytes: number,
  maxBytes: number,
  fieldName: string
): ValidationResult {
  if (sizeBytes > maxBytes) {
    const sizeMB = (sizeBytes / MB).toFixed(2);
    const maxMB = (maxBytes / MB).toFixed(2);
    return {
      valid: false,
      error: `${fieldName} size (${sizeMB} MB) exceeds maximum allowed (${maxMB} MB)`,
      field: fieldName,
    };
  }
  return { valid: true };
}

/**
 * Validate duration against provider limit
 */
export function validateDuration(
  durationSeconds: number,
  maxSeconds: number,
  fieldName: string
): ValidationResult {
  if (durationSeconds > maxSeconds) {
    const formatDuration = (s: number) => {
      if (s >= 60) return `${Math.floor(s / 60)}m ${s % 60}s`;
      return `${s}s`;
    };
    return {
      valid: false,
      error: `${fieldName} duration (${formatDuration(durationSeconds)}) exceeds maximum allowed (${formatDuration(maxSeconds)})`,
      field: fieldName,
    };
  }
  return { valid: true };
}

/**
 * Validate resolution against provider limit
 */
export function validateResolution(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number,
  fieldName: string
): ValidationResult {
  if (width > maxWidth || height > maxHeight) {
    return {
      valid: false,
      error: `${fieldName} resolution (${width}x${height}) exceeds maximum allowed (${maxWidth}x${maxHeight})`,
      field: fieldName,
    };
  }
  return { valid: true };
}

/**
 * Validate text length against provider limit
 */
export function validateTextLength(
  text: string,
  maxLength: number,
  fieldName: string
): ValidationResult {
  if (text.length > maxLength) {
    return {
      valid: false,
      error: `${fieldName} length (${text.length} characters) exceeds maximum allowed (${maxLength} characters)`,
      field: fieldName,
    };
  }
  return { valid: true };
}

/**
 * Validate MIME type against supported formats
 */
export function validateMimeType(
  mimeType: string,
  supportedFormats: readonly string[],
  fieldName: string
): ValidationResult {
  if (!supportedFormats.includes(mimeType)) {
    return {
      valid: false,
      error: `${fieldName} format (${mimeType}) is not supported. Supported formats: ${supportedFormats.join(", ")}`,
      field: fieldName,
    };
  }
  return { valid: true };
}

/**
 * Combine multiple validation results
 */
export function combineValidations(...results: ValidationResult[]): ValidationResult {
  for (const result of results) {
    if (!result.valid) {
      return result;
    }
  }
  return { valid: true };
}

/**
 * Node-specific validation functions
 */

/**
 * Validate video generation inputs
 */
export function validateVideoGenInputs(
  providerId: "fal-seedance" | "fal-kling",
  inputs: {
    prompt: string;
    startFrame?: MediaMetadata;
  }
): ValidationResult {
  const limits = PROVIDER_LIMITS[providerId];
  
  const validations: ValidationResult[] = [
    validateTextLength(inputs.prompt, limits.maxPromptLength, "Prompt"),
  ];
  
  if (inputs.startFrame) {
    if (inputs.startFrame.sizeBytes) {
      validations.push(
        validateFileSize(inputs.startFrame.sizeBytes, limits.maxInputImageSize, "Start frame image")
      );
    }
    if (inputs.startFrame.width && inputs.startFrame.height) {
      validations.push(
        validateResolution(
          inputs.startFrame.width,
          inputs.startFrame.height,
          limits.maxInputResolution.width,
          limits.maxInputResolution.height,
          "Start frame image"
        )
      );
    }
    if (inputs.startFrame.mimeType) {
      validations.push(
        validateMimeType(inputs.startFrame.mimeType, limits.supportedInputFormats, "Start frame image")
      );
    }
  }
  
  return combineValidations(...validations);
}

/**
 * Validate TTS inputs
 */
export function validateTTSInputs(
  providerId: "fal-f5-tts" | "fal-mms-tts",
  inputs: {
    text: string;
    referenceAudio?: MediaMetadata;
  }
): ValidationResult {
  const limits = PROVIDER_LIMITS[providerId];
  
  const validations: ValidationResult[] = [
    validateTextLength(inputs.text, limits.maxTextLength, "Text"),
  ];
  
  if (providerId === "fal-f5-tts" && inputs.referenceAudio) {
    const f5Limits = PROVIDER_LIMITS["fal-f5-tts"];
    if (inputs.referenceAudio.sizeBytes) {
      validations.push(
        validateFileSize(inputs.referenceAudio.sizeBytes, f5Limits.maxReferenceAudioSize, "Reference audio")
      );
    }
    if (inputs.referenceAudio.durationSeconds) {
      validations.push(
        validateDuration(inputs.referenceAudio.durationSeconds, f5Limits.maxReferenceAudioDuration, "Reference audio")
      );
    }
    if (inputs.referenceAudio.mimeType) {
      validations.push(
        validateMimeType(inputs.referenceAudio.mimeType, f5Limits.supportedAudioFormats, "Reference audio")
      );
    }
  }
  
  return combineValidations(...validations);
}

/**
 * Validate lipsync inputs
 */
export function validateLipsyncInputs(inputs: {
  video?: MediaMetadata;
  audio?: MediaMetadata;
}): ValidationResult {
  const limits = PROVIDER_LIMITS["fal-lipsync"];
  const validations: ValidationResult[] = [];
  
  if (inputs.video) {
    if (inputs.video.sizeBytes) {
      validations.push(
        validateFileSize(inputs.video.sizeBytes, limits.maxVideoSize, "Video")
      );
    }
    if (inputs.video.durationSeconds) {
      validations.push(
        validateDuration(inputs.video.durationSeconds, limits.maxVideoDuration, "Video")
      );
    }
    if (inputs.video.width && inputs.video.height) {
      validations.push(
        validateResolution(
          inputs.video.width,
          inputs.video.height,
          limits.maxVideoResolution.width,
          limits.maxVideoResolution.height,
          "Video"
        )
      );
    }
    if (inputs.video.mimeType) {
      validations.push(
        validateMimeType(inputs.video.mimeType, limits.supportedVideoFormats, "Video")
      );
    }
  }
  
  if (inputs.audio) {
    if (inputs.audio.sizeBytes) {
      validations.push(
        validateFileSize(inputs.audio.sizeBytes, limits.maxAudioSize, "Audio")
      );
    }
    if (inputs.audio.durationSeconds) {
      validations.push(
        validateDuration(inputs.audio.durationSeconds, limits.maxAudioDuration, "Audio")
      );
    }
    if (inputs.audio.mimeType) {
      validations.push(
        validateMimeType(inputs.audio.mimeType, limits.supportedAudioFormats, "Audio")
      );
    }
  }
  
  return combineValidations(...validations);
}

/**
 * Validate video edit inputs
 */
export function validateVideoEditInputs(inputs: {
  video?: MediaMetadata;
}): ValidationResult {
  const limits = PROVIDER_LIMITS["fal-video-edit"];
  const validations: ValidationResult[] = [];
  
  if (inputs.video) {
    if (inputs.video.sizeBytes) {
      validations.push(
        validateFileSize(inputs.video.sizeBytes, limits.maxVideoSize, "Video")
      );
    }
    if (inputs.video.durationSeconds) {
      validations.push(
        validateDuration(inputs.video.durationSeconds, limits.maxVideoDuration, "Video")
      );
    }
    if (inputs.video.width && inputs.video.height) {
      validations.push(
        validateResolution(
          inputs.video.width,
          inputs.video.height,
          limits.maxVideoResolution.width,
          limits.maxVideoResolution.height,
          "Video"
        )
      );
    }
    if (inputs.video.mimeType) {
      validations.push(
        validateMimeType(inputs.video.mimeType, limits.supportedVideoFormats, "Video")
      );
    }
  }
  
  return combineValidations(...validations);
}

/**
 * Validate image generation inputs
 */
export function validateImageGenInputs(
  providerId: "fal-flux" | "fal-recraft",
  inputs: {
    prompt: string;
  }
): ValidationResult {
  const limits = PROVIDER_LIMITS[providerId];
  
  return validateTextLength(inputs.prompt, limits.maxPromptLength, "Prompt");
}

/**
 * Validate image crop inputs
 */
export function validateCropImageInputs(inputs: {
  image?: MediaMetadata;
}): ValidationResult {
  const limits = PROVIDER_LIMITS["transloadit-crop"];
  const validations: ValidationResult[] = [];
  
  if (inputs.image) {
    if (inputs.image.sizeBytes) {
      validations.push(
        validateFileSize(inputs.image.sizeBytes, limits.maxImageSize, "Image")
      );
    }
    if (inputs.image.width && inputs.image.height) {
      validations.push(
        validateResolution(
          inputs.image.width,
          inputs.image.height,
          limits.maxResolution.width,
          limits.maxResolution.height,
          "Image"
        )
      );
    }
    if (inputs.image.mimeType) {
      validations.push(
        validateMimeType(inputs.image.mimeType, limits.supportedFormats, "Image")
      );
    }
  }
  
  return combineValidations(...validations);
}

/**
 * Zod schemas with provider limits built-in
 */
export const ProviderLimitSchemas = {
  videoGenPrompt: z.string().min(1, "Prompt is required").max(2500, "Prompt too long (max 2500 characters)"),
  imageGenPrompt: z.string().min(1, "Prompt is required").max(2000, "Prompt too long (max 2000 characters)"),
  ttsText: z.string().min(1, "Text is required").max(10000, "Text too long (max 10000 characters)"),
  llmPrompt: z.string().min(1, "Prompt is required").max(32000, "Prompt too long"),
};

/**
 * Get human-readable limits for a provider
 */
export function getProviderLimitsDescription(providerId: ProviderId): string[] {
  const limits = PROVIDER_LIMITS[providerId];
  const descriptions: string[] = [];
  
  if ("maxPromptLength" in limits) {
    descriptions.push(`Max prompt: ${limits.maxPromptLength} characters`);
  }
  if ("maxTextLength" in limits) {
    descriptions.push(`Max text: ${limits.maxTextLength} characters`);
  }
  if ("maxInputImageSize" in limits) {
    descriptions.push(`Max image size: ${(limits.maxInputImageSize / MB).toFixed(0)} MB`);
  }
  if ("maxVideoSize" in limits) {
    descriptions.push(`Max video size: ${(limits.maxVideoSize / MB).toFixed(0)} MB`);
  }
  if ("maxAudioSize" in limits) {
    descriptions.push(`Max audio size: ${(limits.maxAudioSize / MB).toFixed(0)} MB`);
  }
  if ("maxVideoDuration" in limits) {
    descriptions.push(`Max video duration: ${limits.maxVideoDuration}s`);
  }
  if ("maxAudioDuration" in limits) {
    descriptions.push(`Max audio duration: ${limits.maxAudioDuration}s`);
  }
  if ("maxOutputDuration" in limits) {
    descriptions.push(`Max output duration: ${limits.maxOutputDuration}s`);
  }
  
  return descriptions;
}
