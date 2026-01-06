/**
 * Shared LLM model options for the extension.
 * Used by both eval runs and dataset generation.
 */

/**
 * Model capabilities for smart model selection.
 */
export interface ModelCapabilities {
  /** Supports text input/output */
  text: boolean;
  /** Supports image input (vision) */
  vision?: boolean;
  /** Supports audio input */
  audioInput?: boolean;
  /** Supports realtime audio (websocket API) */
  realtime?: boolean;
  /** Supports image generation */
  imageGeneration?: boolean;
}

export interface ModelOption {
  /** Model ID (e.g., "gpt-4o-mini", "claude-3-5-haiku-latest") */
  id: string;
  /** Display label */
  label: string;
  /** Description/help text */
  description: string;
  /** Provider name */
  provider: 'openai' | 'anthropic' | 'google';
  /** Model capabilities */
  capabilities: ModelCapabilities;
}

/**
 * Available LLM models with their metadata and capabilities.
 * Ordered by provider and capability tier.
 */
export const MODEL_OPTIONS: ModelOption[] = [
  // OpenAI text models (no vision)
  { id: 'gpt-4o-mini', label: 'GPT-4o mini', description: 'OpenAI (fast & cost-efficient)', provider: 'openai', capabilities: { text: true, vision: true } },
  { id: 'gpt-4o', label: 'GPT-4o', description: 'OpenAI (balanced, vision)', provider: 'openai', capabilities: { text: true, vision: true, audioInput: true } },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini', description: 'OpenAI (newer, fast)', provider: 'openai', capabilities: { text: true } },
  { id: 'gpt-4.1', label: 'GPT-4.1', description: 'OpenAI (high capability)', provider: 'openai', capabilities: { text: true } },
  // OpenAI vision-capable models
  { id: 'gpt-4o-2024-11-20', label: 'GPT-4o (Nov 2024)', description: 'OpenAI (vision, audio input)', provider: 'openai', capabilities: { text: true, vision: true, audioInput: true } },
  // OpenAI realtime models
  { id: 'gpt-4o-realtime-preview', label: 'GPT-4o Realtime', description: 'OpenAI (realtime audio)', provider: 'openai', capabilities: { text: true, realtime: true, audioInput: true } },
  // OpenAI image generation models
  { id: 'gpt-image-1.5', label: 'GPT Image 1.5', description: 'OpenAI (latest, best quality)', provider: 'openai', capabilities: { text: true, imageGeneration: true } },
  { id: 'gpt-image-1', label: 'GPT Image 1', description: 'OpenAI (image generation)', provider: 'openai', capabilities: { text: true, imageGeneration: true } },
  { id: 'gpt-image-1-mini', label: 'GPT Image 1 Mini', description: 'OpenAI (cost-efficient)', provider: 'openai', capabilities: { text: true, imageGeneration: true } },
  { id: 'dall-e-3', label: 'DALL-E 3', description: 'OpenAI (deprecated 2026-05)', provider: 'openai', capabilities: { text: true, imageGeneration: true } },
  // Anthropic models (all have vision)
  { id: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku', description: 'Anthropic (fast, vision)', provider: 'anthropic', capabilities: { text: true, vision: true } },
  { id: 'claude-3-5-sonnet-latest', label: 'Claude 3.5 Sonnet', description: 'Anthropic (balanced, vision)', provider: 'anthropic', capabilities: { text: true, vision: true } },
  { id: 'claude-sonnet-4-20250514', label: 'Claude Sonnet 4', description: 'Anthropic (advanced, vision)', provider: 'anthropic', capabilities: { text: true, vision: true } },
  { id: 'claude-opus-4-20250514', label: 'Claude Opus 4', description: 'Anthropic (highest quality, vision)', provider: 'anthropic', capabilities: { text: true, vision: true } },
  // Google Gemini models (all multimodal)
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash', description: 'Google (fast, multimodal)', provider: 'google', capabilities: { text: true, vision: true, audioInput: true } },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', description: 'Google (balanced, multimodal)', provider: 'google', capabilities: { text: true, vision: true, audioInput: true } },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', description: 'Google (high capability, multimodal)', provider: 'google', capabilities: { text: true, vision: true, audioInput: true } },
  // Google Gemini image generation models (Nano Banana)
  { id: 'gemini-2.5-flash-image', label: 'Nano Banana', description: 'Google (image gen, fast)', provider: 'google', capabilities: { text: true, vision: true, imageGeneration: true } },
  { id: 'gemini-3-pro-image-preview', label: 'Nano Banana Pro', description: 'Google (image gen, studio quality)', provider: 'google', capabilities: { text: true, vision: true, imageGeneration: true } },
];

/**
 * Convert MODEL_OPTIONS to VS Code QuickPick items for eval runs.
 * Includes the special "Sync Mode" option at the top.
 */
