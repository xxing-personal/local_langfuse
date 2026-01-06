import { describe, it, expect } from 'vitest';
import {
  getNestedValue,
  runExactMatch,
  runContains,
  runRegex,
  runScorer,
  runScorers,
  aggregateScores,
  runScorerAsync,
  runScorersAsync,
  runLlmJudge,
} from './scorers.js';
import { MockProvider } from '../llm/providers.js';
import type { LLMResponse } from '../llm/types.js';

describe('getNestedValue', () => {
  it('should get top-level value', () => {
    expect(getNestedValue({ foo: 'bar' }, 'foo')).toBe('bar');
  });

  it('should get nested value', () => {
    expect(getNestedValue({ a: { b: { c: 123 } } }, 'a.b.c')).toBe(123);
  });

  it('should return undefined for missing path', () => {
    expect(getNestedValue({ a: 1 }, 'b')).toBeUndefined();
    expect(getNestedValue({ a: 1 }, 'a.b')).toBeUndefined();
  });

  it('should handle null and undefined', () => {
    expect(getNestedValue(null, 'a')).toBeUndefined();
    expect(getNestedValue(undefined, 'a')).toBeUndefined();
    expect(getNestedValue({ a: null }, 'a.b')).toBeUndefined();
  });

  it('should handle arrays', () => {
    expect(getNestedValue({ items: [1, 2, 3] }, 'items')).toEqual([1, 2, 3]);
  });
});

describe('runExactMatch', () => {
  it('should pass when values match exactly', () => {
    const result = runExactMatch(
      { type: 'exact_match', field: 'output', expectedField: 'expected' },
      { output: 'hello' },
      { expected: 'hello' }
    );

    expect(result.passed).toBe(true);
    expect(result.score).toBe(1);
  });

  it('should fail when values differ', () => {
    const result = runExactMatch(
      { type: 'exact_match', field: 'output', expectedField: 'expected' },
      { output: 'hello' },
      { expected: 'world' }
    );

    expect(result.passed).toBe(false);
    expect(result.score).toBe(0);
  });

  it('should handle nested fields', () => {
    const result = runExactMatch(
      { type: 'exact_match', field: 'response.text', expectedField: 'answer.text' },
      { response: { text: 'match' } },
      { answer: { text: 'match' } }
    );

    expect(result.passed).toBe(true);
  });

  it('should handle case insensitive comparison', () => {
    const result = runExactMatch(
      { type: 'exact_match', field: 'output', expectedField: 'expected', caseSensitive: false },
      { output: 'Hello World' },
      { expected: 'hello world' }
    );

    expect(result.passed).toBe(true);
  });

  it('should fail when expected field is missing', () => {
    const result = runExactMatch(
      { type: 'exact_match', field: 'output', expectedField: 'expected' },
      { output: 'hello' },
      {}
    );

    expect(result.passed).toBe(false);
    expect(result.error).toContain('not found');
  });
});

describe('runContains', () => {
  it('should pass when output contains value', () => {
    const result = runContains(
      { type: 'contains', field: 'output', value: 'world' },
      { output: 'hello world' }
    );

    expect(result.passed).toBe(true);
    expect(result.score).toBe(1);
  });

  it('should fail when output does not contain value', () => {
    const result = runContains(
      { type: 'contains', field: 'output', value: 'foo' },
      { output: 'hello world' }
    );

    expect(result.passed).toBe(false);
    expect(result.score).toBe(0);
  });

  it('should handle case insensitive', () => {
    const result = runContains(
      { type: 'contains', field: 'output', value: 'HELLO', caseSensitive: false },
      { output: 'hello world' }
    );

    expect(result.passed).toBe(true);
  });

  it('should be case sensitive by default', () => {
    const result = runContains(
      { type: 'contains', field: 'output', value: 'HELLO' },
      { output: 'hello world' }
    );

    expect(result.passed).toBe(false);
  });

  it('should fail for non-string field', () => {
    const result = runContains(
      { type: 'contains', field: 'output', value: 'test' },
      { output: 123 }
    );

    expect(result.passed).toBe(false);
    expect(result.error).toContain('not a string');
  });
});

