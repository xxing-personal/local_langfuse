/**
 * LLM Provider utilities.
 * 
 * This module provides two modes:
 * 1. Direct API calls (for when Python backend is not available)
 * 2. Python backend routing (preferred - uses Google Vertex AI via Python)
 * 
 * The Python backend is preferred because it provides consistent behavior
 * with the CLI and SDK, and uses the same authentication.
 */

import axios from 'axios';
import { PythonBridge } from '../services/pythonBridge';

export interface LLMProvider {
  chat(params: {
    model: string;
    messages: Array<{ role: string; content: string }>;
    signal?: AbortSignal;
    maxTokens?: number;
  }): Promise<{ content: string; usage?: Record<string, number> }>;
}

export interface CreateProviderOptions {
  provider: 'openai' | 'anthropic' | 'google' | 'python-backend';
  apiKey?: string;
  pythonBridge?: PythonBridge;
}

/**
 * Infer the provider from a model name.
 */
export function inferProviderFromModel(model: string): 'openai' | 'anthropic' | 'google' | null {
  const lowerModel = model.toLowerCase();

  if (lowerModel.startsWith('gpt-') || lowerModel.startsWith('o1') || lowerModel.includes('openai')) {
    return 'openai';
  }

  if (lowerModel.startsWith('claude') || lowerModel.includes('anthropic')) {
    return 'anthropic';
  }

  if (lowerModel.startsWith('gemini') || lowerModel.includes('google')) {
    return 'google';
  }

  // Default to google for Gemini models (Python backend default)
  return 'google';
}

/**
 * Create an LLM provider that routes through the Python backend.
 * This is the preferred method as it uses consistent authentication
 * and the same LLM implementation as the CLI/SDK.
 */
export function createPythonBackendProvider(bridge?: PythonBridge): LLMProvider {
  const pythonBridge = bridge || new PythonBridge();
  
  return {
    async chat({ model, messages, maxTokens }) {
      const response = await pythonBridge.chatWithMessages({
        messages,
        model,
        maxTokens,
      });
      return {
        content: response.content,
        usage: response.usage,
      };
    },
  };
}

/**
 * Create an LLM provider instance.
 * 
 * @param options - Provider options
 * @returns LLMProvider instance
 * 
 * @example
 * // Use Python backend (preferred)
 * const provider = createProvider({ provider: 'python-backend' });
 * 
 * // Use direct API (fallback)
 * const provider = createProvider({ provider: 'openai', apiKey: 'sk-...' });
 */
export function createProvider(options: CreateProviderOptions): LLMProvider {
  const { provider, apiKey, pythonBridge } = options;

  // Python backend is the preferred provider
  if (provider === 'python-backend') {
    return createPythonBackendProvider(pythonBridge);
  }

  if (provider === 'openai') {
    const key = apiKey || process.env.OPENAI_API_KEY;
    if (!key) {
      throw new Error('OpenAI API key not provided');
    }
    return createOpenAIProvider(key);
  }

  if (provider === 'anthropic') {
    const key = apiKey || process.env.ANTHROPIC_API_KEY;
    if (!key) {
      throw new Error('Anthropic API key not provided');
    }
    return createAnthropicProvider(key);
  }

  if (provider === 'google') {
    const key = apiKey || process.env.GOOGLE_API_KEY;
    if (!key) {
      throw new Error('Google API key not provided. Consider using python-backend provider instead.');
    }
    return createGoogleProvider(key);
  }

  throw new Error(`Unknown provider: ${provider}`);
}

/**
 * Try to create a provider, preferring Python backend if available.
 * Falls back to direct API if Python backend is not running.
 */
export async function createProviderWithFallback(
  preferredModel: string,
  apiKeys?: { openai?: string; anthropic?: string; google?: string }
): Promise<{ provider: LLMProvider; source: string }> {
  // Try Python backend first
  const pythonBridge = new PythonBridge();
  const isRunning = await pythonBridge.isServerRunning();
  
  if (isRunning) {
    return {
      provider: createPythonBackendProvider(pythonBridge),
      source: 'python-backend',
    };
  }
  
  // Fall back to direct API based on model
  const inferredProvider = inferProviderFromModel(preferredModel);
  
  if (inferredProvider === 'openai' && apiKeys?.openai) {
    return {
      provider: createOpenAIProvider(apiKeys.openai),
      source: 'openai-direct',
    };
  }
  
  if (inferredProvider === 'anthropic' && apiKeys?.anthropic) {
    return {
      provider: createAnthropicProvider(apiKeys.anthropic),
      source: 'anthropic-direct',
    };
  }
  
  if (inferredProvider === 'google' && apiKeys?.google) {
    return {
      provider: createGoogleProvider(apiKeys.google),
      source: 'google-direct',
    };
  }
  
  throw new Error(
    'No LLM provider available. Either start the Python backend (promptops serve) ' +
    'or provide an API key for the model provider.'
  );
}

function createOpenAIProvider(apiKey: string): LLMProvider {
  return {
    async chat({ model, messages, signal, maxTokens }) {
      const response = await axios.post(
        'https://api.openai.com/v1/chat/completions',
        {
          model,
          messages,
          max_tokens: maxTokens,
        },
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          signal,
        }
      );

      return {
        content: response.data.choices[0]?.message?.content || '',
        usage: response.data.usage,
      };
    },
  };
}

function createAnthropicProvider(apiKey: string): LLMProvider {
  return {
    async chat({ model, messages, signal, maxTokens }) {
      // Convert messages to Anthropic format
      const systemMessage = messages.find((m) => m.role === 'system')?.content;
      const userMessages = messages.filter((m) => m.role !== 'system');

      const response = await axios.post(
        'https://api.anthropic.com/v1/messages',
        {
          model,
          max_tokens: maxTokens || 4096,
          system: systemMessage,
          messages: userMessages.map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content,
          })),
        },
        {
          headers: {
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'Content-Type': 'application/json',
          },
          signal,
        }
      );

      return {
        content: response.data.content[0]?.text || '',
        usage: {
          input_tokens: response.data.usage?.input_tokens,
          output_tokens: response.data.usage?.output_tokens,
        },
      };
    },
  };
}

function createGoogleProvider(apiKey: string): LLMProvider {
  return {
    async chat({ model, messages, signal, maxTokens }) {
      // Extract system message if present
      const systemMessage = messages.find((m) => m.role === 'system')?.content;
      const chatMessages = messages.filter((m) => m.role !== 'system');
      
      // Convert messages to Google format
      const contents = chatMessages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

      const requestBody: Record<string, unknown> = {
        contents,
        generationConfig: {
          maxOutputTokens: maxTokens,
        },
      };
      
      // Add system instruction if present
      if (systemMessage) {
        requestBody.systemInstruction = { parts: [{ text: systemMessage }] };
      }

      const response = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        requestBody,
        {
          headers: {
            'Content-Type': 'application/json',
          },
          signal,
        }
      );

      return {
        content: response.data.candidates[0]?.content?.parts[0]?.text || '',
        usage: response.data.usageMetadata ? {
          prompt_tokens: response.data.usageMetadata.promptTokenCount,
          completion_tokens: response.data.usageMetadata.candidatesTokenCount,
          total_tokens: response.data.usageMetadata.totalTokenCount,
        } : undefined,
      };
    },
  };
}

