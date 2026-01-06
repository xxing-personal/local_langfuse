import { existsSync, readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import Database from 'better-sqlite3';
import pLimit from 'p-limit';
import {
  DatasetQueries,
  EvalQueries,
  PromptQueries,
  parseEvalSpec,
  compile,
  compileChat,
  runScorers,
  runScorersAsync,
  aggregateScores,
  parseDatasetJsonlStrict,
  runMigrations,
  RUNNER_TYPES,
  type ParsedEvalSpec,
  type DatasetRow,
  type ScorerResult,
  type LLMProvider,
  type LLMMessage,
  type ArtifactRef,
} from '@local-promptops/core';
import { resolveDbPath } from './init.js';
import {
  createArtifactManager,
  executeRealtimeEval,
  executeImageEval,
  resolveMediaRefs,
  type ArtifactManager,
} from './multimedia-runners.js';

const MIGRATIONS_DIR = new URL('../../../../migrations', import.meta.url).pathname;

export interface EvalRunOptions {
  db?: string;
  verbose?: boolean;
  concurrency?: number;
  dryRun?: boolean;
}

export interface EvalRunAsyncOptions extends EvalRunOptions {
  provider?: LLMProvider;
  model?: string;
  retries?: number;
  timeout?: number;
  /** OpenAI API key for realtime/image runners */
  apiKey?: string;
  /** Base directory for artifacts (default: .promptops/artifacts) */
  artifactDir?: string;
  /** Project root directory for resolving relative paths */
  projectRoot?: string;
}

export interface EvalRunResult {
  runId: string;
  status: 'done' | 'failed';
  totalRows: number;
  successRows: number;
  errorRows: number;
  scores: Record<string, { mean: number; passRate: number; count: number }>;
  durationMs: number;
}

/**
 * Runs an evaluation spec.
 *
 * Note: This is a simplified synchronous runner. For async LLM calls,
 * you would need to inject an LLM provider and use async execution.
 *
 * @param specName - The eval spec name or path to spec file
 * @param options - Run options
 * @returns Evaluation result
 */
export function evalRunCommand(
  specName: string,
  options: EvalRunOptions
): EvalRunResult {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Apply any pending migrations to existing databases
  runMigrations(db, MIGRATIONS_DIR);

  const startTime = Date.now();

  try {
    const evalQueries = new EvalQueries(db);
    const datasetQueries = new DatasetQueries(db);
    const promptQueries = new PromptQueries(db);

    // Load eval spec
    let spec: ParsedEvalSpec;
    let evalSpecId: string;

    // Check if it's a file path
    if (specName.endsWith('.yaml') || specName.endsWith('.yml')) {
      if (!existsSync(specName)) {
        throw new Error(`Eval spec file not found: ${specName}`);
      }
      const yamlContent = readFileSync(specName, 'utf8');
      spec = parseEvalSpec(yamlContent);

      // Check if spec exists in DB, create if not
      let dbSpec = evalQueries.getSpecByName(spec.name);
      if (!dbSpec) {
        evalSpecId = evalQueries.createSpec({ name: spec.name, specYaml: yamlContent });
      } else {
        evalSpecId = dbSpec.id;
      }
    } else {
      // Load from database
      const dbSpec = evalQueries.getSpecByName(specName);
      if (!dbSpec) {
        throw new Error(`Eval spec "${specName}" not found`);
      }
      spec = parseEvalSpec(dbSpec.specYaml);
      evalSpecId = dbSpec.id;
    }

    // Load dataset
    const dataset = datasetQueries.getByName(spec.dataset);
    if (!dataset) {
      throw new Error(`Dataset "${spec.dataset}" not found`);
    }

    // Parse dataset rows
    let rows: DatasetRow[];
    if (dataset.storageKind === 'blob' && dataset.blob) {
      rows = parseDatasetJsonlStrict(dataset.blob.toString('utf8'));
    } else if (dataset.storageKind === 'path' && dataset.path) {
      if (!existsSync(dataset.path)) {
        throw new Error(`Dataset file not found: ${dataset.path}`);
      }
      rows = parseDatasetJsonlStrict(readFileSync(dataset.path, 'utf8'));
    } else {
      throw new Error(`Dataset "${spec.dataset}" has no content`);
    }

    // Load prompt
    const refParts = spec.prompt.ref.split(':');
    if (refParts.length !== 2) {
      throw new Error(`Invalid prompt ref format: "${spec.prompt.ref}". Expected "type:value" (e.g., "label:production")`);
    }
    const [refType, refValue] = refParts;

    const prompt = promptQueries.getByName(spec.prompt.name);
    if (!prompt) {
      throw new Error(`Prompt "${spec.prompt.name}" not found`);
    }

    let promptVersion;
    if (refType === 'label') {
      promptVersion = promptQueries.getByLabel(spec.prompt.name, refValue);
      if (!promptVersion) {
        throw new Error(`Label "${refValue}" not found for prompt "${spec.prompt.name}"`);
      }
    } else if (refType === 'version') {
      promptVersion = promptQueries.getVersion(spec.prompt.name, parseInt(refValue, 10));
      if (!promptVersion) {
        throw new Error(`Version ${refValue} not found for prompt "${spec.prompt.name}"`);
      }
    } else {
      throw new Error(`Invalid prompt ref type: ${refType}`);
    }

    if (options.dryRun) {
      return {
        runId: 'dry-run',
        status: 'done',
        totalRows: rows.length,
        successRows: rows.length,
        errorRows: 0,
        scores: {},
        durationMs: Date.now() - startTime,
      };
    }

    // Get prompt version count for metadata
    const promptVersionCount = promptQueries.listVersions(prompt.id).length;

    // Build run metadata (sync mode - no model)
    const runMetadata = {
      generatedBy: 'cli',
      model: null,
      promptVersionCount,
    };

    // Create eval run with resolved prompt snapshot
    const runId = evalQueries.createRun({
      evalSpecId,
      datasetId: dataset.id,
      promptRefType: refType as 'label' | 'version',
      promptRefValue: refValue,
      promptName: spec.prompt.name,
      promptVersionId: promptVersion.versionId,
      runMetadataJson: JSON.stringify(runMetadata),
    });

    evalQueries.updateRunStatus(runId, 'running', { startedAt: true });

    // Process rows (sync mode - no LLM calls, no usage tracking)
    const allScores: ScorerResult[][] = [];
    let successRows = 0;
    let errorRows = 0;
    const itemResults: Array<{
      evalRunId: string;
      rowIndex: number;
      inputJson: string;
      outputJson?: string;
      expectedJson?: string;
      scoresJson?: string;
      errorText?: string;
    }> = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];

      try {
        // Compile prompt with input variables
        let output: string | unknown[];
        if (prompt.type === 'chat') {
          const messages = JSON.parse(promptVersion.content);
          output = compileChat(messages, row.input as Record<string, unknown>);
        } else {
          output = compile(promptVersion.content, row.input as Record<string, unknown>);
        }

        // Run scorers
        const scores = runScorers(spec.scorers, { output }, row.expected as Record<string, unknown> | undefined);
        allScores.push(scores);

        itemResults.push({
          evalRunId: runId,
          rowIndex: i,
          inputJson: JSON.stringify(row.input),
          outputJson: JSON.stringify(output),
          expectedJson: row.expected ? JSON.stringify(row.expected) : undefined,
          scoresJson: JSON.stringify(scores),
        });

        successRows++;

        if (options.verbose) {
          console.log(`Row ${i + 1}/${rows.length}: ${scores.every(s => s.passed) ? 'PASS' : 'FAIL'}`);
        }
      } catch (error) {
        errorRows++;

        itemResults.push({
          evalRunId: runId,
          rowIndex: i,
          inputJson: JSON.stringify(row.input),
          expectedJson: row.expected ? JSON.stringify(row.expected) : undefined,
          errorText: (error as Error).message,
        });

        if (options.verbose) {
          console.log(`Row ${i + 1}/${rows.length}: ERROR - ${(error as Error).message}`);
        }
      }
    }

    // Batch insert results
    evalQueries.batchCreateItemResults(itemResults);

    // Calculate summary
    const scoreStats = aggregateScores(allScores);
    const summary = {
      totalRows: rows.length,
      successRows,
      errorRows,
      scores: scoreStats,
    };

    // Update run status
    evalQueries.updateRunStatus(runId, errorRows === rows.length ? 'failed' : 'done', {
      finishedAt: true,
      summaryJson: JSON.stringify(summary),
    });

    return {
      runId,
      status: errorRows === rows.length ? 'failed' : 'done',
      totalRows: rows.length,
      successRows,
      errorRows,
      scores: scoreStats,
      durationMs: Date.now() - startTime,
    };
  } finally {
    db.close();
  }
}

