import type {
  ScorerConfig,
  ScorerResult,
  ExactMatchScorer,
  ContainsScorer,
  RegexScorer,
  LlmJudgeScorer,
} from './types.js';
import type { LLMProvider } from '../llm/types.js';

// Re-export for backwards compatibility
export { getNestedValue } from '../utils/nested.js';
import { getNestedValue } from '../utils/nested.js';

/**
 * Runs an exact match scorer.
 */
export function runExactMatch(
  config: ExactMatchScorer,
  output: unknown,
  expected: Record<string, unknown> | undefined
): ScorerResult {
  const outputValue = getNestedValue(output, config.field);
  const expectedValue = expected ? getNestedValue(expected, config.expectedField) : undefined;

  if (expectedValue === undefined) {
    return {
      name: `exact_match:${config.field}`,
      score: 0,
      passed: false,
      error: `Expected field "${config.expectedField}" not found`,
    };
  }

  let match: boolean;

  if (config.caseSensitive === false && typeof outputValue === 'string' && typeof expectedValue === 'string') {
    match = outputValue.toLowerCase() === expectedValue.toLowerCase();
  } else {
    match = outputValue === expectedValue;
  }

  return {
    name: `exact_match:${config.field}`,
    score: match ? 1 : 0,
    passed: match,
    details: {
      outputValue,
      expectedValue,
      caseSensitive: config.caseSensitive !== false,
    },
  };
}

/**
 * Runs a contains scorer.
 */
export function runContains(
  config: ContainsScorer,
  output: unknown
): ScorerResult {
  const outputValue = getNestedValue(output, config.field);

  if (typeof outputValue !== 'string') {
    return {
      name: `contains:${config.field}`,
      score: 0,
      passed: false,
      error: `Field "${config.field}" is not a string`,
    };
  }

  let contains: boolean;

  if (config.caseSensitive === false) {
    contains = outputValue.toLowerCase().includes(config.value.toLowerCase());
  } else {
    contains = outputValue.includes(config.value);
  }

  return {
    name: `contains:${config.field}`,
    score: contains ? 1 : 0,
    passed: contains,
    details: {
      outputValue,
      searchValue: config.value,
      caseSensitive: config.caseSensitive !== false,
    },
  };
}

/**
 * Runs a regex scorer.
 */
export function runRegex(
  config: RegexScorer,
  output: unknown
): ScorerResult {
  const outputValue = getNestedValue(output, config.field);

  if (typeof outputValue !== 'string') {
    return {
      name: `regex:${config.field}`,
      score: 0,
      passed: false,
      error: `Field "${config.field}" is not a string`,
    };
  }

  try {
    const regex = new RegExp(config.pattern, config.flags);
    const matches = regex.test(outputValue);

    return {
      name: `regex:${config.field}`,
      score: matches ? 1 : 0,
      passed: matches,
      details: {
        pattern: config.pattern,
        flags: config.flags,
      },
    };
  } catch (error) {
    return {
      name: `regex:${config.field}`,
      score: 0,
      passed: false,
      error: `Invalid regex: ${(error as Error).message}`,
    };
  }
}

/**
 * Runs a single scorer against output and expected values.
 *
 * @param config - The scorer configuration
 * @param output - The LLM output
 * @param expected - The expected values from the dataset
 * @returns The scorer result
 */
export function runScorer(
  config: ScorerConfig,
  output: unknown,
  expected: Record<string, unknown> | undefined
): ScorerResult {
  switch (config.type) {
    case 'exact_match':
      return runExactMatch(config, output, expected);

    case 'contains':
      return runContains(config, output);

    case 'regex':
      return runRegex(config, output);

    case 'llm_judge':
      // LLM judge requires async execution; return placeholder
      return {
        name: 'llm_judge',
        score: 0,
        passed: false,
        error: 'LLM judge scorer must be run asynchronously',
      };

    case 'custom':
      // Custom scorers are not implemented in core
      return {
        name: `custom:${config.name}`,
        score: 0,
        passed: false,
        error: 'Custom scorers must be implemented externally',
      };

    default:
      return {
        name: 'unknown',
        score: 0,
        passed: false,
        error: `Unknown scorer type: ${(config as ScorerConfig).type}`,
      };
  }
}

/**
 * Runs all scorers against output and expected values.
 *
 * @param scorers - The scorer configurations
 * @param output - The LLM output
 * @param expected - The expected values from the dataset
 * @returns Array of scorer results
 */
export function runScorers(
  scorers: ScorerConfig[],
  output: unknown,
  expected: Record<string, unknown> | undefined
): ScorerResult[] {
  return scorers.map(scorer => runScorer(scorer, output, expected));
}

/**
 * Calculates aggregate statistics from scorer results.
 *
 * @param results - Array of scorer results from multiple rows
 * @returns Aggregated statistics per scorer
 */
export function aggregateScores(
  results: ScorerResult[][]
): Record<string, { mean: number; passRate: number; count: number }> {
  const aggregated: Record<string, { total: number; passed: number; count: number }> = {};

  for (const rowResults of results) {
    for (const result of rowResults) {
      if (!aggregated[result.name]) {
        aggregated[result.name] = { total: 0, passed: 0, count: 0 };
      }
      aggregated[result.name].total += result.score;
      aggregated[result.name].passed += result.passed ? 1 : 0;
      aggregated[result.name].count += 1;
    }
  }

  const stats: Record<string, { mean: number; passRate: number; count: number }> = {};

  for (const [name, data] of Object.entries(aggregated)) {
    stats[name] = {
      mean: data.count > 0 ? data.total / data.count : 0,
      passRate: data.count > 0 ? data.passed / data.count : 0,
      count: data.count,
    };
  }

  return stats;
}

