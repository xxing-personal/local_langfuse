/**
 * LLM Provider Types
 *
 * Defines the interfaces for LLM providers, requests, and responses.
 * Uses native fetch (Node 18+) - no SDK dependencies required.
 */

/**
 * A chat message for LLM APIs.
 */
export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Request parameters for LLM calls.
 */
export interface LLMRequest {
  messages: LLMMessage[];
  model: string;
  temperature?: number;
  maxTokens?: number;
  /** Optional abort signal for timeout control */
  signal?: AbortSignal;
}

/**
 * Response from an LLM call.
 */
export interface LLMResponse {
  content: string;
  model: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  /** Raw response for debugging */
  raw?: unknown;
}

/**
 * LLM provider interface.
 */
export interface LLMProvider {
  readonly name: string;

  /**
   * Send a chat completion request.
   */
  chat(request: LLMRequest): Promise<LLMResponse>;
}

/**
 * Configuration for creating an LLM provider.
 */
export interface LLMProviderConfig {
  provider: 'openai' | 'anthropic' | 'google' | 'mock';
  apiKey?: string;
  baseUrl?: string;
  /** For mock provider: responses to return */
  mockResponses?: LLMResponse[];
}

/**
 * Error thrown by LLM providers.
 */
export class LLMError extends Error {
  constructor(
    message: string,
    public readonly provider: string,
    public readonly statusCode?: number,
    public readonly retryable: boolean = false
  ) {
    super(message);
    this.name = 'LLMError';
  }
}