/**
 * Runs an evaluation spec asynchronously with LLM execution.
 *
 * This version actually calls the LLM provider to generate responses
 * and uses async scorers for llm_judge support.
 *
 * @param specName - The eval spec name or path to spec file
 * @param options - Run options including provider and model
 * @returns Evaluation result
 */
export async function evalRunCommandAsync(
  specName: string,
  options: EvalRunAsyncOptions
): Promise<EvalRunResult> {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Apply any pending migrations to existing databases
  runMigrations(db, MIGRATIONS_DIR);

  const startTime = Date.now();

  try {
    const evalQueries = new EvalQueries(db);
    const datasetQueries = new DatasetQueries(db);
    const promptQueries = new PromptQueries(db);

    // Load eval spec
    let spec: ParsedEvalSpec;
    let evalSpecId: string;

    // Check if it's a file path
    if (specName.endsWith('.yaml') || specName.endsWith('.yml')) {
      if (!existsSync(specName)) {
        throw new Error(`Eval spec file not found: ${specName}`);
      }
      const yamlContent = readFileSync(specName, 'utf8');
      spec = parseEvalSpec(yamlContent);

      // Check if spec exists in DB, create if not
      let dbSpec = evalQueries.getSpecByName(spec.name);
      if (!dbSpec) {
        evalSpecId = evalQueries.createSpec({ name: spec.name, specYaml: yamlContent });
      } else {
        evalSpecId = dbSpec.id;
      }
    } else {
      // Load from database
      const dbSpec = evalQueries.getSpecByName(specName);
      if (!dbSpec) {
        throw new Error(`Eval spec "${specName}" not found`);
      }
      spec = parseEvalSpec(dbSpec.specYaml);
      evalSpecId = dbSpec.id;
    }

    // Load dataset
    const dataset = datasetQueries.getByName(spec.dataset);
    if (!dataset) {
      throw new Error(`Dataset "${spec.dataset}" not found`);
    }

    // Parse dataset rows
    let rows: DatasetRow[];
    if (dataset.storageKind === 'blob' && dataset.blob) {
      rows = parseDatasetJsonlStrict(dataset.blob.toString('utf8'));
    } else if (dataset.storageKind === 'path' && dataset.path) {
      if (!existsSync(dataset.path)) {
        throw new Error(`Dataset file not found: ${dataset.path}`);
      }
      rows = parseDatasetJsonlStrict(readFileSync(dataset.path, 'utf8'));
    } else {
      throw new Error(`Dataset "${spec.dataset}" has no content`);
    }

    // Load prompt
    const refParts = spec.prompt.ref.split(':');
    if (refParts.length !== 2) {
      throw new Error(`Invalid prompt ref format: "${spec.prompt.ref}". Expected "type:value" (e.g., "label:production")`);
    }
    const [refType, refValue] = refParts;

    const prompt = promptQueries.getByName(spec.prompt.name);
    if (!prompt) {
      throw new Error(`Prompt "${spec.prompt.name}" not found`);
    }

    let promptVersion;
    if (refType === 'label') {
      promptVersion = promptQueries.getByLabel(spec.prompt.name, refValue);
      if (!promptVersion) {
        throw new Error(`Label "${refValue}" not found for prompt "${spec.prompt.name}"`);
      }
    } else if (refType === 'version') {
      promptVersion = promptQueries.getVersion(spec.prompt.name, parseInt(refValue, 10));
      if (!promptVersion) {
        throw new Error(`Version ${refValue} not found for prompt "${spec.prompt.name}"`);
      }
    } else {
      throw new Error(`Invalid prompt ref type: ${refType}`);
    }

    // Determine runner type and model
    const runnerType = spec.runner?.type ?? RUNNER_TYPES.SYNC;
    const model = options.model ?? 'gpt-4';

    // Check if model is a Gemini image model
    // Supported: gemini-2.5-flash-image (Nano Banana), gemini-3-pro-image-preview (Nano Banana Pro)
    const isGeminiModel = model === 'gemini-2.5-flash-image' ||
                          model === 'gemini-3-pro-image-preview';

    // Validate API key for realtime/image runners
    // Use GOOGLE_API_KEY for Gemini models, OPENAI_API_KEY for OpenAI models
    let apiKey: string | undefined;
    if (isGeminiModel) {
      apiKey = options.apiKey ?? process.env.GOOGLE_API_KEY;
      if (runnerType === RUNNER_TYPES.IMAGE && !apiKey) {
        throw new Error('Google API key required for Gemini image models. Set GOOGLE_API_KEY or pass --api-key');
      }
    } else {
      apiKey = options.apiKey ?? process.env.OPENAI_API_KEY;
      if ((runnerType === RUNNER_TYPES.REALTIME || runnerType === RUNNER_TYPES.IMAGE) && !apiKey) {
        throw new Error(`OpenAI API key required for ${runnerType} runner. Set OPENAI_API_KEY or pass --api-key`);
      }
    }

    // Determine project root for resolving relative paths
    const projectRoot = options.projectRoot ?? process.cwd();

    // Media paths are always resolved relative to the project root.
    // The .promptops/ directory convention requires project-root-relative paths.
    const mediaBaseDir = projectRoot;

    if (options.dryRun) {
      return {
        runId: 'dry-run',
        status: 'done',
        totalRows: rows.length,
        successRows: rows.length,
        errorRows: 0,
        scores: {},
        durationMs: Date.now() - startTime,
      };
    }

    // Get prompt version count for metadata
    const promptVersionCount = promptQueries.listVersions(prompt.id).length;

    // Build run metadata (async mode - includes model and runner type)
    const runMetadata = {
      generatedBy: 'cli',
      model,
      runnerType,
      promptVersionCount,
    };

    // Create eval run with resolved prompt snapshot
    const runId = evalQueries.createRun({
      evalSpecId,
      datasetId: dataset.id,
      promptRefType: refType as 'label' | 'version',
      promptRefValue: refValue,
      promptName: spec.prompt.name,
      promptVersionId: promptVersion.versionId,
      runMetadataJson: JSON.stringify(runMetadata),
    });

    evalQueries.updateRunStatus(runId, 'running', { startedAt: true });

    // Set up artifact manager for multimedia runners
    const artifactDir = options.artifactDir ?? resolve(projectRoot, '.promptops', 'artifacts');
    const artifactManager = createArtifactManager(artifactDir, runId);

    // Set up concurrency control
    const concurrency = options.concurrency ?? spec.runner?.concurrency ?? 5;
    const limit = pLimit(concurrency);

    // Process rows with concurrency control
    const allScores: ScorerResult[][] = [];
    let successRows = 0;
    let errorRows = 0;
    const itemResults: Array<{
      evalRunId: string;
      rowIndex: number;
      inputJson: string;
      outputJson?: string;
      expectedJson?: string;
      scoresJson?: string;
      errorText?: string;
      usageJson?: string;
    }> = [];

    // Create processing tasks
    const timeout = options.timeout ?? 30000; // Default 30s timeout
    const maxRetries = options.retries ?? spec.runner?.retries ?? 3;

    // LLM response type with optional usage
    type LLMResponseWithUsage = {
      content: string;
      usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
    };

    const callWithRetry = async (
      fn: () => Promise<LLMResponseWithUsage>,
      retries: number
    ): Promise<LLMResponseWithUsage> => {
      for (let attempt = 0; attempt <= retries; attempt++) {
        try {
          return await fn();
        } catch (error) {
          const isRetryable = error instanceof Error &&
            'retryable' in error &&
            (error as { retryable: boolean }).retryable;

          if (attempt === retries || !isRetryable) {
            throw error;
          }

          // Exponential backoff: 1s, 2s, 4s, ...
          const delay = Math.pow(2, attempt) * 1000;
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
      throw new Error('Retry logic exhausted unexpectedly');
    };

    const processRow = async (row: DatasetRow, index: number) => {
      try {
        // Resolve media references for prompt compilation
        // Use mediaBaseDir to properly resolve paths relative to dataset location
        const vars = resolveMediaRefs(row, mediaBaseDir);

        // Compile prompt with input variables (including media refs)
        let compiledPrompt: string;
        let messages: LLMMessage[];
        if (prompt.type === 'chat') {
          let chatMessages;
          try {
            chatMessages = JSON.parse(promptVersion.content);
          } catch {
            throw new Error(`Invalid JSON in chat prompt "${spec.prompt.name}"`);
          }
          const compiled = compileChat(chatMessages, vars);
          messages = compiled.map((m: { role: string; content: string }) => ({
            role: m.role as 'system' | 'user' | 'assistant',
            content: m.content,
          }));
          compiledPrompt = messages.map(m => m.content).join('\n');
        } else {
          compiledPrompt = compile(promptVersion.content, vars);
          messages = [{ role: 'user' as const, content: compiledPrompt }];
        }

        let output: string;
        let usage: LLMResponseWithUsage['usage'] | undefined;
        let artifacts: { audio?: ArtifactRef[]; images?: ArtifactRef[] } | undefined;

        // Execute based on runner type
        if (runnerType === RUNNER_TYPES.REALTIME) {
          // Realtime audio runner
          const realtimeResult = await executeRealtimeEval(
            row,
            index,
            compiledPrompt,
            spec.runner.realtime || {},
            artifactManager,
            apiKey!,
            mediaBaseDir
          );
          output = realtimeResult.transcript;
          artifacts = { audio: realtimeResult.audioArtifacts };
        } else if (runnerType === RUNNER_TYPES.IMAGE) {
          // Image generation/edit runner
          // Merge CLI model option into runner config (CLI takes precedence)
          const imageConfig = { ...spec.runner.image, model };
          const imageResult = await executeImageEval(
            row,
            index,
            compiledPrompt,
            imageConfig,
            artifactManager,
            apiKey!,
            mediaBaseDir  // Pass projectRoot for image edit mode
          );
          output = imageResult.revisedPrompt || compiledPrompt;
          artifacts = { images: imageResult.imageArtifacts };
        } else {
          // Default sync runner - call LLM if provider is available
          if (options.provider) {
            const llmResponse = await callWithRetry(async () => {
              const controller = new AbortController();
              const timeoutId = setTimeout(() => controller.abort(), timeout);

              try {
                const response = await options.provider!.chat({
                  messages,
                  model,
                  signal: controller.signal,
                });
                return {
                  content: response.content,
                  usage: response.usage,
                };
              } finally {
                clearTimeout(timeoutId);
              }
            }, maxRetries);
            output = llmResponse.content;
            usage = llmResponse.usage;
          } else {
            // Fallback to compiled prompt (for testing without provider)
            output = messages.map(m => m.content).join('\n');
          }
        }

        // Run scorers (async to support llm_judge)
        const scores = await runScorersAsync(
          spec.scorers,
          { output, artifacts },
          row.expected as Record<string, unknown> | undefined,
          options.provider,
          model
        );

        return {
          index,
          success: true,
          output,
          scores,
          expected: row.expected,
          input: row.input,
          usage,
          artifacts,
        };
      } catch (error) {
        return {
          index,
          success: false,
          error: (error as Error).message,
          input: row.input,
          expected: row.expected,
        };
      }
    };

    // Execute all rows with concurrency limit
    const results = await Promise.all(
      rows.map((row, index) => limit(() => processRow(row, index)))
    );

    // Collect results in order
    for (const result of results.sort((a, b) => a.index - b.index)) {
      if (result.success && 'scores' in result && result.scores) {
        const scores = result.scores;
        allScores.push(scores);
        successRows++;

        // Build output object including artifacts if present
        const outputObj: Record<string, unknown> = { content: result.output };
        if ('artifacts' in result && result.artifacts) {
          outputObj.artifacts = result.artifacts;
        }

        itemResults.push({
          evalRunId: runId,
          rowIndex: result.index,
          inputJson: JSON.stringify(result.input),
          outputJson: JSON.stringify(outputObj),
          expectedJson: result.expected ? JSON.stringify(result.expected) : undefined,
          scoresJson: JSON.stringify(scores),
          usageJson: 'usage' in result && result.usage ? JSON.stringify(result.usage) : undefined,
        });

        if (options.verbose) {
          const artifactInfo = 'artifacts' in result && result.artifacts
            ? ` [${(result.artifacts.audio?.length || 0)} audio, ${(result.artifacts.images?.length || 0)} images]`
            : '';
          console.log(`Row ${result.index + 1}/${rows.length}: ${scores.every(s => s.passed) ? 'PASS' : 'FAIL'}${artifactInfo}`);
        }
      } else {
        errorRows++;

        itemResults.push({
          evalRunId: runId,
          rowIndex: result.index,
          inputJson: JSON.stringify(result.input),
          expectedJson: result.expected ? JSON.stringify(result.expected) : undefined,
          errorText: 'error' in result ? (result.error as string) : 'Unknown error',
        });

        if (options.verbose) {
          console.log(`Row ${result.index + 1}/${rows.length}: ERROR - ${'error' in result ? result.error : 'Unknown'}`);
        }
      }
    }

    // Batch insert results
    evalQueries.batchCreateItemResults(itemResults);

    // Calculate summary
    const scoreStats = aggregateScores(allScores);
    const summary = {
      totalRows: rows.length,
      successRows,
      errorRows,
      scores: scoreStats,
    };

    // Update run status
    evalQueries.updateRunStatus(runId, errorRows === rows.length ? 'failed' : 'done', {
      finishedAt: true,
      summaryJson: JSON.stringify(summary),
    });

    return {
      runId,
      status: errorRows === rows.length ? 'failed' : 'done',
      totalRows: rows.length,
      successRows,
      errorRows,
      scores: scoreStats,
      durationMs: Date.now() - startTime,
    };
  } finally {
    db.close();
  }
}

export interface EvalImportOptions {
  db?: string;
  force?: boolean;
}

export interface EvalImportResult {
  name: string;
  id: string;
  action: 'created' | 'updated' | 'skipped';
}

/**
 * Imports an eval spec from a YAML file into the database.
 *
 * @param filePath - Path to the eval spec YAML file
 * @param options - Import options
 * @returns Import result
 */
export function evalImportCommand(
  filePath: string,
  options: EvalImportOptions
): EvalImportResult {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  if (!existsSync(filePath)) {
    throw new Error(`Eval spec file not found: ${filePath}`);
  }

  const yamlContent = readFileSync(filePath, 'utf8');
  const spec = parseEvalSpec(yamlContent);

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  try {
    const evalQueries = new EvalQueries(db);

    // Check if spec already exists
    const existing = evalQueries.getSpecByName(spec.name);

    if (existing) {
      if (options.force) {
        // Update existing spec
        evalQueries.updateSpec(existing.id, yamlContent);
        return {
          name: spec.name,
          id: existing.id,
          action: 'updated',
        };
      } else {
        return {
          name: spec.name,
          id: existing.id,
          action: 'skipped',
        };
      }
    }

    // Create new spec
    const id = evalQueries.createSpec({
      name: spec.name,
      specYaml: yamlContent,
    });

    return {
      name: spec.name,
      id,
      action: 'created',
    };
  } finally {
    db.close();
  }
}

export interface EvalListOptions {
  db?: string;
}

export interface EvalSpecInfo {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  runsCount: number;
  lastRunStatus: string | null;
}

/**
 * Lists all eval specs.
 */
export function evalListCommand(options: EvalListOptions): EvalSpecInfo[] {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath, { readonly: true });
  db.pragma('foreign_keys = ON');

  try {
    const rows = db.prepare(`
      SELECT
        es.id,
        es.name,
        es.created_at,
        es.updated_at,
        (SELECT COUNT(*) FROM eval_runs WHERE eval_spec_id = es.id) as runs_count,
        (SELECT status FROM eval_runs WHERE eval_spec_id = es.id ORDER BY created_at DESC LIMIT 1) as last_run_status
      FROM eval_specs es
      ORDER BY es.name
    `).all() as Array<{
      id: string;
      name: string;
      created_at: string;
      updated_at: string;
      runs_count: number;
      last_run_status: string | null;
    }>;

    return rows.map(row => ({
      id: row.id,
      name: row.name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      runsCount: row.runs_count,
      lastRunStatus: row.last_run_status,
    }));
  } finally {
    db.close();
  }
}

/**
 * Gets results for an eval run.
 */
export function evalResultsCommand(
  runId: string,
  options: { db?: string }
): {
  run: {
    id: string;
    status: string;
    startedAt: string | null;
    finishedAt: string | null;
    summary: unknown;
  };
  results: Array<{
    rowIndex: number;
    input: unknown;
    output: unknown;
    expected: unknown;
    scores: unknown;
    error: string | null;
  }>;
} {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath, { readonly: true });
  db.pragma('foreign_keys = ON');

  try {
    const evalQueries = new EvalQueries(db);

    const run = evalQueries.getRun(runId);
    if (!run) {
      throw new Error(`Eval run "${runId}" not found`);
    }

    const results = evalQueries.getResults(runId);

    return {
      run: {
        id: run.id,
        status: run.status,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt,
        summary: run.summaryJson ? JSON.parse(run.summaryJson) : null,
      },
      results: results.map(r => ({
        rowIndex: r.rowIndex,
        input: JSON.parse(r.inputJson),
        output: r.outputJson ? JSON.parse(r.outputJson) : null,
        expected: r.expectedJson ? JSON.parse(r.expectedJson) : null,
        scores: r.scoresJson ? JSON.parse(r.scoresJson) : null,
        error: r.errorText,
      })),
    };
  } finally {
    db.close();
  }
}
