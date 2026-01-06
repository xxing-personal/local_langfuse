import { existsSync, readFileSync } from 'fs';
import Database from 'better-sqlite3';
import chalk from 'chalk';
import {
  RunQueries,
  parseRunsJsonl,
  summarizeParsedRecords,
  type ParsedRunRecord,
} from '@local-promptops/core';
import type { RunsPreviewOptions, RunsImportOptions } from '../types.js';
import { resolveDbPath } from './init.js';

/**
 * Parse a selection string like "1,3,5-10" into a Set of line numbers.
 */
function parseSelection(selection: string): Set<number> {
  const result = new Set<number>();
  const parts = selection.split(',');

  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.includes('-')) {
      const [start, end] = trimmed.split('-').map(Number);
      for (let i = start; i <= end; i++) {
        result.add(i);
      }
    } else {
      result.add(Number(trimmed));
    }
  }

  return result;
}

/**
 * Format a timestamp for display.
 */
function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface RunsPreviewResult {
  filePath: string;
  summary: {
    total: number;
    valid: number;
    parseErrors: number;
    ready: number;
    warnings: number;
  };
  records: ParsedRunRecord[];
}

/**
 * Preview runs in a JSONL file.
 */
export function runsPreviewCommand(
  filePath: string,
  options: RunsPreviewOptions
): RunsPreviewResult {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(
      `Database not found at ${dbPath}. Run 'promptops init' first.`
    );
  }

  if (!existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  const content = readFileSync(filePath, 'utf8');
  const parsed = parseRunsJsonl(content);

  // Open DB and resolve prompts
  const db = new Database(dbPath, { readonly: true });
  db.pragma('foreign_keys = ON');

  try {
    const queries = new RunQueries(db);
    queries.resolveRunRecords(parsed);

    const summary = summarizeParsedRecords(parsed);

    return {
      filePath,
      summary,
      records: parsed,
    };
  } finally {
    db.close();
  }
}

/**
 * Print preview results to console.
 */
export function printPreviewResults(
  result: RunsPreviewResult,
  format: 'table' | 'json' = 'table'
): void {
  if (format === 'json') {
    console.log(
      JSON.stringify(
        { summary: result.summary, records: result.records },
        null,
        2
      )
    );
    return;
  }

  // Table output
  console.log(
    `\nFound ${chalk.bold(result.summary.total)} runs in ${chalk.cyan(result.filePath)}:\n`
  );

  // Header
  console.log(
    chalk.gray(
      '  # │ ID       │ Prompt       │ Status │ Time             │ Latency │ Notes'
    )
  );
  console.log(
    chalk.gray(
      '────┼──────────┼──────────────┼────────┼──────────────────┼─────────┼────────────'
    )
  );

  for (const r of result.records) {
    const lineNum = String(r.lineNumber).padStart(3);

    if (r.parseError) {
      console.log(
        `${lineNum} │ ${chalk.red('ERROR')}    │ ${chalk.gray('-'.padEnd(12))} │ ${chalk.gray('-'.padEnd(6))} │ ${chalk.gray('-'.padEnd(16))} │ ${chalk.gray('-'.padEnd(7))} │ ${chalk.red(r.parseError.substring(0, 30))}`
      );
      continue;
    }

    const rec = r.record!;
    const res = r.resolution;

    const id = (rec.id ?? 'auto').substring(0, 8).padEnd(8);
    const prompt = rec.prompt.name.substring(0, 12).padEnd(12);
    const status = (rec.status ?? 'ok').padEnd(6);
    const time = formatTime(rec.started_at).padEnd(16);
    const latency = rec.latency_ms ? `${rec.latency_ms}ms`.padEnd(7) : '-'.padEnd(7);

    let note = '';
    let noteColor = chalk.green;

    if (res?.status === 'ready') {
      note = `✓ v${res.versionInt}`;
      noteColor = chalk.green;
    } else if (res?.status === 'warning') {
      note = `⚠ ${res.warning?.substring(0, 20)}`;
      noteColor = chalk.yellow;
    }

    console.log(
      `${lineNum} │ ${id} │ ${prompt} │ ${status} │ ${time} │ ${latency} │ ${noteColor(note)}`
    );
  }

  // Summary
  console.log();
  console.log(
    `${chalk.green(`Ready: ${result.summary.ready}`)} │ ` +
      `${chalk.yellow(`Warnings: ${result.summary.warnings}`)} │ ` +
      `${chalk.red(`Parse errors: ${result.summary.parseErrors}`)}`
  );
}