export function getEvalModelQuickPickItems(): Array<{ label: string; description: string; value: string }> {
  return [
    { label: 'Sync Mode (No LLM)', description: 'Fast, scores compiled prompts only', value: '--sync' },
    ...MODEL_OPTIONS.map(m => ({
      label: m.label,
      description: m.description,
      value: `--model ${m.id}`,
    })),
  ];
}

/**
 * Get model options for webview dropdowns (excludes sync mode).
 */
export function getModelOptionsForWebview(): ModelOption[] {
  return MODEL_OPTIONS;
}

/**
 * Find a model option by ID.
 */
export function getModelById(id: string): ModelOption | undefined {
  return MODEL_OPTIONS.find(m => m.id === id);
}

/**
 * Required capabilities for an eval context.
 */
export interface RequiredCapabilities {
  /** Text chat is needed */
  text: boolean;
  /** Vision (image input) is needed */
  vision: boolean;
  /** Audio input is needed */
  audioInput: boolean;
  /** Realtime audio is needed */
  realtime: boolean;
  /** Image generation is needed */
  imageGeneration: boolean;
}

/**
 * Detects required capabilities from prompt type and content.
 *
 * @param promptType - The prompt type from frontmatter (text, chat, image, realtime)
 * @param hasImageRefs - Whether the dataset has image references
 * @param hasAudioRefs - Whether the dataset has audio references
 * @returns Required capabilities
 */
export function detectRequiredCapabilities(
  promptType: string,
  hasImageRefs: boolean = false,
  hasAudioRefs: boolean = false
): RequiredCapabilities {
  return {
    text: true, // Always need text
    vision: hasImageRefs && promptType !== 'image', // Vision needed if images in dataset (not for image generation)
    audioInput: hasAudioRefs && promptType !== 'realtime', // Audio input for chat with audio
    realtime: promptType === 'realtime',
    imageGeneration: promptType === 'image',
  };
}

/**
 * Filters models to only those that support the required capabilities.
 *
 * @param required - Required capabilities
 * @returns Models that support all required capabilities
 */
export function filterModelsByCapabilities(required: RequiredCapabilities): ModelOption[] {
  return MODEL_OPTIONS.filter(model => {
    const caps = model.capabilities;

    // Check each required capability
    if (required.vision && !caps.vision) return false;
    if (required.audioInput && !caps.audioInput) return false;
    if (required.realtime && !caps.realtime) return false;
    if (required.imageGeneration && !caps.imageGeneration) return false;

    return true;
  });
}

/**
 * Gets model quick pick items filtered by required capabilities.
 * Shows a warning indicator for prompts requiring special capabilities.
 */
export function getFilteredEvalModelQuickPickItems(
  required: RequiredCapabilities
): Array<{ label: string; description: string; value: string; compatible: boolean }> {
  const items: Array<{ label: string; description: string; value: string; compatible: boolean }> = [];

  // Sync mode is only valid for text-only prompts without multimedia
  const syncModeCompatible = !required.vision && !required.audioInput && !required.realtime && !required.imageGeneration;
  items.push({
    label: syncModeCompatible ? 'Sync Mode (No LLM)' : '$(warning) Sync Mode (No LLM)',
    description: syncModeCompatible ? 'Fast, scores compiled prompts only' : 'Not compatible - prompt requires LLM',
    value: '--sync',
    compatible: syncModeCompatible,
  });

  // Add all models with compatibility info
  for (const model of MODEL_OPTIONS) {
    const compatible = isModelCompatible(model, required);
    items.push({
      label: compatible ? model.label : `$(warning) ${model.label}`,
      description: compatible ? model.description : `${model.description} - missing capabilities`,
      value: `--model ${model.id}`,
      compatible,
    });
  }

  // Sort: compatible first, then by original order
  items.sort((a, b) => {
    if (a.compatible && !b.compatible) return -1;
    if (!a.compatible && b.compatible) return 1;
    return 0;
  });

  return items;
}

/**
 * Checks if a model is compatible with required capabilities.
 */
function isModelCompatible(model: ModelOption, required: RequiredCapabilities): boolean {
  const caps = model.capabilities;
  if (required.vision && !caps.vision) return false;
  if (required.audioInput && !caps.audioInput) return false;
  if (required.realtime && !caps.realtime) return false;
  if (required.imageGeneration && !caps.imageGeneration) return false;
  return true;
}

/**
 * Generates a human-readable description of required capabilities.
 */
export function describeRequiredCapabilities(required: RequiredCapabilities): string {
  const needs: string[] = [];
  if (required.vision) needs.push('vision (image input)');
  if (required.audioInput) needs.push('audio input');
  if (required.realtime) needs.push('realtime audio');
  if (required.imageGeneration) needs.push('image generation');

  if (needs.length === 0) return 'text only';
  return needs.join(', ');
}
