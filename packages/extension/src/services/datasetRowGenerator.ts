/**
 * DatasetRowGenerator - LLM-powered dataset row generation service.
 *
 * Generates dataset rows using an LLM based on:
 * - User-provided generation prompt
 * - All versions of a selected prompt template
 * - Extracted template variables
 */

import * as vscode from 'vscode';
import {
  createProvider,
  inferProviderFromModel,
  parseDatasetJsonl,
  validateDatasetRow,
  extractVariables,
  type DatasetRow,
  type LLMProvider,
} from '@local-promptops/core';
import { DatabaseService } from './database';

export interface GenerateRowsRequest {
  /** Name of the prompt to use as context */
  promptName: string;
  /** User's generation instructions */
  userPrompt: string;
  /** Model ID (e.g., "gpt-4o-mini") */
  model: string;
  /** Number of rows to generate */
  count: number;
  /** Maximum rows allowed (for capacity check) */
  maxRows: number;
  /** Current row count in dataset */
  currentRows: number;
}

export interface GenerateRowsResult {
  success: true;
  rows: DatasetRow[];
}

export interface GenerateRowsError {
  success: false;
  error: string;
}

export type GenerateRowsResponse = GenerateRowsResult | GenerateRowsError;

/**
 * Generate dataset rows using an LLM.
 */
export async function generateDatasetRows(
  dbService: DatabaseService,
  request: GenerateRowsRequest
): Promise<GenerateRowsResponse> {
  const { promptName, userPrompt, model, count, maxRows, currentRows } = request;

  // Validate capacity
  const remainingCapacity = maxRows - currentRows;
  if (count > remainingCapacity) {
    return {
      success: false,
      error: `Cannot generate ${count} rows. Only ${remainingCapacity} slots available (${currentRows}/${maxRows} rows used).`,
    };
  }

  // Get prompt and versions
  const prompt = dbService.getPrompt(promptName);
  if (!prompt) {
    return { success: false, error: `Prompt "${promptName}" not found.` };
  }

  const versions = dbService.getPromptVersions(prompt.id);
  if (!versions || versions.length === 0) {
    return { success: false, error: `No versions found for prompt "${promptName}".` };
  }

  // Sort versions ascending by versionInt (they come desc from DB)
  const sortedVersions = [...versions].sort((a, b) => a.versionInt - b.versionInt);

  // Extract variables from all versions
  const allVariables = new Set<string>();
  for (const v of sortedVersions) {
    const vars = extractVariables(v.content);
    vars.forEach(varName => allVariables.add(varName));
  }
  const variableList = Array.from(allVariables);

  // Create provider
  let provider: LLMProvider;
  try {
    const providerName = inferProviderFromModel(model);
    if (!providerName) {
      return { success: false, error: `Cannot determine provider for model "${model}".` };
    }

    // Get API key from config for OpenAI, env vars for others
    let apiKey: string | undefined;
    if (providerName === 'openai') {
      const config = vscode.workspace.getConfiguration('promptops');
      apiKey = config.get<string>('openaiApiKey');
      if (!apiKey) {
        return {
          success: false,
          error: 'OpenAI API key not configured. Set it in VS Code settings (promptops.openaiApiKey).',
        };
      }
    }
    // For anthropic/google, createProvider will use env vars

    provider = createProvider({ provider: providerName, apiKey });
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }

  // Build prompt context
  const promptContext = buildPromptContext(prompt, sortedVersions, variableList);

  // Build LLM messages
  const systemMessage = buildSystemMessage(count, variableList);
  const userMessage = `${userPrompt}\n\n${promptContext}`;

  // Call LLM with timeout
  let responseContent: string;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000); // 60s timeout

    const response = await provider.chat({
      model,
      messages: [
        { role: 'system', content: systemMessage },
        { role: 'user', content: userMessage },
      ],
      signal: controller.signal,
      maxTokens: 4096, // Reasonable limit for generation
    });

    clearTimeout(timeoutId);
    responseContent = response.content;
  } catch (e) {
    const errorMsg = (e as Error).message;
    if (errorMsg.includes('abort')) {
      return { success: false, error: 'Request timed out after 60 seconds.' };
    }
    return { success: false, error: `LLM call failed: ${errorMsg}` };
  }

  // Parse response
  const rows = parseGeneratedRows(responseContent, promptName, model, sortedVersions.length);
  if (!rows.success) {
    return rows;
  }

  // Validate count
  if (rows.rows.length === 0) {
    return { success: false, error: 'LLM generated no valid rows.' };
  }

  return rows;
}