describe('runRegex', () => {
  it('should pass when pattern matches', () => {
    const result = runRegex(
      { type: 'regex', field: 'code', pattern: '^[A-Z]{2}\\d{4}$' },
      { code: 'AB1234' }
    );

    expect(result.passed).toBe(true);
    expect(result.score).toBe(1);
  });

  it('should fail when pattern does not match', () => {
    const result = runRegex(
      { type: 'regex', field: 'code', pattern: '^[A-Z]{2}\\d{4}$' },
      { code: 'abc123' }
    );

    expect(result.passed).toBe(false);
    expect(result.score).toBe(0);
  });

  it('should handle flags', () => {
    const result = runRegex(
      { type: 'regex', field: 'text', pattern: 'hello', flags: 'i' },
      { text: 'HELLO WORLD' }
    );

    expect(result.passed).toBe(true);
  });

  it('should fail for invalid regex', () => {
    const result = runRegex(
      { type: 'regex', field: 'text', pattern: '[invalid(' },
      { text: 'test' }
    );

    expect(result.passed).toBe(false);
    expect(result.error).toContain('Invalid regex');
  });

  it('should fail for non-string field', () => {
    const result = runRegex(
      { type: 'regex', field: 'num', pattern: '\\d+' },
      { num: 123 }
    );

    expect(result.passed).toBe(false);
    expect(result.error).toContain('not a string');
  });
});

describe('runScorer', () => {
  it('should run exact_match scorer', () => {
    const result = runScorer(
      { type: 'exact_match', field: 'out', expectedField: 'exp' },
      { out: 'test' },
      { exp: 'test' }
    );

    expect(result.passed).toBe(true);
  });

  it('should run contains scorer', () => {
    const result = runScorer(
      { type: 'contains', field: 'out', value: 'hello' },
      { out: 'hello world' },
      undefined
    );

    expect(result.passed).toBe(true);
  });

  it('should run regex scorer', () => {
    const result = runScorer(
      { type: 'regex', field: 'out', pattern: '\\d+' },
      { out: 'test123' },
      undefined
    );

    expect(result.passed).toBe(true);
  });

  it('should return error for llm_judge', () => {
    const result = runScorer(
      { type: 'llm_judge', rubric: 'Rate 1-5' },
      { out: 'test' },
      undefined
    );

    expect(result.passed).toBe(false);
    expect(result.error).toContain('asynchronously');
  });

  it('should return error for custom scorer', () => {
    const result = runScorer(
      { type: 'custom', name: 'my_scorer' },
      { out: 'test' },
      undefined
    );

    expect(result.passed).toBe(false);
    expect(result.error).toContain('externally');
  });
});

describe('runScorers', () => {
  it('should run multiple scorers', () => {
    const results = runScorers(
      [
        { type: 'exact_match', field: 'a', expectedField: 'a' },
        { type: 'contains', field: 'b', value: 'x' },
      ],
      { a: 'match', b: 'text with x' },
      { a: 'match' }
    );

    expect(results).toHaveLength(2);
    expect(results[0].passed).toBe(true);
    expect(results[1].passed).toBe(true);
  });

  it('should return empty array for no scorers', () => {
    const results = runScorers([], { out: 'test' }, undefined);
    expect(results).toHaveLength(0);
  });
});

describe('aggregateScores', () => {
  it('should aggregate scores across rows', () => {
    const results = [
      [
        { name: 'scorer1', score: 1, passed: true },
        { name: 'scorer2', score: 0.5, passed: false },
      ],
      [
        { name: 'scorer1', score: 0, passed: false },
        { name: 'scorer2', score: 1, passed: true },
      ],
    ];

    const stats = aggregateScores(results);

    expect(stats.scorer1.mean).toBe(0.5);
    expect(stats.scorer1.passRate).toBe(0.5);
    expect(stats.scorer1.count).toBe(2);

    expect(stats.scorer2.mean).toBe(0.75);
    expect(stats.scorer2.passRate).toBe(0.5);
    expect(stats.scorer2.count).toBe(2);
  });

  it('should handle empty results', () => {
    const stats = aggregateScores([]);
    expect(Object.keys(stats)).toHaveLength(0);
  });

  it('should handle single row', () => {
    const results = [
      [{ name: 'test', score: 1, passed: true }],
    ];

    const stats = aggregateScores(results);

    expect(stats.test.mean).toBe(1);
    expect(stats.test.passRate).toBe(1);
    expect(stats.test.count).toBe(1);
  });
});

