import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  MockProvider,
  OpenAIProvider,
  AnthropicProvider,
} from './providers.js';
import { LLMError } from './types.js';
import type { LLMRequest, LLMResponse } from './types.js';

describe('MockProvider', () => {
  it('should return configured responses in order', async () => {
    const responses: LLMResponse[] = [
      { content: 'Response 1', model: 'mock' },
      { content: 'Response 2', model: 'mock' },
    ];
    const provider = new MockProvider(responses);

    const request: LLMRequest = {
      messages: [{ role: 'user', content: 'Hello' }],
      model: 'mock',
    };

    const result1 = await provider.chat(request);
    expect(result1.content).toBe('Response 1');

    const result2 = await provider.chat(request);
    expect(result2.content).toBe('Response 2');
  });

  it('should cycle through responses when exhausted', async () => {
    const responses: LLMResponse[] = [
      { content: 'Only response', model: 'mock' },
    ];
    const provider = new MockProvider(responses);

    const request: LLMRequest = {
      messages: [{ role: 'user', content: 'Hello' }],
      model: 'mock',
    };

    const result1 = await provider.chat(request);
    const result2 = await provider.chat(request);

    expect(result1.content).toBe('Only response');
    expect(result2.content).toBe('Only response');
  });

  it('should return default response when no responses configured', async () => {
    const provider = new MockProvider();

    const request: LLMRequest = {
      messages: [{ role: 'user', content: 'Hello' }],
      model: 'mock',
    };

    const result = await provider.chat(request);
    expect(result.content).toBe('Mock response');
    expect(result.model).toBe('mock');
  });

  it('should track call history', async () => {
    const provider = new MockProvider();

    const request1: LLMRequest = {
      messages: [{ role: 'user', content: 'First' }],
      model: 'mock',
    };
    const request2: LLMRequest = {
      messages: [{ role: 'user', content: 'Second' }],
      model: 'mock',
    };

    await provider.chat(request1);
    await provider.chat(request2);

    expect(provider.calls).toHaveLength(2);
    expect(provider.calls[0].messages[0].content).toBe('First');
    expect(provider.calls[1].messages[0].content).toBe('Second');
  });

  it('should allow setting responses after creation', async () => {
    const provider = new MockProvider();
    provider.setResponses([{ content: 'New response', model: 'mock' }]);

    const request: LLMRequest = {
      messages: [{ role: 'user', content: 'Hello' }],
      model: 'mock',
    };

    const result = await provider.chat(request);
    expect(result.content).toBe('New response');
  });

  it('should allow configuring error responses', async () => {
    const provider = new MockProvider();
    provider.setError(new LLMError('Rate limited', 'mock', 429, true));

    const request: LLMRequest = {
      messages: [{ role: 'user', content: 'Hello' }],
      model: 'mock',
    };

    await expect(provider.chat(request)).rejects.toThrow('Rate limited');
  });
});

