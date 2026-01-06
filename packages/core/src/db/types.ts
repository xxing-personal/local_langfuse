export interface DbStatement {
  run(...params: unknown[]): { changes: number; lastInsertRowid?: number | bigint };
  get<T = unknown>(...params: unknown[]): T | undefined;
  all<T = unknown>(...params: unknown[]): T[];
}

export interface DbClient {
  prepare(sql: string): DbStatement;
  exec(sql: string): unknown;
  pragma(sql: string): unknown[];
  transaction<T extends (...args: any[]) => any>(fn: T): T;
  close(): void;
}

// ============================================
// JSONL Import Types
// ============================================

/**
 * A run record as it appears in JSONL files.
 * Used by producers (web apps, scripts) to export runs.
 *
 * NOTE: `input`, `output`, and `metadata` are JSON objects in the JSONL file.
 * They are serialized to strings (input_json, output_json, metadata_json) when
 * stored in SQLite.
 */
export interface RunRecord {
  /** Unique run ID. If omitted, will be auto-generated. Used for deduplication. */
  id?: string;

  /** Run kind. Defaults to 'app'. */
  kind?: 'app' | 'eval' | 'notebook';

  /** Prompt reference for resolution */
  prompt: {
    /** Prompt name (required, must exist in database) */
    name: string;
    /** Label name, version number, or version ID. Defaults to "production". */
    ref?: string | number;
  };

  /** Input variables passed to the prompt (required). Serialized to input_json in DB. */
  input: Record<string, unknown>;

  /** LLM output. Serialized to output_json in DB. */
  output?: unknown;

  /** ISO 8601 timestamp when run started (required) */
  started_at: string;

  /** ISO 8601 timestamp when run finished */
  finished_at?: string;

  /** Latency in milliseconds */
  latency_ms?: number;

  /** Input token count */
  tokens_in?: number;

  /** Output token count */
  tokens_out?: number;

  /** Cost in USD */
  cost_usd?: number;

  /** Run status. Defaults to 'ok'. */
  status?: 'ok' | 'error';

  /** Error message if status is 'error' */
  error?: string;

  /** Arbitrary metadata. Serialized to metadata_json in DB. */
  metadata?: Record<string, unknown>;
}

/**
 * Result of parsing a single JSONL line.
 */
export interface ParsedRunRecord {
  /** 1-based line number in the file */
  lineNumber: number;

  /** Raw line content (for debugging) */
  rawLine: string;

  /** Parsed record (if valid JSON and passes schema validation) */
  record?: RunRecord;

  /** Parse or validation error message */
  parseError?: string;

  /** Resolution result (populated after resolveRunRecords is called) */
  resolution?: {
    status: 'ready' | 'warning' | 'error';
    promptName: string;
    versionId?: string;
    versionInt?: number;
    labelUsed?: string;
    warning?: string;
  };
}

/**
 * Summary of parsing results.
 */
export interface ParseSummary {
  total: number;
  valid: number;
  parseErrors: number;
  ready: number;
  warnings: number;
}

/**
 * Result of importing a single run.
 */
export interface ImportRunResult {
  lineNumber: number;
  id: string;
  status: 'created' | 'skipped' | 'error';
  error?: string;
}

/**
 * Summary of import operation.
 */
export interface ImportSummary {
  total: number;
  created: number;
  skipped: number;
  errors: number;
  results: ImportRunResult[];
}

/**
 * Parameters for creating a run in the database.
 */
export interface CreateRunParams {
  id?: string;
  kind?: 'app' | 'eval' | 'notebook';
  promptName: string;
  promptVersionId: string;
  labelUsed?: string | null;
  inputJson: string;
  outputJson?: string | null;
  startedAt: string;
  finishedAt?: string | null;
  latencyMs?: number | null;
  tokensIn?: number | null;
  tokensOut?: number | null;
  costUsd?: number | null;
  status?: 'ok' | 'error';
  errorText?: string | null;
  metadataJson?: string | null;
}

/**
 * A run as stored/retrieved from the database.
 */
export interface Run {
  id: string;
  kind: 'app' | 'eval' | 'notebook';
  promptName: string;
  promptVersionId: string;
  labelUsed: string | null;
  inputJson: string;
  outputJson: string | null;
  startedAt: string;
  finishedAt: string | null;
  latencyMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  status: 'ok' | 'error';
  errorText: string | null;
  metadataJson: string | null;
}

// DatasetRow is now exported from '../jsonl/index.js' as the canonical type
