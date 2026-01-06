import Database from 'better-sqlite3';
import {
  compile,
  compileChat,
  generateId,
  type Message,
} from '@local-promptops/core';
import type { PromptRef, GetPromptOptions, RunParams } from './types.js';

/**
 * PromptManager provides the main SDK interface for:
 * - Fetching prompts by name, label, or version
 * - Compiling prompts with variables
 * - Logging runs for observability
 */
export class PromptManager {
  private db: Database.Database;

  /**
   * Creates a new PromptManager connected to the specified database.
   *
   * @param dbPath - Path to the SQLite database file
   */
  constructor(dbPath: string) {
    this.db = new Database(dbPath, { readonly: false });
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
  }

  /**
   * Gets a prompt by name, optionally specifying a label or version.
   *
   * - If `version` is specified, fetches that exact version
   * - If `label` is specified, fetches the version that label points to
   * - If neither is specified, fetches the 'production' label (or throws if not set)
   *
   * @param name - The prompt name
   * @param options - Options for label or version
   * @returns The prompt reference with content and metadata
   * @throws Error if the prompt is not found
   */
  getPrompt(name: string, options?: GetPromptOptions): PromptRef {
    let row: any;

    if (options?.version !== undefined) {
      // Fetch by specific version
      row = this.db.prepare(`
        SELECT pv.id as version_id, pv.version_int, pv.content, pv.config_json,
               p.name, p.type
        FROM prompt_versions pv
        JOIN prompts p ON p.id = pv.prompt_id
        WHERE p.name = ? AND pv.version_int = ?
      `).get(name, options.version);

      if (!row) {
        throw new Error(`Prompt "${name}" version ${options.version} not found`);
      }
    } else {
      // Fetch by label (default: production)
      const label = options?.label ?? 'production';
      row = this.db.prepare(`
        SELECT pv.id as version_id, pv.version_int, pv.content, pv.config_json,
               p.name, p.type
        FROM prompt_labels pl
        JOIN prompt_versions pv ON pv.id = pl.prompt_version_id
        JOIN prompts p ON p.id = pv.prompt_id
        WHERE p.name = ? AND pl.label = ?
      `).get(name, label);

      if (!row) {
        throw new Error(`Prompt "${name}" with label "${label}" not found`);
      }
    }

    return {
      name: row.name,
      versionId: row.version_id,
      versionInt: row.version_int,
      type: row.type,
      content: row.content,
      config: row.config_json ? JSON.parse(row.config_json) : {},
    };
  }

  /**
   * Compiles a prompt with the given variables.
   *
   * For text prompts, returns a compiled string.
   * For chat prompts, returns an array of compiled messages.
   *
   * @param prompt - The prompt reference from getPrompt()
   * @param vars - Variables to substitute
   * @returns Compiled string or message array
   */
  compile(prompt: PromptRef, vars: Record<string, unknown>): string | Message[] {
    if (prompt.type === 'chat') {
      const messages = JSON.parse(prompt.content) as Message[];
      return compileChat(messages, vars, { strict: true });
    }
    return compile(prompt.content, vars, { strict: true });
  }

  /**
   * Logs a run for observability.
   *
   * @param params - Run parameters including prompt version, input, output, and metadata
   * @returns The generated run ID
   */
  logRun(params: RunParams): string {
    const id = generateId();

    this.db.prepare(`
      INSERT INTO runs (
        id, kind, prompt_name, prompt_version_id, label_used, input_json, output_json,
        latency_ms, tokens_in, tokens_out, cost_usd, status, error_text, metadata_json
      ) VALUES (
        ?, 'app',
        (SELECT p.name FROM prompts p JOIN prompt_versions pv ON p.id = pv.prompt_id WHERE pv.id = ?),
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `).run(
      id,
      params.promptVersionId,  // For subquery
      params.promptVersionId,  // For prompt_version_id column
      params.labelUsed ?? null,
      JSON.stringify(params.input),
      params.output !== undefined ? JSON.stringify(params.output) : null,
      params.latencyMs ?? null,
      params.tokensIn ?? null,
      params.tokensOut ?? null,
      params.costUsd ?? null,
      params.status ?? 'ok',
      params.errorText ?? null,
      params.metadata ? JSON.stringify(params.metadata) : null
    );

    return id;
  }

  /**
   * Gets a run by ID.
   *
   * @param runId - The run ID
   * @returns The run record or null if not found
   */
  getRun(runId: string): {
    id: string;
    kind: string;
    promptVersionId: string;
    labelUsed: string | null;
    input: unknown;
    output: unknown;
    startedAt: string;
    finishedAt: string | null;
    latencyMs: number | null;
    tokensIn: number | null;
    tokensOut: number | null;
    costUsd: number | null;
    status: 'ok' | 'error';
    errorText: string | null;
    metadata: Record<string, unknown> | null;
  } | null {
    const row = this.db.prepare(`
      SELECT id, kind, prompt_version_id, label_used, input_json, output_json,
             started_at, finished_at, latency_ms, tokens_in, tokens_out,
             cost_usd, status, error_text, metadata_json
      FROM runs WHERE id = ?
    `).get(runId) as any;

    if (!row) return null;

    return {
      id: row.id,
      kind: row.kind,
      promptVersionId: row.prompt_version_id,
      labelUsed: row.label_used,
      input: JSON.parse(row.input_json),
      output: row.output_json ? JSON.parse(row.output_json) : null,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      latencyMs: row.latency_ms,
      tokensIn: row.tokens_in,
      tokensOut: row.tokens_out,
      costUsd: row.cost_usd,
      status: row.status,
      errorText: row.error_text,
      metadata: row.metadata_json ? JSON.parse(row.metadata_json) : null,
    };
  }

  /**
   * Lists all prompts.
   *
   * @returns Array of prompt summaries
   */
  listPrompts(): Array<{
    name: string;
    type: 'text' | 'chat';
    description: string | null;
    createdAt: string;
    updatedAt: string;
  }> {
    const rows = this.db.prepare(`
      SELECT name, type, description, created_at, updated_at
      FROM prompts ORDER BY name
    `).all() as any[];

    return rows.map(row => ({
      name: row.name,
      type: row.type,
      description: row.description,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  /**
   * Closes the database connection.
   * Call this when done using the manager.
   */
  close(): void {
    this.db.close();
  }
}
