import type Database from 'better-sqlite3';
import * as fs from 'fs';
import * as path from 'path';
import { generateId } from '../connection.js';
import { PromptQueries } from './prompts.js';
import { generateSafeMediaFilename, getMediaSubdir } from '../../utils/media.js';
import type {
  Run,
  RunRecord,
  ParsedRunRecord,
  CreateRunParams,
  ImportRunResult,
  ImportSummary,
} from '../types.js';
import type { DatasetRow } from '../../jsonl/index.js';

interface ArtifactRef {
  path: string;
  mimeType: string;
  sizeBytes?: number;
  transcript?: string;
  width?: number;
  height?: number;
}

interface OutputArtifacts {
  audio?: ArtifactRef[];
  images?: ArtifactRef[];
}

interface RunToDatasetOptions {
  /** Target directory for copied media files */
  mediaDestDir?: string;
  /** Base path for relative media references in dataset rows */
  mediaBasePath?: string;
  /** Base directory for resolving source artifact paths */
  sourceBaseDir?: string;
}

export class RunQueries {
  private promptQueries: PromptQueries;

  constructor(private db: Database.Database) {
    this.promptQueries = new PromptQueries(db);
  }

  // ============================================
  // Basic CRUD Operations
  // ============================================

  /**
   * Creates a single run record in the database.
   * @returns The generated or provided run ID
   */
  createRun(params: CreateRunParams): string {
    const id = params.id ?? generateId();

    this.db
      .prepare(
        `
      INSERT INTO runs (
        id, kind, prompt_name, prompt_version_id, label_used,
        input_json, output_json, started_at, finished_at,
        latency_ms, tokens_in, tokens_out, cost_usd,
        status, error_text, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
      )
      .run(
        id,
        params.kind ?? 'app',
        params.promptName,
        params.promptVersionId,
        params.labelUsed ?? null,
        params.inputJson,
        params.outputJson ?? null,
        params.startedAt,
        params.finishedAt ?? null,
        params.latencyMs ?? null,
        params.tokensIn ?? null,
        params.tokensOut ?? null,
        params.costUsd ?? null,
        params.status ?? 'ok',
        params.errorText ?? null,
        params.metadataJson ?? null
      );

    return id;
  }

  /**
   * Check if a run with the given ID exists.
   */
  exists(id: string): boolean {
    const row = this.db.prepare('SELECT 1 FROM runs WHERE id = ?').get(id);
    return !!row;
  }

  /**
   * Get a single run by ID.
   */
  getRun(id: string): Run | null {
    const row = this.db
      .prepare(
        `
      SELECT
        id, kind, prompt_name, prompt_version_id, label_used,
        input_json, output_json, started_at, finished_at,
        latency_ms, tokens_in, tokens_out, cost_usd,
        status, error_text, metadata_json
      FROM runs
      WHERE id = ?
    `
      )
      .get(id) as any;

    if (!row) return null;

    return this.mapRowToRun(row);
  }

  /**
   * List runs with optional filters and limit.
   */
  listRuns(options?: {
    limit?: number;
    promptName?: string;
    kind?: 'app' | 'eval' | 'notebook';
  }): Run[] {
    const limit = options?.limit ?? 100;
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (options?.promptName) {
      conditions.push('prompt_name = ?');
      params.push(options.promptName);
    }

    if (options?.kind) {
      conditions.push('kind = ?');
      params.push(options.kind);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = this.db
      .prepare(
        `
      SELECT
        id, kind, prompt_name, prompt_version_id, label_used,
        input_json, output_json, started_at, finished_at,
        latency_ms, tokens_in, tokens_out, cost_usd,
        status, error_text, metadata_json
      FROM runs
      ${whereClause}
      ORDER BY started_at DESC
      LIMIT ?
    `
      )
      .all(...params, limit) as any[];

    return rows.map((row) => this.mapRowToRun(row));
  }

  private mapRowToRun(row: any): Run {
    return {
      id: row.id,
      kind: row.kind,
      promptName: row.prompt_name,
      promptVersionId: row.prompt_version_id,
      labelUsed: row.label_used,
      inputJson: row.input_json,
      outputJson: row.output_json,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      latencyMs: row.latency_ms,
      tokensIn: row.tokens_in,
      tokensOut: row.tokens_out,
      costUsd: row.cost_usd,
      status: row.status,
      errorText: row.error_text,
      metadataJson: row.metadata_json,
    };
  }

  // ============================================
  // Prompt Resolution
  // ============================================

  /**
   * Resolves a prompt reference to a version ID.
   * @param name - Prompt name
   * @param ref - Label name, version number, or version ID. Defaults to 'production'.
   * @returns Resolved version info or throws
   */
  resolvePromptRef(
    name: string,
    ref?: string | number
  ): { versionId: string; versionInt: number; labelUsed: string | null } {
    // Check prompt exists
    const prompt = this.promptQueries.getByName(name);
    if (!prompt) {
      throw new Error(`Prompt "${name}" not found`);
    }

    const effectiveRef = ref ?? 'production'; // Match SDK convention

    // Case 1: Version number (integer)
    if (typeof effectiveRef === 'number') {
      const version = this.promptQueries.getVersion(name, effectiveRef);
      if (!version) {
        throw new Error(
          `Version ${effectiveRef} not found for prompt "${name}"`
        );
      }
      return {
        versionId: version.versionId,
        versionInt: version.versionInt,
        labelUsed: null,
      };
    }

    // Case 2: Check if it looks like a version ID (16-char hex)
    if (/^[a-f0-9]{16}$/.test(effectiveRef)) {
      const version = this.promptQueries.getVersionById(effectiveRef);
      if (version && version.promptId === prompt.id) {
        return {
          versionId: effectiveRef,
          versionInt: version.versionInt,
          labelUsed: null,
        };
      }
      // Fall through to label lookup if not found or wrong prompt
    }

    // Case 3: Label lookup
    const labeled = this.promptQueries.getByLabel(name, effectiveRef);
    if (!labeled) {
      throw new Error(`Label "${effectiveRef}" not found for prompt "${name}"`);
    }
    return {
      versionId: labeled.versionId,
      versionInt: labeled.versionInt,
      labelUsed: effectiveRef,
    };
  }

  // ============================================
  // Batch Resolution (for preview/selection UI)
  // ============================================

  /**
   * Generate a deterministic ID from run data for deduplication.
   * Used when no explicit ID is provided.
   */
  private generateDeterministicId(record: RunRecord): string {
    const data = `${record.prompt.name}:${record.started_at}:${JSON.stringify(record.input)}`;
    // Simple hash using djb2 algorithm
    let hash = 5381;
    for (let i = 0; i < data.length; i++) {
      const char = data.charCodeAt(i);
      hash = (hash << 5) + hash + char; // hash * 33 + char
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash).toString(16).padStart(16, '0').slice(0, 16);
  }

  /**
   * Resolve prompt references for parsed records.
   * Mutates the records in place, adding resolution info.
   * Used by CLI preview and Extension UI.
   *
   * IMPORTANT: This resolves ALL refs ONCE upfront to avoid "production" drift
   * during a long import. The resolved versionId is cached in the resolution.
   *
   * Also handles:
   * - In-file duplicate detection (same ID appearing multiple times)
   * - Deterministic ID generation for records without explicit IDs
   */
  resolveRunRecords(records: ParsedRunRecord[]): void {
    // Cache resolved refs to avoid repeated lookups and ensure consistency
    // Key: "promptName:ref" -> resolved versionId
    const refCache = new Map<
      string,
      { versionId: string; versionInt: number; labelUsed: string | null }
    >();

    // Track IDs seen in this file to detect in-file duplicates
    const seenIds = new Set<string>();

    for (const parsed of records) {
      if (!parsed.record) continue; // Skip records with parse errors

      const record = parsed.record;
      const refValue = record.prompt.ref ?? 'production';
      const cacheKey = `${record.prompt.name}:${refValue}`;

      // Generate deterministic ID if not provided
      const effectiveId = record.id ?? this.generateDeterministicId(record);

      try {
        // Check for in-file duplicate
        if (seenIds.has(effectiveId)) {
          parsed.resolution = {
            status: 'warning',
            promptName: record.prompt.name,
            warning: 'Duplicate run ID within file',
          };
          continue;
        }
        seenIds.add(effectiveId);

        // Check for duplicate in DB
        if (this.exists(effectiveId)) {
          parsed.resolution = {
            status: 'warning',
            promptName: record.prompt.name,
            warning: 'Duplicate run ID - already exists in database',
          };
          continue;
        }

        // Use cached resolution or resolve and cache
        let resolved = refCache.get(cacheKey);
        if (!resolved) {
          resolved = this.resolvePromptRef(record.prompt.name, record.prompt.ref);
          refCache.set(cacheKey, resolved);
        }

        parsed.resolution = {
          status: 'ready',
          promptName: record.prompt.name,
          versionId: resolved.versionId,
          versionInt: resolved.versionInt,
          labelUsed: resolved.labelUsed ?? undefined,
        };

        // Store the effective ID for import
        record.id = effectiveId;
      } catch (e) {
        parsed.resolution = {
          status: 'warning',
          promptName: record.prompt.name,
          warning: (e as Error).message,
        };
      }
    }
  }

  // ============================================
  // Batch Import
  // ============================================

  private static readonly BATCH_SIZE = 500; // Rows per transaction for large imports

  /**
   * Import multiple runs from resolved records.
   * Only imports records that are marked as 'ready'.
   *
   * For large imports (>500 records), splits into multiple transactions
   * to avoid long lock times and memory issues.
   *
   * @param records - Parsed and resolved records
   * @param selectedLineNumbers - Optional set of line numbers to import. If not provided, imports all ready records.
   * @param options - Import options
   */
  importRuns(
    records: ParsedRunRecord[],
    selectedLineNumbers?: Set<number>,
    options?: { skipDuplicates?: boolean }
  ): ImportSummary {
    const results: ImportRunResult[] = [];
    const skipDuplicates = options?.skipDuplicates ?? true;

    // Filter to selected records
    const toImport = records.filter((r) => {
      if (!r.record || !r.resolution) return false;
      if (r.resolution.status !== 'ready') return false;
      if (selectedLineNumbers && !selectedLineNumbers.has(r.lineNumber))
        return false;
      return true;
    });

    // Process in batches to avoid long transactions
    const processBatch = this.db.transaction((batch: ParsedRunRecord[]) => {
      for (const parsed of batch) {
        const record = parsed.record!;
        const resolution = parsed.resolution!;

        try {
          // Double-check for duplicates (in case DB changed since resolution)
          if (record.id && skipDuplicates && this.exists(record.id)) {
            results.push({
              lineNumber: parsed.lineNumber,
              id: record.id,
              status: 'skipped',
              error: 'Duplicate ID',
            });
            continue;
          }

          const id = this.createRun({
            id: record.id,
            kind: record.kind ?? 'app',
            promptName: resolution.promptName,
            promptVersionId: resolution.versionId!,
            labelUsed: resolution.labelUsed,
            inputJson: JSON.stringify(record.input),
            outputJson:
              record.output !== undefined
                ? JSON.stringify(record.output)
                : null,
            startedAt: record.started_at,
            finishedAt: record.finished_at,
            latencyMs: record.latency_ms,
            tokensIn: record.tokens_in,
            tokensOut: record.tokens_out,
            costUsd: record.cost_usd,
            status: record.status ?? 'ok',
            errorText: record.error,
            metadataJson: record.metadata
              ? JSON.stringify(record.metadata)
              : null,
          });

          results.push({
            lineNumber: parsed.lineNumber,
            id,
            status: 'created',
          });
        } catch (e) {
          results.push({
            lineNumber: parsed.lineNumber,
            id: record.id ?? `line-${parsed.lineNumber}`,
            status: 'error',
            error: (e as Error).message,
          });
        }
      }
    });

    // Process in chunks of BATCH_SIZE
    for (let i = 0; i < toImport.length; i += RunQueries.BATCH_SIZE) {
      const batch = toImport.slice(i, i + RunQueries.BATCH_SIZE);
      processBatch(batch);
    }

    return {
      total: toImport.length,
      created: results.filter((r) => r.status === 'created').length,
      skipped: results.filter((r) => r.status === 'skipped').length,
      errors: results.filter((r) => r.status === 'error').length,
      results,
    };
  }

  // ============================================
  // Runs-to-Eval Dataset Conversion
  // ============================================

  /**
   * Convert runs to dataset rows for eval.
   * Transforms: run.input → dataset.input, run.output → dataset.expected
   *
   * When mediaDestDir is provided, artifacts are copied and paths updated.
   */
  runsToDatasetRows(runIds: string[], options?: RunToDatasetOptions): DatasetRow[] {
    const rows: DatasetRow[] = [];
    const { mediaDestDir, mediaBasePath = 'assets', sourceBaseDir } = options || {};

    for (const runId of runIds) {
      const run = this.getRun(runId);
      if (!run) continue;

      let expected = run.outputJson ? JSON.parse(run.outputJson) : null;

      // If output has artifacts and mediaDestDir is provided, copy files
      if (expected?.artifacts && mediaDestDir) {
        expected = this.copyArtifactsAndUpdatePaths(
          expected,
          runId,
          mediaDestDir,
          mediaBasePath,
          sourceBaseDir
        );
      }

      rows.push({
        input: JSON.parse(run.inputJson),
        expected,
        metadata: {
          source_run_id: run.id,
          source_timestamp: run.startedAt,
          ...(run.metadataJson
            ? { source_metadata: JSON.parse(run.metadataJson) }
            : {}),
        },
      });
    }

    return rows;
  }

  /**
   * Copy artifacts to destination and return updated output with new paths.
   */
  private copyArtifactsAndUpdatePaths(
    output: { artifacts?: OutputArtifacts; [key: string]: unknown },
    runId: string,
    destDir: string,
    basePath: string,
    sourceBaseDir?: string
  ): typeof output {
    if (!output.artifacts) return output;

    const copyArtifact = (
      artifact: ArtifactRef,
      idx: number,
      type: 'audio' | 'images'
    ): ArtifactRef => {
      // Include type in source ID to prevent collisions between audio[0] and images[0]
      const newFilename = generateSafeMediaFilename(artifact.path, `${runId}-${type}`, idx);
      const subdir = getMediaSubdir(artifact.mimeType);
      const destSubdir = path.join(destDir, subdir);

      // Ensure destination directory exists
      fs.mkdirSync(destSubdir, { recursive: true });

      // Resolve source path (may be relative to workspace)
      const srcPath = sourceBaseDir
        ? path.resolve(sourceBaseDir, artifact.path)
        : artifact.path;

      const destPath = path.join(destSubdir, newFilename);

      try {
        fs.copyFileSync(srcPath, destPath);
      } catch {
        // If copy fails, keep original path
        return artifact;
      }

      // Return artifact with updated relative path
      return {
        ...artifact,
        path: `${basePath}/${subdir}/${newFilename}`,
      };
    };

    return {
      ...output,
      artifacts: {
        audio: output.artifacts.audio?.map((a, i) => copyArtifact(a, i, 'audio')),
        images: output.artifacts.images?.map((a, i) => copyArtifact(a, i, 'images')),
      },
    };
  }
}
