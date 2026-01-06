import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createProvider, inferProviderFromModel } from './registry.js';
import { MockProvider, OpenAIProvider, AnthropicProvider, GoogleProvider } from './providers.js';

describe('inferProviderFromModel', () => {
  it('should infer openai for gpt models', () => {
    expect(inferProviderFromModel('gpt-4')).toBe('openai');
    expect(inferProviderFromModel('gpt-4-turbo')).toBe('openai');
    expect(inferProviderFromModel('gpt-3.5-turbo')).toBe('openai');
    expect(inferProviderFromModel('gpt-4o')).toBe('openai');
    expect(inferProviderFromModel('gpt-4.1')).toBe('openai');
    expect(inferProviderFromModel('gpt-4.1-mini')).toBe('openai');
  });

  it('should infer openai for o-series models', () => {
    expect(inferProviderFromModel('o1')).toBe('openai');
    expect(inferProviderFromModel('o1-mini')).toBe('openai');
    expect(inferProviderFromModel('o3')).toBe('openai');
    expect(inferProviderFromModel('o3-mini')).toBe('openai');
    expect(inferProviderFromModel('o4-mini')).toBe('openai');
  });

  it('should infer anthropic for claude models', () => {
    expect(inferProviderFromModel('claude-3-opus-20240229')).toBe('anthropic');
    expect(inferProviderFromModel('claude-3-sonnet-20240229')).toBe('anthropic');
    expect(inferProviderFromModel('claude-3-haiku-20240307')).toBe('anthropic');
    expect(inferProviderFromModel('claude-2.1')).toBe('anthropic');
    expect(inferProviderFromModel('claude-3-5-sonnet-latest')).toBe('anthropic');
    expect(inferProviderFromModel('claude-sonnet-4-20250514')).toBe('anthropic');
    expect(inferProviderFromModel('claude-opus-4-20250514')).toBe('anthropic');
  });

  it('should infer google for gemini models', () => {
    expect(inferProviderFromModel('gemini-2.0-flash')).toBe('google');
    expect(inferProviderFromModel('gemini-2.5-flash')).toBe('google');
    expect(inferProviderFromModel('gemini-2.5-pro')).toBe('google');
    expect(inferProviderFromModel('gemini-1.5-pro')).toBe('google');
  });

  it('should return null for unknown models', () => {
    expect(inferProviderFromModel('llama-2-70b')).toBeNull();
    expect(inferProviderFromModel('mistral-7b')).toBeNull();
    expect(inferProviderFromModel('unknown-model')).toBeNull();
  });
});

describe('createProvider', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('should create mock provider', () => {
    const provider = createProvider({ provider: 'mock' });
    expect(provider).toBeInstanceOf(MockProvider);
    expect(provider.name).toBe('mock');
  });

  it('should create mock provider with responses', async () => {
    const responses = [{ content: 'Test', model: 'mock' }];
    const provider = createProvider({ provider: 'mock', mockResponses: responses });

    const result = await provider.chat({
      messages: [{ role: 'user', content: 'Hi' }],
      model: 'mock',
    });

    expect(result.content).toBe('Test');
  });

  it('should create openai provider with explicit key', () => {
    const provider = createProvider({ provider: 'openai', apiKey: 'sk-test' });
    expect(provider).toBeInstanceOf(OpenAIProvider);
    expect(provider.name).toBe('openai');
  });

  it('should create openai provider from env', () => {
    process.env.OPENAI_API_KEY = 'sk-from-env';
    const provider = createProvider({ provider: 'openai' });
    expect(provider).toBeInstanceOf(OpenAIProvider);
  });

  it('should throw if openai key missing', () => {
    delete process.env.OPENAI_API_KEY;
    expect(() => createProvider({ provider: 'openai' })).toThrow('OPENAI_API_KEY');
  });

  it('should create anthropic provider with explicit key', () => {
    const provider = createProvider({ provider: 'anthropic', apiKey: 'sk-ant-test' });
    expect(provider).toBeInstanceOf(AnthropicProvider);
    expect(provider.name).toBe('anthropic');
  });

  it('should create anthropic provider from env', () => {
    process.env.ANTHROPIC_API_KEY = 'sk-ant-from-env';
    const provider = createProvider({ provider: 'anthropic' });
    expect(provider).toBeInstanceOf(AnthropicProvider);
  });

  it('should throw if anthropic key missing', () => {
    delete process.env.ANTHROPIC_API_KEY;
    expect(() => createProvider({ provider: 'anthropic' })).toThrow('ANTHROPIC_API_KEY');
  });

  it('should use custom base URL', () => {
    const provider = createProvider({
      provider: 'openai',
      apiKey: 'sk-test',
      baseUrl: 'https://custom.api.com',
    });
    expect(provider).toBeInstanceOf(OpenAIProvider);
  });

  it('should create google provider with explicit key', () => {
    const provider = createProvider({ provider: 'google', apiKey: 'AIza-test' });
    expect(provider).toBeInstanceOf(GoogleProvider);
    expect(provider.name).toBe('google');
  });

  it('should create google provider from env', () => {
    process.env.GOOGLE_API_KEY = 'AIza-from-env';
    const provider = createProvider({ provider: 'google' });
    expect(provider).toBeInstanceOf(GoogleProvider);
  });

  it('should throw if google key missing', () => {
    delete process.env.GOOGLE_API_KEY;
    expect(() => createProvider({ provider: 'google' })).toThrow('GOOGLE_API_KEY');
  });
});