export interface ImportResult {
  total: number;
  created: number;
  skipped: number;
  errors: number;
  createdIds: string[];
  errorDetails: Array<{ lineNumber: number; error: string }>;
}

/**
 * Import runs from a JSONL file with selection options.
 */
export async function runsImportCommand(
  filePath: string,
  options: RunsImportOptions
): Promise<ImportResult> {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(
      `Database not found at ${dbPath}. Run 'promptops init' first.`
    );
  }

  if (!existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  const content = readFileSync(filePath, 'utf8');
  const parsed = parseRunsJsonl(content);

  // Open DB
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  try {
    const queries = new RunQueries(db);
    queries.resolveRunRecords(parsed);

    // Filter by prompt if specified
    let candidates = parsed.filter((r) => r.record && r.resolution);
    if (options.prompt) {
      candidates = candidates.filter(
        (r) => r.record!.prompt.name === options.prompt
      );
    }

    // Determine selection
    let selectedLines: Set<number>;

    if (options.select) {
      // Manual selection via --select
      selectedLines = parseSelection(options.select);
    } else if (options.interactive) {
      // Interactive mode - show list and prompt for selection
      console.log('\nAvailable runs for import:\n');

      const readyRuns = candidates.filter(
        (r) => r.resolution?.status === 'ready'
      );

      if (readyRuns.length === 0) {
        console.log(chalk.yellow('No runs ready to import.'));
        return {
          total: 0,
          created: 0,
          skipped: 0,
          errors: 0,
          createdIds: [],
          errorDetails: [],
        };
      }

      for (const r of readyRuns) {
        const rec = r.record!;
        console.log(
          `  ${r.lineNumber}. ${rec.prompt.name} - ${formatTime(rec.started_at)} - ${rec.latency_ms ?? '-'}ms`
        );
      }

      console.log(
        chalk.cyan(
          `\nTo import specific runs, use: --select "1,3,5-10"`
        )
      );
      console.log(chalk.cyan('To import all ready runs, omit --interactive\n'));

      // Select all ready by default in interactive preview
      selectedLines = new Set(readyRuns.map((r) => r.lineNumber));
    } else {
      // Default: select all ready
      selectedLines = new Set(
        candidates
          .filter((r) => r.resolution?.status === 'ready')
          .map((r) => r.lineNumber)
      );
    }

    if (selectedLines.size === 0) {
      return {
        total: 0,
        created: 0,
        skipped: 0,
        errors: 0,
        createdIds: [],
        errorDetails: [],
      };
    }

    // Dry run
    if (options.dryRun) {
      return {
        total: selectedLines.size,
        created: 0,
        skipped: 0,
        errors: 0,
        createdIds: [],
        errorDetails: [],
      };
    }

    // Perform import
    const result = queries.importRuns(parsed, selectedLines, {
      skipDuplicates: options.skipDuplicates ?? true,
    });

    return {
      total: result.total,
      created: result.created,
      skipped: result.skipped,
      errors: result.errors,
      createdIds: result.results
        .filter((r) => r.status === 'created')
        .map((r) => r.id),
      errorDetails: result.results
        .filter((r) => r.status === 'error')
        .map((r) => ({ lineNumber: r.lineNumber, error: r.error! })),
    };
  } finally {
    db.close();
  }
}

/**
 * Print import results to console.
 */
export function printImportResults(
  result: ImportResult,
  format: 'text' | 'json' = 'text',
  isDryRun = false
): void {
  if (format === 'json') {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (isDryRun) {
    console.log(chalk.cyan(`Dry run: would import ${result.total} runs`));
    return;
  }

  console.log();
  console.log(chalk.bold('Import complete:'));
  console.log(`  Total selected: ${result.total}`);
  console.log(`  ${chalk.green(`Created: ${result.created}`)}`);
  console.log(`  ${chalk.yellow(`Skipped: ${result.skipped}`)}`);
  console.log(`  ${chalk.red(`Errors: ${result.errors}`)}`);

  if (result.errorDetails.length > 0) {
    console.log();
    console.log(chalk.red('Errors:'));
    for (const err of result.errorDetails) {
      console.log(`  Line ${err.lineNumber}: ${err.error}`);
    }
  }

  // Output created IDs for piping
  if (result.createdIds.length > 0) {
    console.log();
    console.log(chalk.gray('Created run IDs:'));
    console.log(result.createdIds.join('\n'));
  }
}