/**
 * Build context about the prompt and its versions for the LLM.
 */
function buildPromptContext(
  prompt: { name: string; type: string; description?: string | null },
  versions: Array<{ versionInt: number; content: string }>,
  variables: string[]
): string {
  const lines: string[] = [
    `## Prompt: "${prompt.name}"`,
    `Type: ${prompt.type}`,
  ];

  if (prompt.description) {
    lines.push(`Description: ${prompt.description}`);
  }

  lines.push('');
  lines.push(`## Template Variables`);
  if (variables.length > 0) {
    lines.push(`The prompt template uses these variables: ${variables.join(', ')}`);
    lines.push(`Each generated row's "input" object must include values for these variables.`);
  } else {
    lines.push('No template variables detected.');
  }

  lines.push('');
  lines.push(`## Prompt Versions (${versions.length} total)`);

  for (const v of versions) {
    lines.push('');
    lines.push(`### Version ${v.versionInt}`);
    lines.push('```');
    lines.push(v.content);
    lines.push('```');
  }

  return lines.join('\n');
}

/**
 * Build the system message with strict JSONL output instructions.
 */
function buildSystemMessage(count: number, variables: string[]): string {
  const variableInstructions = variables.length > 0
    ? `Each row's "input" object MUST include values for these template variables: ${variables.join(', ')}.`
    : '';

  return `You are a dataset generation assistant. Your task is to generate ${count} dataset rows for testing a prompt template.

## Output Format Requirements (CRITICAL)
- Output EXACTLY ${count} lines
- Each line must be a valid JSON object on a single line (JSONL format)
- Each JSON object must have this structure:
  {
    "input": { <variables as key-value pairs> },
    "expected": { <optional expected output> },
    "metadata": { <optional metadata> }
  }
- The "input" field is REQUIRED and must be an object
- The "expected" and "metadata" fields are optional objects
- Do NOT wrap output in code fences (\`\`\`)
- Do NOT include any text before or after the JSONL lines
- Do NOT include blank lines

${variableInstructions}

## Quality Guidelines
- Generate diverse, realistic test cases
- Cover edge cases and typical scenarios
- Make values contextually appropriate for the prompt's purpose
- If the prompt is for a specific domain (e.g., customer service, code generation), generate domain-appropriate data

Output ONLY the ${count} JSONL lines, nothing else.`;
}

/**
 * Parse LLM response into dataset rows.
 * Handles common LLM formatting issues (code fences, extra text).
 */
function parseGeneratedRows(
  response: string,
  promptName: string,
  model: string,
  versionCount: number
): GenerateRowsResponse {
  let content = response.trim();

  // Strip code fences if present
  const fenceMatch = content.match(/^```(?:json|jsonl)?\n?([\s\S]*?)\n?```$/);
  if (fenceMatch) {
    content = fenceMatch[1].trim();
  }

  // Try to parse as JSONL
  const parseResult = parseDatasetJsonl(content);

  if (parseResult.errorCount > 0) {
    const firstError = parseResult.lines.find(l => l.error);
    return {
      success: false,
      error: `Failed to parse generated rows. Line ${(firstError?.index ?? 0) + 1}: ${firstError?.error ?? 'Unknown error'}`,
    };
  }

  // Validate each row
  const validatedRows: DatasetRow[] = [];
  for (const line of parseResult.lines) {
    if (!line.row) continue;

    const validation = validateDatasetRow(line.row);
    if (!validation.valid) {
      return {
        success: false,
        error: `Invalid row at line ${line.index + 1}: ${validation.error}`,
      };
    }

    // Add generation metadata
    const row: DatasetRow = {
      input: line.row.input,
      expected: line.row.expected,
      metadata: {
        ...line.row.metadata,
        generatedBy: 'llm',
        model,
        promptName,
        promptVersionCount: versionCount,
      },
    };

    validatedRows.push(row);
  }

  return { success: true, rows: validatedRows };
}