describe('OpenAIProvider', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('should send correct request format', async () => {
    const mockResponse = {
      choices: [{ message: { content: 'Hello!' } }],
      model: 'gpt-4',
      usage: {
        prompt_tokens: 10,
        completion_tokens: 5,
        total_tokens: 15,
      },
    };

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const provider = new OpenAIProvider('test-api-key');
    const request: LLMRequest = {
      messages: [
        { role: 'system', content: 'You are helpful.' },
        { role: 'user', content: 'Hi' },
      ],
      model: 'gpt-4',
      temperature: 0.7,
      maxTokens: 100,
    };

    const result = await provider.chat(request);

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.openai.com/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Authorization': 'Bearer test-api-key',
          'Content-Type': 'application/json',
        }),
      })
    );

    const callBody = JSON.parse(
      (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body
    );
    expect(callBody.model).toBe('gpt-4');
    expect(callBody.messages).toHaveLength(2);
    expect(callBody.temperature).toBe(0.7);
    expect(callBody.max_tokens).toBe(100);

    expect(result.content).toBe('Hello!');
    expect(result.model).toBe('gpt-4');
    expect(result.usage?.promptTokens).toBe(10);
    expect(result.usage?.completionTokens).toBe(5);
  });

  it('should throw LLMError on API error', async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: 'Invalid API key' } }),
    });

    const provider = new OpenAIProvider('bad-key');
    const request: LLMRequest = {
      messages: [{ role: 'user', content: 'Hi' }],
      model: 'gpt-4',
    };

    try {
      await provider.chat(request);
      expect.fail('Should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(LLMError);
      expect((error as LLMError).provider).toBe('openai');
      expect((error as LLMError).statusCode).toBe(401);
    }
  });

  it('should mark rate limit errors as retryable', async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: 'Rate limited' } }),
    });

    const provider = new OpenAIProvider('test-key');
    const request: LLMRequest = {
      messages: [{ role: 'user', content: 'Hi' }],
      model: 'gpt-4',
    };

    try {
      await provider.chat(request);
    } catch (error) {
      expect(error).toBeInstanceOf(LLMError);
      expect((error as LLMError).retryable).toBe(true);
    }
  });

  it('should use custom base URL', async () => {
    const mockResponse = {
      choices: [{ message: { content: 'Hello!' } }],
      model: 'gpt-4',
    };

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const provider = new OpenAIProvider('key', 'https://custom.api.com/v1');
    await provider.chat({
      messages: [{ role: 'user', content: 'Hi' }],
      model: 'gpt-4',
    });

    expect(global.fetch).toHaveBeenCalledWith(
      'https://custom.api.com/v1/chat/completions',
      expect.anything()
    );
  });
});

describe('AnthropicProvider', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('should send correct request format with system as top-level', async () => {
    const mockResponse = {
      content: [{ type: 'text', text: 'Hello from Claude!' }],
      model: 'claude-3-opus-20240229',
      usage: {
        input_tokens: 10,
        output_tokens: 5,
      },
    };

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const provider = new AnthropicProvider('test-api-key');
    const request: LLMRequest = {
      messages: [
        { role: 'system', content: 'You are helpful.' },
        { role: 'user', content: 'Hi' },
      ],
      model: 'claude-3-opus-20240229',
      temperature: 0.7,
      maxTokens: 100,
    };

    const result = await provider.chat(request);

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.anthropic.com/v1/messages',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-api-key': 'test-api-key',
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        }),
      })
    );

    const callBody = JSON.parse(
      (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body
    );
    expect(callBody.model).toBe('claude-3-opus-20240229');
    expect(callBody.system).toBe('You are helpful.');
    expect(callBody.messages).toHaveLength(1); // Only user message, system is top-level
    expect(callBody.messages[0].role).toBe('user');
    expect(callBody.temperature).toBe(0.7);
    expect(callBody.max_tokens).toBe(100);

    expect(result.content).toBe('Hello from Claude!');
    expect(result.model).toBe('claude-3-opus-20240229');
    expect(result.usage?.promptTokens).toBe(10);
    expect(result.usage?.completionTokens).toBe(5);
  });

  it('should throw LLMError on API error', async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: 'Invalid API key' } }),
    });

    const provider = new AnthropicProvider('bad-key');
    const request: LLMRequest = {
      messages: [{ role: 'user', content: 'Hi' }],
      model: 'claude-3-opus-20240229',
    };

    try {
      await provider.chat(request);
      expect.fail('Should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(LLMError);
      expect((error as LLMError).provider).toBe('anthropic');
      expect((error as LLMError).statusCode).toBe(401);
    }
  });

  it('should use default max_tokens if not specified', async () => {
    const mockResponse = {
      content: [{ type: 'text', text: 'Hello!' }],
      model: 'claude-3-opus-20240229',
    };

    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const provider = new AnthropicProvider('test-key');
    await provider.chat({
      messages: [{ role: 'user', content: 'Hi' }],
      model: 'claude-3-opus-20240229',
    });

    const callBody = JSON.parse(
      (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body
    );
    expect(callBody.max_tokens).toBe(1024); // Default value
  });
});
