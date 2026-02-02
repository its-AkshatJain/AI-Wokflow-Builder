import type { NodeConfig } from "@src/workflows/nodes/types";
import { textNodeConfig } from "@src/workflows/nodes/text/config";
import { imageNodeConfig } from "@src/workflows/nodes/image/config";
import { audioNodeConfig } from "@src/workflows/nodes/audio/config";
import { videoNodeConfig } from "@src/workflows/nodes/video/config";
import { llmNodeConfig } from "@src/workflows/nodes/llm/config";
import { imageGenNodeConfig } from "@src/workflows/nodes/image-gen/config";
import { videoGenNodeConfig } from "@src/workflows/nodes/video-gen/config";
import { ttsNodeConfig } from "@src/workflows/nodes/tts/config";
import { lipsyncNodeConfig } from "@src/workflows/nodes/lipsync/config";
import { videoEditNodeConfig } from "@src/workflows/nodes/video-edit/config";
import { cropImageNodeConfig } from "@src/workflows/nodes/crop-image/config";
import { mergeAudioVideoNodeConfig } from "@src/workflows/nodes/merge-audio-video/config";
import { mergeVideosNodeConfig } from "@src/workflows/nodes/merge-videos/config";
import { extractAudioNodeConfig } from "@src/workflows/nodes/extract-audio/config";

/**
 * All registered node configs.
 * This is the single source of truth for all node types.
 */
export const NODE_CONFIGS: NodeConfig[] = [
  textNodeConfig,
  imageNodeConfig,
  audioNodeConfig,
  videoNodeConfig,
  llmNodeConfig,
  imageGenNodeConfig,
  videoGenNodeConfig,
  ttsNodeConfig,
  lipsyncNodeConfig,
  videoEditNodeConfig,
  cropImageNodeConfig,
  mergeAudioVideoNodeConfig,
  mergeVideosNodeConfig,
  extractAudioNodeConfig,
];

/**
 * Node configs indexed by type for fast lookup.
 */
export const NODE_CONFIG_BY_TYPE: Record<string, NodeConfig> = Object.fromEntries(
  NODE_CONFIGS.map((config) => [config.type, config])
);

/**
 * All registered node types.
 */
export const NODE_TYPES = NODE_CONFIGS.map((config) => config.type);

/**
 * Node type union type.
 */
export type RegisteredNodeType = (typeof NODE_TYPES)[number];

/**
 * Get a node config by type.
 * @throws if node type is not registered
 */
export function getNodeConfig(type: string): NodeConfig {
  const config = NODE_CONFIG_BY_TYPE[type];
  if (!config) {
    throw new Error(`Unknown node type: ${type}`);
  }
  return config;
}

/**
 * Get a node config by type, returning undefined if not found.
 */
export function getNodeConfigSafe(type: string): NodeConfig | undefined {
  return NODE_CONFIG_BY_TYPE[type];
}

/**
 * Check if a node type is registered.
 */
export function isRegisteredNodeType(type: string): type is RegisteredNodeType {
  return type in NODE_CONFIG_BY_TYPE;
}

/**
 * Get all node configs for a given category.
 */
export function getNodeConfigsByCategory(category: NodeConfig["category"]): NodeConfig[] {
  return NODE_CONFIGS.filter((config) => config.category === category);
}

/**
 * Get palette items from configs (for Sidebar).
 */
export function getPaletteItems() {
  return NODE_CONFIGS.map((config) => ({
    type: config.type,
    title: config.title,
    subtitle: config.subtitle,
    category: config.category,
    icon: config.icon,
    color: config.color,
  }));
}

/**
 * Create default node data for a given type.
 */
export function createDefaultNodeData(type: string): Record<string, unknown> {
  const config = getNodeConfig(type);
  return config.createDefaultData();
}

/**
 * Get all ports for a node type.
 */
export function getNodePorts(type: string) {
  const config = getNodeConfig(type);
  return config.ports;
}

/**
 * Get input ports for a node type.
 */
export function getInputPorts(type: string) {
  return getNodePorts(type).filter((port) => port.dir === "in");
}

/**
 * Get output ports for a node type.
 */
export function getOutputPorts(type: string) {
  return getNodePorts(type).filter((port) => port.dir === "out");
}

/**
 * Estimate credits for a node execution.
 */
export function estimateCredits(type: string, config: Record<string, unknown>): number {
  const nodeConfig = getNodeConfig(type);
  return nodeConfig.creditEstimate(config);
}

// Re-export individual configs for direct import if needed
export {
  textNodeConfig,
  imageNodeConfig,
  audioNodeConfig,
  videoNodeConfig,
  llmNodeConfig,
  imageGenNodeConfig,
  videoGenNodeConfig,
  ttsNodeConfig,
  lipsyncNodeConfig,
  videoEditNodeConfig,
  cropImageNodeConfig,
  mergeAudioVideoNodeConfig,
  mergeVideosNodeConfig,
  extractAudioNodeConfig,
};
