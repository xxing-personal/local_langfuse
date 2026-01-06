/**
 * Create Dataset from Runs
 *
 * Demonstrates converting imported runs into an eval dataset.
 * This allows you to:
 * - Build golden datasets from production runs
 * - Create regression test sets from successful runs
 * - Prepare evaluation data from real-world usage
 *
 * The transformation:
 *   run.input    → dataset.input
 *   run.output   → dataset.expected
 *   run metadata → dataset.metadata (source_run_id, source_timestamp)
 */

import Database from 'better-sqlite3';
import { existsSync } from 'fs';
import { RunQueries, DatasetQueries } from '@local-promptops/core';

const DB_PATH = '.promptops/prompts.db';
const PROMPT_NAME = process.argv[2] ?? 'greeting';
const DATASET_NAME = process.argv[3] ?? `${PROMPT_NAME}-from-runs`;
const LIMIT = parseInt(process.argv[4] ?? '10', 10);

async function main() {
  console.log(`\n📊 Create Dataset from Runs\n`);
  console.log('='.repeat(50));

  // Check database exists
  if (!existsSync(DB_PATH)) {
    console.error(`❌ Database not found: ${DB_PATH}`);
    console.error('   Run "npm run setup" first to initialize the database.');
    process.exit(1);
  }

  console.log(`\n🔗 Connecting to: ${DB_PATH}`);
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  try {
    const runQueries = new RunQueries(db);
    const datasetQueries = new DatasetQueries(db);

    // Get recent runs for the specified prompt
    console.log(`\n🔍 Finding runs for prompt: ${PROMPT_NAME} (limit: ${LIMIT})`);
    const runs = runQueries.listRuns({
      promptName: PROMPT_NAME,
      limit: LIMIT,
    });

    if (runs.length === 0) {
      console.log(`\n⚠️ No runs found for prompt "${PROMPT_NAME}".`);
      console.log('   Run some demos first:');
      console.log('     npm run demo');
      console.log('     npm run import-runs');
      process.exit(0);
    }

    console.log(`   Found ${runs.length} runs`);

    // Filter to successful runs with output
    const successfulRuns = runs.filter(
      (r) => r.status === 'ok' && r.outputJson
    );
    console.log(`   Successful with output: ${successfulRuns.length}`);

    if (successfulRuns.length === 0) {
      console.log(`\n⚠️ No successful runs with output found.`);
      process.exit(0);
    }

    // Convert to dataset rows
    console.log(`\n🔄 Converting runs to dataset rows...`);
    const runIds = successfulRuns.map((r) => r.id);
    const datasetRows = runQueries.runsToDatasetRows(runIds);

    console.log(`   Converted ${datasetRows.length} rows`);

    // Show sample row
    console.log('\n📝 Sample dataset row:');
    const sample = datasetRows[0];
    console.log(JSON.stringify(sample, null, 2));

    // Check if dataset already exists
    const existing = datasetQueries.getByName(DATASET_NAME);
    if (existing) {
      console.log(`\n⚠️ Dataset "${DATASET_NAME}" already exists.`);
      console.log('   Delete it first or use a different name.');
      console.log(`   Usage: npm run runs-to-dataset <prompt> <dataset-name> <limit>`);
      process.exit(1);
    }

    // Create JSONL content
    const jsonlContent = datasetRows.map((row) => JSON.stringify(row)).join('\n');

    // Create the dataset
    console.log(`\n💾 Creating dataset: ${DATASET_NAME}`);
    const datasetId = datasetQueries.create({
      name: DATASET_NAME,
      storageKind: 'blob',
      blob: Buffer.from(jsonlContent, 'utf8'),
    });

    console.log(`   Dataset ID: ${datasetId}`);
    console.log(`   Rows: ${datasetRows.length}`);

    console.log('\n' + '='.repeat(50));
    console.log('✅ Dataset created successfully!');
    console.log('\nDataset structure (JSONL):');
    console.log('  { "input": {...}, "expected": "...", "metadata": {...} }');
    console.log('\nUse this dataset for:');
    console.log('  - Regression testing against golden outputs');
    console.log('  - Evaluating new prompt versions');
    console.log('  - Building benchmark datasets');
    console.log('\nView in VS Code Extension or run:');
    console.log(`  promptops dataset export ${DATASET_NAME}`);
  } finally {
    db.close();
  }
}

main().catch(console.error);
