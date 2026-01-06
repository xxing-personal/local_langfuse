/**
 * Export Runs to JSONL
 *
 * Demonstrates how a web app or backend would:
 * 1. Call an LLM with prompts
 * 2. Export runs to JSONL format for later import
 *
 * Use case: Production apps that can't write directly to the PromptOps database
 * can export runs to JSONL, then import via CLI or Extension.
 *
 * Prerequisites:
 * - Set OPENAI_API_KEY or ANTHROPIC_API_KEY environment variable
 */

import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { dirname } from 'path';
import { createProvider, inferProviderFromModel } from '@local-promptops/core';

const OUTPUT_FILE = process.env.OUTPUT_FILE ?? '../runs/exported-runs.jsonl';
const MODEL = process.env.MODEL ?? 'gpt-4o-mini';

/**
 * JSONL Run Record format - matches PromptOps ingestion spec
 */
interface RunRecord {
  id?: string;
  kind?: 'app' | 'eval' | 'notebook';
  prompt: {
    name: string;
    ref?: string | number;
  };
  input: Record<string, unknown>;
  output?: unknown;
  started_at: string;
  finished_at?: string;
  latency_ms?: number;
  tokens_in?: number;
  tokens_out?: number;
  cost_usd?: number;
  status: 'ok' | 'error';
  error?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Generate a random 16-character hex ID
 */
function generateId(): string {
  return Array.from({ length: 16 }, () =>
    Math.floor(Math.random() * 16).toString(16)
  ).join('');
}

/**
 * Estimate cost per 1K tokens (simplified pricing)
 */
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

/**
 * Append a run record to a JSONL file
 */
function exportRunToJsonl(run: RunRecord, filePath: string): void {
  const dir = dirname(filePath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  appendFileSync(filePath, JSON.stringify(run) + '\n');
}

async function main() {
  console.log(`\n📤 Export Runs Demo (model: ${MODEL})\n`);
  console.log('='.repeat(50));
  console.log(`Output file: ${OUTPUT_FILE}\n`);

  // Clear existing file
  const dir = dirname(OUTPUT_FILE);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(OUTPUT_FILE, '');

  // Create LLM provider
  const providerType = inferProviderFromModel(MODEL) ?? 'openai';
  const provider = createProvider({ provider: providerType });
  console.log(`Using ${providerType} provider\n`);

  // Test cases simulating production usage
  const testCases = [
    { name: 'Alice' },
    { name: 'Bob', company: 'Acme Corp' },
    { name: 'Carol', role: 'Engineer' },
    { name: 'David', company: 'TechStart', interests: ['AI', 'ML'] },
    { name: 'Eve', company: 'DataCo', role: 'Data Scientist', interests: ['NLP', 'LLMs'] },
  ];

  let successCount = 0;
  let errorCount = 0;

  for (const input of testCases) {
    // Build a simple prompt (simulating what would come from the database)
    let promptText = `Write a brief, friendly greeting for ${input.name}`;
    if (input.company) promptText += ` who works at ${input.company}`;
    if (input.role) promptText += ` as a ${input.role}`;
    if (input.interests) promptText += `. They're interested in: ${input.interests.join(', ')}`;
    promptText += '. Keep it under 50 words.';

    const startedAt = new Date().toISOString();
    const start = Date.now();

    try {
      const response = await provider.chat({
        model: MODEL,
        messages: [{ role: 'user', content: promptText }],
        temperature: 0.7,
        maxTokens: 100,
      });

      const latencyMs = Date.now() - start;
      const finishedAt = new Date().toISOString();
      const tokensIn = response.usage?.promptTokens ?? 0;
      const tokensOut = response.usage?.completionTokens ?? 0;

      const runRecord: RunRecord = {
        id: generateId(),
        kind: 'app',
        prompt: { name: 'greeting', ref: 'production' },
        input,
        output: response.content,
        started_at: startedAt,
        finished_at: finishedAt,
        latency_ms: latencyMs,
        tokens_in: tokensIn,
        tokens_out: tokensOut,
        cost_usd: estimateCost(MODEL, tokensIn, tokensOut),
        status: 'ok',
        metadata: {
          model: MODEL,
          source: 'export-runs-demo',
          environment: 'development',
        },
      };

      exportRunToJsonl(runRecord, OUTPUT_FILE);
      successCount++;

      console.log(`✓ ${input.name}: "${response.content.substring(0, 50)}..." (${latencyMs}ms)`);
    } catch (error) {
      const latencyMs = Date.now() - start;

      const runRecord: RunRecord = {
        id: generateId(),
        kind: 'app',
        prompt: { name: 'greeting', ref: 'production' },
        input,
        started_at: startedAt,
        latency_ms: latencyMs,
        status: 'error',
        error: (error as Error).message,
        metadata: {
          model: MODEL,
          source: 'export-runs-demo',
        },
      };

      exportRunToJsonl(runRecord, OUTPUT_FILE);
      errorCount++;

      console.log(`✗ ${input.name}: Error - ${(error as Error).message}`);
    }
  }

  // Also export a run with version number reference (instead of label)
  console.log('\n--- Additional: Export with version number reference ---');
  const versionInput = { name: 'Frank', company: 'VersionTest Inc' };
  const startedAt = new Date().toISOString();

  try {
    const response = await provider.chat({
      model: MODEL,
      messages: [{ role: 'user', content: `Greet ${versionInput.name} from ${versionInput.company}` }],
      temperature: 0.7,
      maxTokens: 100,
    });

    const latencyMs = Date.now() - Date.parse(startedAt);

    exportRunToJsonl({
      id: generateId(),
      prompt: { name: 'greeting', ref: 2 }, // Reference by version number
      input: versionInput,
      output: response.content,
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      latency_ms: latencyMs,
      tokens_in: response.usage?.promptTokens,
      tokens_out: response.usage?.completionTokens,
      status: 'ok',
      metadata: { model: MODEL, ref_type: 'version_number' },
    }, OUTPUT_FILE);

    successCount++;
    console.log(`✓ ${versionInput.name} (v2 ref): exported`);
  } catch (error) {
    console.log(`✗ ${versionInput.name}: Error - ${(error as Error).message}`);
  }

  console.log('\n' + '='.repeat(50));
  console.log(`\n✅ Export complete!`);
  console.log(`   Success: ${successCount}`);
  console.log(`   Errors: ${errorCount}`);
  console.log(`   Output: ${OUTPUT_FILE}`);

  console.log('\n📥 To import into PromptOps:');
  console.log(`   promptops runs preview ${OUTPUT_FILE}`);
  console.log(`   promptops runs import ${OUTPUT_FILE}`);
  console.log('\nOr use VS Code Extension:');
  console.log('   1. Click import icon in Runs view');
  console.log('   2. Select the JSONL file');
  console.log('   3. Review and import selected runs');
}

main().catch(console.error);