describe('runLlmJudge', () => {
  it('should parse valid JSON response with score and reasoning', async () => {
    const mockResponse: LLMResponse = {
      content: JSON.stringify({ score: 0.8, reasoning: 'Good answer' }),
      model: 'mock',
    };
    const provider = new MockProvider([mockResponse]);

    const result = await runLlmJudge(
      { type: 'llm_judge', rubric: 'Rate the answer 0-1' },
      { output: 'The answer is 42' },
      undefined,
      provider,
      'mock-model'
    );

    expect(result.passed).toBe(true);
    expect(result.score).toBe(0.8);
    expect(result.details?.reasoning).toBe('Good answer');
  });

  it('should handle score as number in response', async () => {
    const mockResponse: LLMResponse = {
      content: JSON.stringify({ score: 5, reasoning: 'Perfect' }),
      model: 'mock',
    };
    const provider = new MockProvider([mockResponse]);

    const result = await runLlmJudge(
      { type: 'llm_judge', rubric: 'Rate 1-5' },
      { output: 'test' },
      undefined,
      provider,
      'mock'
    );

    // Score 5 should be normalized to 1 (capped at 1)
    expect(result.score).toBe(1);
    expect(result.passed).toBe(true);
  });

  it('should fallback to regex parsing for non-JSON response', async () => {
    const mockResponse: LLMResponse = {
      content: 'The score is 0.7 because the answer was mostly correct.',
      model: 'mock',
    };
    const provider = new MockProvider([mockResponse]);

    const result = await runLlmJudge(
      { type: 'llm_judge', rubric: 'Rate 0-1' },
      { output: 'test' },
      undefined,
      provider,
      'mock'
    );

    expect(result.score).toBe(0.7);
    expect(result.passed).toBe(true);
  });

  it('should return error when no score can be parsed', async () => {
    const mockResponse: LLMResponse = {
      content: 'I cannot rate this response.',
      model: 'mock',
    };
    const provider = new MockProvider([mockResponse]);

    const result = await runLlmJudge(
      { type: 'llm_judge', rubric: 'Rate 0-1' },
      { output: 'test' },
      undefined,
      provider,
      'mock'
    );

    expect(result.passed).toBe(false);
    expect(result.score).toBe(0);
    expect(result.error).toContain('parse');
  });

  it('should include expected values in judge prompt', async () => {
    const mockResponse: LLMResponse = {
      content: JSON.stringify({ score: 1, reasoning: 'Matches expected' }),
      model: 'mock',
    };
    const provider = new MockProvider([mockResponse]);

    await runLlmJudge(
      { type: 'llm_judge', rubric: 'Compare to expected' },
      { output: 'hello world' },
      { expected: 'hello world' },
      provider,
      'mock'
    );

    // Check that provider was called with expected in context
    const calls = provider.getCalls();
    expect(calls).toHaveLength(1);
    const promptContent = calls[0].messages.map(m => m.content).join(' ');
    expect(promptContent).toContain('hello world');
  });

  it('should handle provider errors gracefully', async () => {
    const provider = new MockProvider([]);

    const result = await runLlmJudge(
      { type: 'llm_judge', rubric: 'Rate 0-1' },
      { output: 'test' },
      undefined,
      provider,
      'mock'
    );

    expect(result.passed).toBe(false);
    expect(result.error).toBeDefined();
  });
});

