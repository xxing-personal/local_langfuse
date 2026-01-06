/**
 * Prompt type: determines the runner and UI behavior
 * - text: Single text completion
 * - chat: Multi-turn conversation
 * - image: Image generation (DALL-E, gpt-image-1)
 * - realtime: Voice/audio agent (OpenAI Realtime API)
 */
export type PromptType = 'text' | 'chat' | 'image' | 'realtime';

/**
 * Configuration stored in YAML frontmatter
 */
export interface PromptConfig {
  type: PromptType;
  name: string;
  description?: string;
  model?: {
    provider: string;
    model: string;
    temperature?: number;
    [key: string]: unknown;
  };
  vars?: Array<{ name: string; type: string; description?: string }>;
  output?: {
    format: string;
    schema?: unknown;
  };
  /** Realtime-specific: default voice */
  voice?: 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer';
  /** Realtime-specific: output modalities */
  modalities?: ('audio' | 'text')[];
  [key: string]: unknown;
}

/**
 * Parsed prompt file structure
 */
export interface ParsedPrompt {
  config: PromptConfig;
  content: string;
  contentHash: string;
}

/**
 * Chat message format
 */
export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Options for prompt compilation
 */
export interface CompileOptions {
  /** Throw error if a variable is missing */
  strict?: boolean;
}
