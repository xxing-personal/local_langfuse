/**
 * RunQueries - Database queries for run management.
 * Previously imported from @local-promptops/core.
 */

import type Database from 'better-sqlite3';
import type { ParsedRunRecord } from './jsonl';
import { createHash, randomBytes } from 'crypto';

function generateId(): string {
  return randomBytes(8).toString('hex');
}

export class RunQueries {
  constructor(private readonly db: Database.Database) {}

  /**
   * Resolve prompt references for parsed run records.
   * Updates each record's resolution status.
   */
  resolveRunRecords(records: ParsedRunRecord[]): void {
    for (const record of records) {
      if (record.parseError) {
        record.resolution = {
          status: 'error',
          message: `Parse error: ${record.parseError}`,
        };
        continue;
      }

      if (!record.data) {
        record.resolution = {
          status: 'error',
          message: 'No data parsed',
        };
        continue;
      }

      const { promptName, promptVersionId, labelUsed } = record.data;

      // Try to resolve by version ID first
      if (promptVersionId) {
        const version = this.db
          .prepare('SELECT id, prompt_id FROM prompt_versions WHERE id = ?')
          .get(promptVersionId) as { id: string; prompt_id: string } | undefined;

        if (version) {
          record.resolution = {
            promptId: version.prompt_id,
            versionId: version.id,
            status: 'ready',
          };
          continue;
        }
      }

      // Try to resolve by prompt name + label
      if (promptName) {
        const prompt = this.db
          .prepare('SELECT id FROM prompts WHERE name = ?')
          .get(promptName) as { id: string } | undefined;

        if (!prompt) {
          record.resolution = {
            status: 'error',
            message: `Prompt "${promptName}" not found`,
          };
          continue;
        }

        // If label specified, try to resolve
        if (labelUsed) {
          const label = this.db
            .prepare(
              'SELECT prompt_version_id FROM prompt_labels WHERE prompt_id = ? AND label = ?'
            )
            .get(prompt.id, labelUsed) as { prompt_version_id: string } | undefined;

          if (label) {
            record.resolution = {
              promptId: prompt.id,
              versionId: label.prompt_version_id,
              status: 'ready',
            };
            continue;
          }

          // Label not found, warn but use latest
          const latest = this.db
            .prepare(
              'SELECT id FROM prompt_versions WHERE prompt_id = ? ORDER BY version_int DESC LIMIT 1'
            )
            .get(prompt.id) as { id: string } | undefined;

          if (latest) {
            record.resolution = {
              promptId: prompt.id,
              versionId: latest.id,
              status: 'warning',
              message: `Label "${labelUsed}" not found, using latest version`,
            };
            continue;
          }
        }

        // No label, use latest version
        const latest = this.db
          .prepare(
            'SELECT id FROM prompt_versions WHERE prompt_id = ? ORDER BY version_int DESC LIMIT 1'
          )
          .get(prompt.id) as { id: string } | undefined;

        if (latest) {
          record.resolution = {
            promptId: prompt.id,
            versionId: latest.id,
            status: 'ready',
          };
          continue;
        }

        record.resolution = {
          status: 'error',
          message: `No versions found for prompt "${promptName}"`,
        };
      } else {
        record.resolution = {
          status: 'error',
          message: 'No prompt name or version ID specified',
        };
      }
    }
  }

  /**
   * Import runs from parsed records.
   */
  importRuns(
    records: ParsedRunRecord[],
    selectedLineNumbers: Set<number>,
    options: { skipDuplicates?: boolean } = {}
  ): {
    created: number;
    skipped: number;
    errors: number;
    results: Array<{ lineNumber: number; status: 'created' | 'skipped' | 'error'; id?: string; error?: string }>;
  } {
    const results: Array<{
      lineNumber: number;
      status: 'created' | 'skipped' | 'error';
      id?: string;
      error?: string;
    }> = [];
    let created = 0;
    let skipped = 0;
    let errors = 0;

    const insertStmt = this.db.prepare(`
      INSERT INTO runs (
        id, kind, prompt_name, prompt_version_id, label_used,
        input_json, output_json, latency_ms, tokens_in, tokens_out,
        cost_usd, status, error_text, metadata_json
      ) VALUES (?, 'app', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const record of records) {
      if (!selectedLineNumbers.has(record.lineNumber)) continue;

      if (!record.data || !record.resolution || record.resolution.status === 'error') {
        results.push({
          lineNumber: record.lineNumber,
          status: 'error',
          error: record.resolution?.message || record.parseError || 'Unknown error',
        });
        errors++;
        continue;
      }

      try {
        const id = generateId();
        const promptName =
          record.data.promptName ||
          (this.db
            .prepare(
              'SELECT p.name FROM prompts p JOIN prompt_versions pv ON p.id = pv.prompt_id WHERE pv.id = ?'
            )
            .get(record.resolution.versionId) as { name: string } | undefined)?.name ||
          'unknown';

        insertStmt.run(
          id,
          promptName,
          record.resolution.versionId,
          record.data.labelUsed || null,
          JSON.stringify(record.data.input),
          record.data.output ? JSON.stringify(record.data.output) : null,
          record.data.latencyMs || null,
          record.data.tokensIn || null,
          record.data.tokensOut || null,
          record.data.costUsd || null,
          record.data.status || 'ok',
          record.data.errorText || null,
          record.data.metadata ? JSON.stringify(record.data.metadata) : null
        );

        results.push({ lineNumber: record.lineNumber, status: 'created', id });
        created++;
      } catch (e) {
        if (options.skipDuplicates && (e as Error).message.includes('UNIQUE constraint')) {
          results.push({ lineNumber: record.lineNumber, status: 'skipped' });
          skipped++;
        } else {
          results.push({
            lineNumber: record.lineNumber,
            status: 'error',
            error: (e as Error).message,
          });
          errors++;
        }
      }
    }

    return { created, skipped, errors, results };
  }

  /**
   * Convert runs to dataset rows.
   */
  runsToDatasetRows(runIds: string[]): Array<{ input: Record<string, unknown>; expected?: Record<string, unknown> }> {
    const rows: Array<{ input: Record<string, unknown>; expected?: Record<string, unknown> }> = [];

    const stmt = this.db.prepare('SELECT input_json, output_json FROM runs WHERE id = ?');

    for (const id of runIds) {
      const run = stmt.get(id) as { input_json: string; output_json: string | null } | undefined;
      if (!run) continue;

      const input = JSON.parse(run.input_json);
      const expected = run.output_json ? { output: JSON.parse(run.output_json) } : undefined;

      rows.push({ input, expected });
    }

    return rows;
  }
}

