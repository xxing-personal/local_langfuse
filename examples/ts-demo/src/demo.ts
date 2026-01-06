/**
 * Demo: Basic greeting prompt usage with real LLM calls
 *
 * Shows how to:
 * - Get prompts by label
 * - Compile with variables
 * - Call LLM and get real responses
 * - Log runs for observability
 *
 * Prerequisites:
 * - Set OPENAI_API_KEY or ANTHROPIC_API_KEY environment variable
 * - Run `npm run setup` to initialize database and import prompts
 */

import { PromptManager } from '@local-promptops/sdk';
import { createProvider, inferProviderFromModel } from '@local-promptops/core';

const DB_PATH = '.promptops/prompts.db';
const LABEL = process.env.PROMPT_LABEL ?? 'production';
const MODEL = process.env.MODEL ?? 'gpt-4o-mini';

// Estimate cost per 1K tokens (simplified)
function estimateCost(model: string, tokensIn: number, tokensOut: number): number {
  const pricing: Record<string, { input: number; output: number }> = {
    'gpt-4o-mini': { input: 0.00015, output: 0.0006 },
    'gpt-4o': { input: 0.005, output: 0.015 },
    'gpt-4-turbo': { input: 0.01, output: 0.03 },
    'gpt-3.5-turbo': { input: 0.0005, output: 0.0015 },
    'claude-3-haiku-20240307': { input: 0.00025, output: 0.00125 },
    'claude-3-sonnet-20240229': { input: 0.003, output: 0.015 },
    'claude-3-opus-20240229': { input: 0.015, output: 0.075 },
  };
  const p = pricing[model] ?? { input: 0.001, output: 0.002 };
  return (tokensIn * p.input + tokensOut * p.output) / 1000;
}

async function main() {
  console.log(`\n🚀 PromptOps Demo (label: ${LABEL}, model: ${MODEL})\n`);
  console.log('='.repeat(50));

  // Create LLM provider (reads API key from environment)
  const providerType = inferProviderFromModel(MODEL) ?? 'openai';
  const provider = createProvider({ provider: providerType });
  console.log(`Using ${providerType} provider`);

  const manager = new PromptManager(DB_PATH);

  try {
    // Get the greeting prompt
    const prompt = manager.getPrompt('greeting', { label: LABEL });
    console.log(`\n📝 Prompt: ${prompt.name} v${prompt.versionInt}`);
    console.log(`   Type: ${prompt.type}`);
    console.log(`   Config:`, prompt.config);

    // Test Case 1: Simple greeting
    console.log('\n--- Test 1: Simple Greeting ---');
    const input1 = { name: 'Alice' };
    const compiled1 = manager.compile(prompt, input1);
    console.log('Input:', JSON.stringify(input1));
    console.log('Compiled prompt:', compiled1.substring(0, 100) + '...');

    const start1 = Date.now();
    const response1 = await provider.chat({
      model: MODEL,
      messages: [{ role: 'user', content: compiled1 }],
      temperature: prompt.config?.temperature ?? 0.7,
      maxTokens: prompt.config?.max_tokens ?? 150,
    });
    const latency1 = Date.now() - start1;

    console.log('Output:', response1.content);
    console.log(`Tokens: ${response1.usage?.totalTokens ?? 'N/A'}, Latency: ${latency1}ms`);

    manager.logRun({
      promptVersionId: prompt.versionId,
      input: input1,
      output: response1.content,
      labelUsed: LABEL,
      latencyMs: latency1,
      tokensIn: response1.usage?.promptTokens,
      tokensOut: response1.usage?.completionTokens,
      costUsd: response1.usage
        ? estimateCost(MODEL, response1.usage.promptTokens, response1.usage.completionTokens)
        : undefined,
      metadata: { model: MODEL },
    });

    // Test Case 2: With company
    console.log('\n--- Test 2: With Company ---');
    const input2 = { name: 'Bob', company: 'Acme Corp' };
    const compiled2 = manager.compile(prompt, input2);
    console.log('Input:', JSON.stringify(input2));

    const start2 = Date.now();
    const response2 = await provider.chat({
      model: MODEL,
      messages: [{ role: 'user', content: compiled2 }],
      temperature: prompt.config?.temperature ?? 0.7,
      maxTokens: prompt.config?.max_tokens ?? 150,
    });
    const latency2 = Date.now() - start2;

    console.log('Output:', response2.content);
    console.log(`Tokens: ${response2.usage?.totalTokens ?? 'N/A'}, Latency: ${latency2}ms`);

    manager.logRun({
      promptVersionId: prompt.versionId,
      input: input2,
      output: response2.content,
      labelUsed: LABEL,
      latencyMs: latency2,
      tokensIn: response2.usage?.promptTokens,
      tokensOut: response2.usage?.completionTokens,
      costUsd: response2.usage
        ? estimateCost(MODEL, response2.usage.promptTokens, response2.usage.completionTokens)
        : undefined,
      metadata: { model: MODEL },
    });

    // Test Case 3: Full data (for v3)
    console.log('\n--- Test 3: Full Data ---');
    const input3 = {
      name: 'Charlie',
      company: 'TechStartup',
      role: 'Engineer',
      interests: ['AI/ML', 'TypeScript', 'Open Source'],
    };
    const compiled3 = manager.compile(prompt, input3);
    console.log('Input:', JSON.stringify(input3));

    const start3 = Date.now();
    const response3 = await provider.chat({
      model: MODEL,
      messages: [{ role: 'user', content: compiled3 }],
      temperature: prompt.config?.temperature ?? 0.7,
      maxTokens: prompt.config?.max_tokens ?? 200,
    });
    const latency3 = Date.now() - start3;

    console.log('Output:', response3.content);
    console.log(`Tokens: ${response3.usage?.totalTokens ?? 'N/A'}, Latency: ${latency3}ms`);

    manager.logRun({
      promptVersionId: prompt.versionId,
      input: input3,
      output: response3.content,
      labelUsed: LABEL,
      latencyMs: latency3,
      tokensIn: response3.usage?.promptTokens,
      tokensOut: response3.usage?.completionTokens,
      costUsd: response3.usage
        ? estimateCost(MODEL, response3.usage.promptTokens, response3.usage.completionTokens)
        : undefined,
      metadata: { model: MODEL, test: true },
    });

    console.log('\n' + '='.repeat(50));
    console.log('✅ Demo complete! Runs logged to database.');
    console.log('\nTry different configurations:');
    console.log('  npm run demo                    # production (v2) with gpt-4o-mini');
    console.log('  npm run demo:staging            # staging (v3)');
    console.log('  npm run demo:claude             # using Claude Haiku');
    console.log('  MODEL=gpt-4o npm run demo       # using GPT-4o');
  } finally {
    manager.close();
  }
}

main().catch(console.error);
