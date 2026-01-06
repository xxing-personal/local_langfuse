/**
 * LLM Provider Registry
 *
 * Factory functions for creating LLM providers.
 */

import type { LLMProvider, LLMProviderConfig } from './types.js';
import { MockProvider, OpenAIProvider, AnthropicProvider, GoogleProvider } from './providers.js';

/**
 * Infer provider from model name.
 *
 * @param model - Model name (e.g., "gpt-4", "claude-3-opus-20240229", "gemini-2.0-flash")
 * @returns Provider name or null if unknown
 */
export function inferProviderFromModel(model: string): 'openai' | 'anthropic' | 'google' | null {
  const lowerModel = model.toLowerCase();

  if (lowerModel.startsWith('gpt-') || lowerModel.startsWith('o1') || lowerModel.startsWith('o3') || lowerModel.startsWith('o4') || lowerModel.startsWith('dall-e')) {
    return 'openai';
  }

  if (lowerModel.startsWith('claude-')) {
    return 'anthropic';
  }

  if (lowerModel.startsWith('gemini-')) {
    return 'google';
  }

  return null;
}

/**
 * Create an LLM provider from configuration.
 *
 * API keys are read from environment variables if not provided:
 * - OpenAI: OPENAI_API_KEY
 * - Anthropic: ANTHROPIC_API_KEY
 * - Google: GOOGLE_API_KEY
 *
 * @param config - Provider configuration
 * @returns LLM provider instance
 * @throws Error if required API key is missing
 */
export function createProvider(config: LLMProviderConfig): LLMProvider {
  switch (config.provider) {
    case 'mock':
      return new MockProvider(config.mockResponses);

    case 'openai': {
      const apiKey = config.apiKey ?? process.env.OPENAI_API_KEY;
      if (!apiKey) {
        throw new Error(
          'OpenAI API key required. Set OPENAI_API_KEY environment variable or provide apiKey.'
        );
      }
      return new OpenAIProvider(apiKey, config.baseUrl);
    }

    case 'anthropic': {
      const apiKey = config.apiKey ?? process.env.ANTHROPIC_API_KEY;
      if (!apiKey) {
        throw new Error(
          'Anthropic API key required. Set ANTHROPIC_API_KEY environment variable or provide apiKey.'
        );
      }
      return new AnthropicProvider(apiKey, config.baseUrl);
    }

    case 'google': {
      const apiKey = config.apiKey ?? process.env.GOOGLE_API_KEY;
      if (!apiKey) {
        throw new Error(
          'Google API key required. Set GOOGLE_API_KEY environment variable or provide apiKey.'
        );
      }
      return new GoogleProvider(apiKey, config.baseUrl);
    }

    default:
      throw new Error(`Unknown provider: ${(config as LLMProviderConfig).provider}`);
  }
}
