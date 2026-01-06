/**
 * Constants for the evaluation module.
 */

/**
 * Runner type constants for evaluation execution.
 * Use these instead of string literals for type safety.
 */
export const RUNNER_TYPES = {
  /** Sync mode: compile prompts without LLM execution */
  SYNC: 'sync',
  /** Realtime mode: audio-to-audio via OpenAI Realtime API */
  REALTIME: 'realtime',
  /** Image mode: image generation via DALL-E or Gemini */
  IMAGE: 'image',
} as const;

/**
 * Runner type union derived from RUNNER_TYPES.
 * Equivalent to 'sync' | 'realtime' | 'image'.
 */
export type RunnerType = typeof RUNNER_TYPES[keyof typeof RUNNER_TYPES];
