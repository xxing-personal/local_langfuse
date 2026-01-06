/**
 * Import Runs from JSONL
 *
 * Demonstrates programmatic import of runs using the core library.
 * This is useful for:
 * - Automated import pipelines
 * - CI/CD integration
 * - Custom import logic
 *
 * For simple imports, use the CLI instead:
 *   promptops runs preview <file>
 *   promptops runs import <file>
 */

import Database from 'better-sqlite3';
import { readFileSync, existsSync } from 'fs';
import {
  parseRunsJsonl,
  RunQueries,
  summarizeParsedRecords,
} from '@local-promptops/core';

const DB_PATH = '.promptops/prompts.db';
const RUNS_FILE = process.argv[2] ?? '../runs/sample-runs.jsonl';

async function main() {
  console.log(`\n📥 Import Runs Demo\n`);
  console.log('='.repeat(50));

  // Check files exist
  if (!existsSync(DB_PATH)) {
    console.error(`❌ Database not found: ${DB_PATH}`);
    console.error('   Run "npm run setup" first to initialize the database.');
    process.exit(1);
  }

  if (!existsSync(RUNS_FILE)) {
    console.error(`❌ JSONL file not found: ${RUNS_FILE}`);
    console.error('   Run "npm run export-runs" first to generate sample runs.');
    process.exit(1);
  }

  // Parse JSONL file
  console.log(`\n📄 Parsing: ${RUNS_FILE}`);
  const content = readFileSync(RUNS_FILE, 'utf8');
  const parsed = parseRunsJsonl(content);
  console.log(`   Found ${parsed.length} records`);

  // Open database and resolve prompts
  console.log(`\n🔗 Connecting to: ${DB_PATH}`);
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  try {
    const queries = new RunQueries(db);

    // Resolve prompt references
    console.log('\n🔍 Resolving prompt references...');
    queries.resolveRunRecords(parsed);

    // Show resolution summary
    const summary = summarizeParsedRecords(parsed);
    console.log(`\n📊 Resolution Summary:`);
    console.log(`   Total records: ${summary.total}`);
    console.log(`   Valid JSON: ${summary.valid}`);
    console.log(`   Ready to import: ${summary.ready}`);
    console.log(`   Warnings: ${summary.warnings}`);
    console.log(`   Parse errors: ${summary.parseErrors}`);

    // Show details for each record
    console.log('\n📋 Record Details:');
    for (const r of parsed) {
      const lineNum = String(r.lineNumber).padStart(2);

      if (r.parseError) {
        console.log(`   ${lineNum}. ❌ Parse error: ${r.parseError}`);
        continue;
      }

      const rec = r.record!;
      const res = r.resolution!;
      const status = res.status === 'ready' ? '✅' : '⚠️';
      const note = res.status === 'ready'
        ? `→ v${res.versionInt}`
        : res.warning;

      console.log(
        `   ${lineNum}. ${status} ${rec.prompt.name} (${rec.input.name}) ${note}`
      );
    }

    // Import ready records
    if (summary.ready > 0) {
      console.log(`\n⬇️ Importing ${summary.ready} runs...`);

      const result = queries.importRuns(parsed, undefined, {
        skipDuplicates: true,
      });

      console.log(`\n✅ Import Results:`);
      console.log(`   Created: ${result.created}`);
      console.log(`   Skipped (duplicates): ${result.skipped}`);
      console.log(`   Errors: ${result.errors}`);

      if (result.created > 0) {
        console.log(`\n   Created run IDs:`);
        for (const r of result.results.filter((r) => r.status === 'created')) {
          console.log(`     - ${r.id}`);
        }
      }

      if (result.errors > 0) {
        console.log(`\n   Errors:`);
        for (const r of result.results.filter((r) => r.status === 'error')) {
          console.log(`     - Line ${r.lineNumber}: ${r.error}`);
        }
      }
    } else {
      console.log('\n⚠️ No runs ready to import.');
    }

    console.log('\n' + '='.repeat(50));
    console.log('✅ Import demo complete!');
    console.log('\nView runs with:');
    console.log('  npm run stats');
    console.log('  promptops runs list  (if CLI is installed)');
  } finally {
    db.close();
  }
}

main().catch(console.error);
