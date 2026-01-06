import type { Message } from '@local-promptops/core';

/**
 * Reference to a prompt with its current version info
 */
export interface PromptRef {
  /** Prompt name */
  name: string;
  /** Current version ID */
  versionId: string;
  /** Current version number */
  versionInt: number;
  /** Prompt type: text or chat */
  type: 'text' | 'chat';
  /** Raw content (template string or JSON for chat) */
  content: string;
  /** Parsed configuration from frontmatter */
  config: Record<string, unknown>;
}

/**
 * Options for fetching a prompt
 */
export interface GetPromptOptions {
  /** Label to fetch (defaults to 'production') */
  label?: string;
  /** Specific version number to fetch */
  version?: number;
}

/**
 * Parameters for logging a run
 */
export interface RunParams {
  /** ID of the prompt version used */
  promptVersionId: string;
  /** Input variables passed to the prompt */
  input: Record<string, unknown>;
  /** Output from the LLM */
  output: unknown;
  /** Label that was used to fetch the prompt */
  labelUsed?: string;
  /** Additional metadata */
  metadata?: Record<string, unknown>;
  /** Latency in milliseconds */
  latencyMs?: number;
  /** Input token count */
  tokensIn?: number;
  /** Output token count */
  tokensOut?: number;
  /** Cost in USD */
  costUsd?: number;
  /** Status of the run */
  status?: 'ok' | 'error';
  /** Error message if status is 'error' */
  errorText?: string;
}

export type { Message };
