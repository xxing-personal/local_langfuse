/**
 * LLM Provider Implementations
 *
 * Uses native fetch (Node 18+) - no SDK dependencies required.
 */

import type { LLMProvider, LLMRequest, LLMResponse } from './types.js';
import { LLMError } from './types.js';
import { createLLMErrorFromResponse } from './errors.js';

/**
 * Mock provider for testing.
 * Allows configuring responses and tracks call history.
 */
export class MockProvider implements LLMProvider {
  readonly name = 'mock';
  private responses: LLMResponse[];
  private responseIndex = 0;
  private errorToThrow: LLMError | null = null;

  /** All requests made to this provider */
  calls: LLMRequest[] = [];

  constructor(responses?: LLMResponse[]) {
    this.responses = responses ?? [{ content: 'Mock response', model: 'mock' }];
  }

  /**
   * Set responses to return (resets index).
   */
  setResponses(responses: LLMResponse[]): void {
    this.responses = responses;
    this.responseIndex = 0;
  }

  /**
   * Set an error to throw on next call.
   */
  setError(error: LLMError): void {
    this.errorToThrow = error;
  }

  /**
   * Clear error.
   */
  clearError(): void {
    this.errorToThrow = null;
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    this.calls.push(request);

    if (this.errorToThrow) {
      const error = this.errorToThrow;
      this.errorToThrow = null; // Clear after throwing
      throw error;
    }

    if (this.responses.length === 0) {
      throw new LLMError('No mock responses configured', 'mock', undefined, false);
    }

    const response = this.responses[this.responseIndex];
    // Cycle through responses
    if (this.responseIndex < this.responses.length - 1) {
      this.responseIndex++;
    }
    return response;
  }

  /**
   * Get all calls made to this provider.
   */
  getCalls(): LLMRequest[] {
    return this.calls;
  }
}

/**
 * OpenAI provider using fetch.
 */
export class OpenAIProvider implements LLMProvider {
  readonly name = 'openai';
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, baseUrl = 'https://api.openai.com/v1') {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl;
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    const body = {
      model: request.model,
      messages: request.messages.map(m => ({
        role: m.role,
        content: m.content,
      })),
      ...(request.temperature !== undefined && { temperature: request.temperature }),
      ...(request.maxTokens !== undefined && { max_tokens: request.maxTokens }),
    };

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: request.signal,
    });

    if (!response.ok) {
      throw await createLLMErrorFromResponse(response, 'openai');
    }

    interface OpenAIResponse {
      choices?: Array<{ message?: { content?: string } }>;
      model: string;
      usage?: {
        prompt_tokens: number;
        completion_tokens: number;
        total_tokens: number;
      };
    }

    const data = await response.json() as OpenAIResponse;
    const choice = data.choices?.[0];

    return {
      content: choice?.message?.content ?? '',
      model: data.model,
      usage: data.usage ? {
        promptTokens: data.usage.prompt_tokens,
        completionTokens: data.usage.completion_tokens,
        totalTokens: data.usage.total_tokens,
      } : undefined,
      raw: data,
    };
  }
}

/**
 * Anthropic provider using fetch.
 */
export class AnthropicProvider implements LLMProvider {
  readonly name = 'anthropic';
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, baseUrl = 'https://api.anthropic.com/v1') {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl;
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    // Extract system message (Anthropic uses top-level system field)
    const systemMessage = request.messages.find(m => m.role === 'system');
    const otherMessages = request.messages.filter(m => m.role !== 'system');

    const body = {
      model: request.model,
      messages: otherMessages.map(m => ({
        role: m.role,
        content: m.content,
      })),
      ...(systemMessage && { system: systemMessage.content }),
      ...(request.temperature !== undefined && { temperature: request.temperature }),
      max_tokens: request.maxTokens ?? 1024, // Anthropic requires max_tokens
    };

    const response = await fetch(`${this.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: request.signal,
    });

    if (!response.ok) {
      throw await createLLMErrorFromResponse(response, 'anthropic');
    }

    interface AnthropicResponse {
      content?: Array<{ type: string; text?: string }>;
      model: string;
      usage?: {
        input_tokens: number;
        output_tokens: number;
      };
    }

    const data = await response.json() as AnthropicResponse;
    const textContent = data.content?.find(c => c.type === 'text');

    return {
      content: textContent?.text ?? '',
      model: data.model,
      usage: data.usage ? {
        promptTokens: data.usage.input_tokens,
        completionTokens: data.usage.output_tokens,
        totalTokens: (data.usage.input_tokens ?? 0) + (data.usage.output_tokens ?? 0),
      } : undefined,
      raw: data,
    };
  }
}

/**
 * Google Gemini provider using fetch.
 * Uses the Gemini API (generativelanguage.googleapis.com).
 */
export class GoogleProvider implements LLMProvider {
  readonly name = 'google';
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, baseUrl = 'https://generativelanguage.googleapis.com/v1beta') {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl;
  }

  async chat(request: LLMRequest): Promise<LLMResponse> {
    // Convert messages to Gemini format
    // Gemini uses "contents" with "parts" structure
    const contents = request.messages
      .filter(m => m.role !== 'system') // Handle system separately
      .map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    // System instruction is separate in Gemini
    const systemMessage = request.messages.find(m => m.role === 'system');

    const body: Record<string, unknown> = {
      contents,
      ...(systemMessage && {
        systemInstruction: { parts: [{ text: systemMessage.content }] }
      }),
      generationConfig: {
        ...(request.temperature !== undefined && { temperature: request.temperature }),
        ...(request.maxTokens !== undefined && { maxOutputTokens: request.maxTokens }),
      },
    };

    const response = await fetch(
      `${this.baseUrl}/models/${request.model}:generateContent?key=${this.apiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: request.signal,
      }
    );

    if (!response.ok) {
      throw await createLLMErrorFromResponse(response, 'google');
    }

    interface GeminiResponse {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
          role?: string;
        };
        finishReason?: string;
      }>;
      usageMetadata?: {
        promptTokenCount: number;
        candidatesTokenCount: number;
        totalTokenCount: number;
      };
    }

    const data = await response.json() as GeminiResponse;
    const candidate = data.candidates?.[0];
    const text = candidate?.content?.parts?.[0]?.text ?? '';

    return {
      content: text,
      model: request.model,
      usage: data.usageMetadata ? {
        promptTokens: data.usageMetadata.promptTokenCount,
        completionTokens: data.usageMetadata.candidatesTokenCount,
        totalTokens: data.usageMetadata.totalTokenCount,
      } : undefined,
      raw: data,
    };
  }
}