describe('runScorerAsync', () => {
  it('should run exact_match scorer synchronously', async () => {
    const result = await runScorerAsync(
      { type: 'exact_match', field: 'out', expectedField: 'exp' },
      { out: 'test' },
      { exp: 'test' }
    );

    expect(result.passed).toBe(true);
    expect(result.score).toBe(1);
  });

  it('should run contains scorer synchronously', async () => {
    const result = await runScorerAsync(
      { type: 'contains', field: 'out', value: 'hello' },
      { out: 'hello world' },
      undefined
    );

    expect(result.passed).toBe(true);
  });

  it('should run regex scorer synchronously', async () => {
    const result = await runScorerAsync(
      { type: 'regex', field: 'out', pattern: '\\d+' },
      { out: 'test123' },
      undefined
    );

    expect(result.passed).toBe(true);
  });

  it('should run llm_judge scorer with provider', async () => {
    const mockResponse: LLMResponse = {
      content: JSON.stringify({ score: 0.9, reasoning: 'Great' }),
      model: 'mock',
    };
    const provider = new MockProvider([mockResponse]);

    const result = await runScorerAsync(
      { type: 'llm_judge', rubric: 'Rate 0-1' },
      { out: 'test' },
      undefined,
      provider,
      'mock'
    );

    expect(result.passed).toBe(true);
    expect(result.score).toBe(0.9);
  });

  it('should return error for llm_judge without provider', async () => {
    const result = await runScorerAsync(
      { type: 'llm_judge', rubric: 'Rate 0-1' },
      { out: 'test' },
      undefined
    );

    expect(result.passed).toBe(false);
    expect(result.error).toContain('provider');
  });

  it('should return error for custom scorer', async () => {
    const result = await runScorerAsync(
      { type: 'custom', name: 'my_scorer' },
      { out: 'test' },
      undefined
    );

    expect(result.passed).toBe(false);
    expect(result.error).toContain('externally');
  });
});

describe('runScorersAsync', () => {
  it('should run multiple scorers', async () => {
    const results = await runScorersAsync(
      [
        { type: 'exact_match', field: 'a', expectedField: 'a' },
        { type: 'contains', field: 'b', value: 'x' },
      ],
      { a: 'match', b: 'text with x' },
      { a: 'match' }
    );

    expect(results).toHaveLength(2);
    expect(results[0].passed).toBe(true);
    expect(results[1].passed).toBe(true);
  });

  it('should run llm_judge scorers with provider', async () => {
    const mockResponses: LLMResponse[] = [
      { content: JSON.stringify({ score: 0.8, reasoning: 'Good' }), model: 'mock' },
      { content: JSON.stringify({ score: 0.6, reasoning: 'OK' }), model: 'mock' },
    ];
    const provider = new MockProvider(mockResponses);

    const results = await runScorersAsync(
      [
        { type: 'llm_judge', rubric: 'Rate quality' },
        { type: 'llm_judge', rubric: 'Rate relevance' },
      ],
      { output: 'test response' },
      undefined,
      provider,
      'mock'
    );

    expect(results).toHaveLength(2);
    expect(results[0].score).toBe(0.8);
    expect(results[1].score).toBe(0.6);
  });

  it('should return empty array for no scorers', async () => {
    const results = await runScorersAsync([], { out: 'test' }, undefined);
    expect(results).toHaveLength(0);
  });

  it('should mix sync and async scorers', async () => {
    const mockResponse: LLMResponse = {
      content: JSON.stringify({ score: 0.9, reasoning: 'Great' }),
      model: 'mock',
    };
    const provider = new MockProvider([mockResponse]);

    const results = await runScorersAsync(
      [
        { type: 'exact_match', field: 'a', expectedField: 'a' },
        { type: 'llm_judge', rubric: 'Rate quality' },
        { type: 'contains', field: 'b', value: 'test' },
      ],
      { a: 'match', b: 'test content', output: 'response' },
      { a: 'match' },
      provider,
      'mock'
    );

    expect(results).toHaveLength(3);
    expect(results[0].passed).toBe(true); // exact_match
    expect(results[1].score).toBe(0.9);   // llm_judge
    expect(results[2].passed).toBe(true); // contains
  });
});