/**
 * Parses an LLM judge response to extract score and reasoning.
 * Uses lenient parsing with JSON first, then regex fallback.
 */
function parseJudgeResponse(content: string): { score: number; reasoning?: string } | null {
  // Try JSON parsing first
  try {
    const json = JSON.parse(content);
    if (typeof json.score === 'number') {
      return {
        score: Math.min(1, Math.max(0, json.score)), // Clamp to 0-1
        reasoning: json.reasoning,
      };
    }
  } catch {
    // Fall through to regex
  }

  // Regex fallback: look for score patterns
  const scorePatterns = [
    /score[^0-9]*(\d+\.?\d*)/i,     // "score is 0.7", "score: 0.7", "score 0.7"
    /(\d+\.?\d*)\s*\/\s*1/,         // "0.7/1"
    /rating[^0-9]*(\d+\.?\d*)/i,    // "rating: 0.7", "rating is 0.7"
  ];

  for (const pattern of scorePatterns) {
    const match = content.match(pattern);
    if (match) {
      const score = parseFloat(match[1]);
      if (!isNaN(score)) {
        return {
          score: Math.min(1, Math.max(0, score)),
          reasoning: content,
        };
      }
    }
  }

  return null;
}

/**
 * Builds the judge prompt for LLM evaluation.
 */
function buildJudgePrompt(
  rubric: string,
  output: unknown,
  expected: Record<string, unknown> | undefined
): string {
  let prompt = `You are an evaluator. Score the following output based on this rubric:

${rubric}

Output to evaluate:
${JSON.stringify(output, null, 2)}
`;

  if (expected && Object.keys(expected).length > 0) {
    prompt += `
Expected values:
${JSON.stringify(expected, null, 2)}
`;
  }

  prompt += `
Respond with a JSON object containing:
- "score": a number between 0 and 1 (0 = completely wrong, 1 = perfect)
- "reasoning": a brief explanation of your score

Example response:
{"score": 0.8, "reasoning": "The answer is mostly correct but missing some details."}`;

  return prompt;
}

/**
 * Runs an LLM judge scorer.
 *
 * @param config - The LLM judge scorer configuration
 * @param output - The LLM output to evaluate
 * @param expected - The expected values from the dataset
 * @param provider - The LLM provider to use
 * @param model - The model to use for judging
 * @returns The scorer result
 */
export async function runLlmJudge(
  config: LlmJudgeScorer,
  output: unknown,
  expected: Record<string, unknown> | undefined,
  provider: LLMProvider,
  model: string
): Promise<ScorerResult> {
  try {
    const prompt = buildJudgePrompt(config.rubric, output, expected);

    const response = await provider.chat({
      messages: [{ role: 'user', content: prompt }],
      model,
      temperature: config.model?.temperature ?? 0,
    });

    const parsed = parseJudgeResponse(response.content);

    if (!parsed) {
      return {
        name: 'llm_judge',
        score: 0,
        passed: false,
        error: `Could not parse score from LLM response: ${response.content.substring(0, 100)}`,
        details: { rawResponse: response.content },
      };
    }

    return {
      name: 'llm_judge',
      score: parsed.score,
      passed: parsed.score >= 0.5,
      details: {
        reasoning: parsed.reasoning,
        rawResponse: response.content,
      },
    };
  } catch (error) {
    return {
      name: 'llm_judge',
      score: 0,
      passed: false,
      error: `LLM judge error: ${(error as Error).message}`,
    };
  }
}

/**
 * Runs a single scorer asynchronously.
 * For non-LLM scorers, delegates to sync implementation.
 *
 * @param config - The scorer configuration
 * @param output - The LLM output
 * @param expected - The expected values from the dataset
 * @param provider - Optional LLM provider for llm_judge
 * @param model - Optional model for llm_judge
 * @returns The scorer result
 */
export async function runScorerAsync(
  config: ScorerConfig,
  output: unknown,
  expected: Record<string, unknown> | undefined,
  provider?: LLMProvider,
  model?: string
): Promise<ScorerResult> {
  if (config.type === 'llm_judge') {
    if (!provider || !model) {
      return {
        name: 'llm_judge',
        score: 0,
        passed: false,
        error: 'LLM judge requires a provider and model',
      };
    }
    return runLlmJudge(config, output, expected, provider, model);
  }

  // For sync scorers, delegate to sync implementation
  return runScorer(config, output, expected);
}

/**
 * Runs all scorers asynchronously.
 *
 * @param scorers - The scorer configurations
 * @param output - The LLM output
 * @param expected - The expected values from the dataset
 * @param provider - Optional LLM provider for llm_judge
 * @param model - Optional model for llm_judge
 * @returns Array of scorer results
 */
export async function runScorersAsync(
  scorers: ScorerConfig[],
  output: unknown,
  expected: Record<string, unknown> | undefined,
  provider?: LLMProvider,
  model?: string
): Promise<ScorerResult[]> {
  const results = await Promise.all(
    scorers.map(scorer => runScorerAsync(scorer, output, expected, provider, model))
  );
  return results;
}
