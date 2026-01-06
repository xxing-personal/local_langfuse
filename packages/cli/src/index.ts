#!/usr/bin/env node

import { Command } from 'commander';
import {
  initCommand,
  dbDoctorCommand,
  dbStatsCommand,
  promptListCommand,
  promptImportCommand,
  promptExportCommand,
  labelListCommand,
  labelSetCommand,
  labelRemoveCommand,
  evalRunCommand,
  evalRunCommandAsync,
  evalImportCommand,
  evalListCommand,
  evalResultsCommand,
  runsPreviewCommand,
  runsImportCommand,
  printPreviewResults,
  printImportResults,
  datasetImportCommand,
  datasetListCommand,
  artifactPruneCommand,
  artifactListCommand,
  formatBytes as formatBytesUtil,
} from './commands/index.js';
import { createProvider, inferProviderFromModel } from '@local-promptops/core';

const program = new Command();

program
  .name('promptops')
  .description('Local-first prompt management, evaluation, and observability')
  .version('0.1.0')
  .option('-d, --db <path>', 'Path to database file', '.promptops/prompts.db')
  .option('-v, --verbose', 'Verbose output');

// Init command
program
  .command('init')
  .description('Initialize a new promptops database')
  .option('-f, --force', 'Force overwrite existing database')
  .action((options) => {
    const globalOpts = program.opts();
    try {
      const dbPath = initCommand({
        db: globalOpts.db,
        verbose: globalOpts.verbose,
        force: options.force,
      });
      console.log(`Database initialized: ${dbPath}`);
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

// Database commands
const dbCmd = program
  .command('db')
  .description('Database management commands');

dbCmd
  .command('doctor')
  .description('Run database health checks')
  .option('--vacuum', 'Compact the database')
  .option('--no-check-foreign-keys', 'Skip foreign key checks')
  .option('--no-check-orphans', 'Skip orphan record checks')
  .action((options) => {
    const globalOpts = program.opts();
    try {
      const result = dbDoctorCommand({
        db: globalOpts.db,
        verbose: globalOpts.verbose,
        vacuum: options.vacuum,
        checkForeignKeys: options.checkForeignKeys,
        checkOrphans: options.checkOrphans,
      });

      console.log('Database health check:');
      console.log(`  Integrity: ${result.integrityOk ? 'OK' : 'FAILED'}`);
      console.log(`  Foreign keys: ${result.foreignKeysOk ? 'OK' : 'FAILED'}`);

      if (result.orphanedVersions > 0 || result.orphanedLabels > 0 || result.orphanedRuns > 0) {
        console.log('\nOrphaned records:');
        if (result.orphanedVersions > 0) console.log(`  Versions: ${result.orphanedVersions}`);
        if (result.orphanedLabels > 0) console.log(`  Labels: ${result.orphanedLabels}`);
        if (result.orphanedRuns > 0) console.log(`  Runs: ${result.orphanedRuns}`);
      }

      if (result.vacuumed) {
        console.log('\nDatabase vacuumed.');
      }

      if (result.errors.length > 0) {
        console.log('\nErrors:');
        result.errors.forEach(e => console.log(`  - ${e}`));
        process.exit(1);
      }

      if (result.warnings.length > 0) {
        console.log('\nWarnings:');
        result.warnings.forEach(w => console.log(`  - ${w}`));
      }
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

dbCmd
  .command('stats')
  .description('Show database statistics')
  .action(() => {
    const globalOpts = program.opts();
    try {
      const stats = dbStatsCommand({ db: globalOpts.db });

      console.log('Database statistics:');
      console.log(`  Prompts: ${stats.prompts}`);
      console.log(`  Versions: ${stats.versions}`);
      console.log(`  Labels: ${stats.labels}`);
      console.log(`  Datasets: ${stats.datasets}`);
      console.log(`  Eval specs: ${stats.evalSpecs}`);
      console.log(`  Eval runs: ${stats.evalRuns}`);
      console.log(`  Runs: ${stats.runs}`);
      console.log(`  Database size: ${formatBytes(stats.dbSizeBytes)}`);
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

// Prompt commands
const promptCmd = program
  .command('prompt')
  .description('Prompt management commands');

promptCmd
  .command('list')
  .description('List all prompts')
  .option('-f, --format <format>', 'Output format: table, json, names', 'table')
  .action((options) => {
    const globalOpts = program.opts();
    try {
      const prompts = promptListCommand({
        db: globalOpts.db,
        verbose: globalOpts.verbose,
        format: options.format,
      });

      if (options.format === 'json') {
        console.log(JSON.stringify(prompts, null, 2));
      } else if (options.format === 'names') {
        prompts.forEach(p => console.log(p.name));
      } else {
        if (prompts.length === 0) {
          console.log('No prompts found.');
          return;
        }

        console.log('Prompts:');
        prompts.forEach(p => {
          const labels = p.labels.length > 0 ? ` [${p.labels.join(', ')}]` : '';
          console.log(`  ${p.name} (${p.type}) v${p.latestVersion}${labels}`);
          if (p.description) {
            console.log(`    ${p.description}`);
          }
        });
      }
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

promptCmd
  .command('import <file>')
  .description('Import a prompt from a file')
  .option('-l, --label <label>', 'Label to assign to the imported version')
  .action((file, options) => {
    const globalOpts = program.opts();
    try {
      const result = promptImportCommand(file, {
        db: globalOpts.db,
        verbose: globalOpts.verbose,
        label: options.label,
      });

      if (result.isNew) {
        console.log(`Created new prompt with version ${result.versionInt}`);
      } else {
        console.log(`Added version ${result.versionInt} to existing prompt`);
      }

      if (options.label) {
        console.log(`Label "${options.label}" set to version ${result.versionInt}`);
      }
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

promptCmd
  .command('export <name>')
  .description('Export a prompt to a file or stdout')
  .option('-o, --output <file>', 'Output file path (defaults to stdout)')
  .option('--version <number>', 'Specific version to export', parseInt)
  .option('-l, --label <label>', 'Label to export')
  .action((name, options) => {
    const globalOpts = program.opts();
    try {
      const content = promptExportCommand(name, {
        db: globalOpts.db,
        verbose: globalOpts.verbose,
        output: options.output,
        version: options.version,
        label: options.label,
      });

      if (!options.output) {
        console.log(content);
      } else {
        console.log(`Exported to ${options.output}`);
      }
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

// Label commands
const labelCmd = program
  .command('label')
  .description('Label management commands');

labelCmd
  .command('list [prompt]')
  .description('List labels (optionally for a specific prompt)')
  .action((promptName) => {
    const globalOpts = program.opts();
    try {
      const labels = labelListCommand(promptName, { db: globalOpts.db });

      if (labels.length === 0) {
        console.log('No labels found.');
        return;
      }

      console.log('Labels:');
      labels.forEach(l => {
        console.log(`  ${l.promptName}:${l.label} -> v${l.versionInt}`);
      });
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

labelCmd
  .command('set <prompt> <label> <version>')
  .description('Set a label to point to a specific version')
  .option('-f, --force', 'Force update even if label is protected')
  .action((prompt, label, version, options) => {
    const globalOpts = program.opts();
    try {
      const result = labelSetCommand(prompt, label, parseInt(version, 10), {
        db: globalOpts.db,
        verbose: globalOpts.verbose,
        force: options.force,
      });

      console.log(`Label "${result.label}" set to version ${result.versionInt}`);
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

labelCmd
  .command('remove <prompt> <label>')
  .description('Remove a label from a prompt')
  .option('-f, --force', 'Force remove even if label is protected')
  .action((prompt, label, options) => {
    const globalOpts = program.opts();
    try {
      labelRemoveCommand(prompt, label, {
        db: globalOpts.db,
        verbose: globalOpts.verbose,
        force: options.force,
      });

      console.log(`Label "${label}" removed from prompt "${prompt}"`);
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

// Eval commands
const evalCmd = program
  .command('eval')
  .description('Evaluation commands');

evalCmd
  .command('run <spec>')
  .description('Run an evaluation spec')
  .option('-c, --concurrency <number>', 'Concurrent evaluation threads', parseInt)
  .option('-m, --model <model>', 'Model to use (e.g., gpt-4, gpt-4o-realtime-preview-2024-12-17)')
  .option('--dry-run', 'Parse and validate without executing')
  .option('--sync', 'Use synchronous mode (no LLM calls, scores compiled prompts)')
  .option('--api-key <key>', 'OpenAI API key for realtime/image runners')
  .option('--artifact-dir <dir>', 'Base directory for artifacts')
  .option('--project-root <dir>', 'Project root for resolving relative paths')
  .action(async (spec, options) => {
    const globalOpts = program.opts();
    try {
      // Import necessary modules for spec parsing
      const { parseEvalSpec } = await import('@local-promptops/core');
      const { readFileSync, existsSync } = await import('fs');
      const Database = (await import('better-sqlite3')).default;

      // Load and parse the spec to check runner type
      let specYaml: string;
      if (spec.endsWith('.yml') || spec.endsWith('.yaml')) {
        if (!existsSync(spec)) {
          throw new Error(`Eval spec file not found: ${spec}`);
        }
        specYaml = readFileSync(spec, 'utf8');
      } else {
        // Look up spec by name from database
        const dbPath = globalOpts.db || '.promptops/prompts.db';
        if (!existsSync(dbPath)) {
          throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
        }
        const db = new Database(dbPath, { readonly: true });
        try {
          const row = db.prepare('SELECT spec_yaml FROM eval_specs WHERE name = ?').get(spec) as { spec_yaml: string } | undefined;
          if (!row) {
            throw new Error(`Eval spec "${spec}" not found`);
          }
          specYaml = row.spec_yaml;
        } finally {
          db.close();
        }
      }

      const parsed = parseEvalSpec(specYaml);
      const runnerType = parsed.runner?.type ?? 'sync';

      // Determine if async runner is required based on runner type
      const requiresAsync = runnerType === 'realtime' || runnerType === 'image';
      const shouldAsync = requiresAsync || (!options.sync && options.model);

      if (!shouldAsync) {
        // Sync runner (no LLM calls)
        const result = evalRunCommand(spec, {
          db: globalOpts.db,
          verbose: globalOpts.verbose,
          concurrency: options.concurrency,
          dryRun: options.dryRun,
        });

        printEvalResult(result);
        if (result.status === 'failed') process.exit(1);
        return;
      }

      // Async runner required - validate model is provided for realtime/image
      if (requiresAsync && !options.model) {
        throw new Error(
          `Eval spec "${parsed.name}" has runner.type: ${runnerType} which requires --model. ` +
          `Example: --model gpt-4o-realtime-preview-2024-12-17 (for realtime) or --model dall-e-3 (for image)`
        );
      }

      // For non-multimedia async, model is required
      if (!options.model) {
        throw new Error('--model is required for async execution. Use --sync for synchronous mode.');
      }

      // Determine provider from model
      const providerName = inferProviderFromModel(options.model);
      if (!providerName) {
        throw new Error(`Could not infer provider for model: ${options.model}. Use gpt-* for OpenAI or claude-* for Anthropic.`);
      }

      // Create provider (API keys read from environment)
      const provider = createProvider({ provider: providerName });

      const result = await evalRunCommandAsync(spec, {
        db: globalOpts.db,
        verbose: globalOpts.verbose,
        concurrency: options.concurrency,
        dryRun: options.dryRun,
        provider,
        model: options.model,
        apiKey: options.apiKey,
        artifactDir: options.artifactDir,
        projectRoot: options.projectRoot,
      });

      printEvalResult(result);
      if (result.status === 'failed') process.exit(1);
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

function printEvalResult(result: { status: string; runId: string; totalRows: number; successRows: number; errorRows: number; durationMs: number; scores: Record<string, { mean: number; passRate: number }> }) {
  console.log(`Evaluation ${result.status === 'done' ? 'completed' : 'failed'}:`);
  console.log(`  Run ID: ${result.runId}`);
  console.log(`  Total rows: ${result.totalRows}`);
  console.log(`  Success: ${result.successRows}`);
  console.log(`  Errors: ${result.errorRows}`);
  console.log(`  Duration: ${result.durationMs}ms`);

  if (Object.keys(result.scores).length > 0) {
    console.log('\nScores:');
    for (const [name, stats] of Object.entries(result.scores)) {
      console.log(`  ${name}: mean=${stats.mean.toFixed(2)}, pass=${(stats.passRate * 100).toFixed(1)}%`);
    }
  }
}

evalCmd
  .command('import <file>')
  .description('Import an evaluation spec from a YAML file')
  .option('-f, --force', 'Overwrite existing spec with same name')
  .action((file, options) => {
    const globalOpts = program.opts();
    try {
      const result = evalImportCommand(file, {
        db: globalOpts.db,
        force: options.force,
      });

      switch (result.action) {
        case 'created':
          console.log(`Imported eval spec "${result.name}" (id: ${result.id})`);
          break;
        case 'updated':
          console.log(`Updated eval spec "${result.name}" (id: ${result.id})`);
          break;
        case 'skipped':
          console.log(`Eval spec "${result.name}" already exists. Use --force to overwrite.`);
          break;
      }
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

evalCmd
  .command('list')
  .description('List all evaluation specs')
  .action(() => {
    const globalOpts = program.opts();
    try {
      const specs = evalListCommand({ db: globalOpts.db });

      if (specs.length === 0) {
        console.log('No evaluation specs found.');
        return;
      }

      console.log('Evaluation specs:');
      specs.forEach(spec => {
        const status = spec.lastRunStatus ? ` (last: ${spec.lastRunStatus})` : '';
        console.log(`  ${spec.name} - ${spec.runsCount} runs${status}`);
      });
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

evalCmd
  .command('results <run-id>')
  .description('Show results for an evaluation run')
  .action((runId) => {
    const globalOpts = program.opts();
    try {
      const data = evalResultsCommand(runId, { db: globalOpts.db });

      console.log(`Eval run: ${data.run.id}`);
      console.log(`Status: ${data.run.status}`);
      console.log(`Started: ${data.run.startedAt}`);
      console.log(`Finished: ${data.run.finishedAt}`);

      if (data.run.summary) {
        console.log('\nSummary:');
        console.log(JSON.stringify(data.run.summary, null, 2));
      }

      console.log(`\nResults (${data.results.length} rows):`);
      data.results.forEach((r) => {
        const scores = r.scores as Array<{ passed: boolean }> | null;
        const status = r.error ? 'ERROR' : scores?.every(s => s.passed) ? 'PASS' : 'FAIL';
        console.log(`  Row ${r.rowIndex}: ${status}`);
        if (globalOpts.verbose) {
          console.log(`    Input: ${JSON.stringify(r.input)}`);
          console.log(`    Output: ${JSON.stringify(r.output)}`);
          if (r.error) {
            console.log(`    Error: ${r.error}`);
          }
        }
      });
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

// Dataset commands
const datasetCmd = program
  .command('dataset')
  .description('Dataset management commands');

datasetCmd
  .command('import <file>')
  .description('Import a dataset from a JSONL file')
  .option('-n, --name <name>', 'Dataset name (defaults to filename)')
  .action((file, options) => {
    const globalOpts = program.opts();
    try {
      const result = datasetImportCommand(file, {
        db: globalOpts.db,
        verbose: globalOpts.verbose,
        name: options.name,
      });

      if (result.action === 'created') {
        console.log(`Created dataset "${result.name}" with ${result.rowCount} rows`);
      } else {
        console.log(`Updated dataset "${result.name}" with ${result.rowCount} rows`);
      }
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

datasetCmd
  .command('list')
  .description('List all datasets')
  .option('-f, --format <format>', 'Output format: table, json', 'table')
  .action((options) => {
    const globalOpts = program.opts();
    try {
      const datasets = datasetListCommand({ db: globalOpts.db });

      if (options.format === 'json') {
        console.log(JSON.stringify(datasets, null, 2));
        return;
      }

      if (datasets.length === 0) {
        console.log('No datasets found.');
        return;
      }

      console.log('Datasets:');
      datasets.forEach(d => {
        const storage = d.storageKind === 'path' ? ' (file)' : '';
        console.log(`  ${d.name} - ${d.rowCount} rows${storage}`);
      });
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

// Runs commands
const runsCmd = program
  .command('runs')
  .description('Run observability commands');

runsCmd
  .command('preview <file>')
  .description('Preview runs in a JSONL file')
  .option('-f, --format <format>', 'Output format: table, json', 'table')
  .action((file, options) => {
    const globalOpts = program.opts();
    try {
      const result = runsPreviewCommand(file, {
        db: globalOpts.db,
        verbose: globalOpts.verbose,
        format: options.format,
      });
      printPreviewResults(result, options.format);
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

runsCmd
  .command('import <file>')
  .description('Import runs from a JSONL file')
  .option('-i, --interactive', 'Interactive preview mode')
  .option('-s, --select <ranges>', 'Select by line numbers (e.g., 1,3,5-10)')
  .option('-p, --prompt <name>', 'Filter by prompt name')
  .option('--skip-duplicates', 'Skip duplicate IDs (default: true)')
  .option('--no-skip-duplicates', 'Error on duplicate IDs')
  .option('--dry-run', 'Validate without importing')
  .option('-f, --format <format>', 'Output format: text, json', 'text')
  .action(async (file, options) => {
    const globalOpts = program.opts();
    try {
      const result = await runsImportCommand(file, {
        db: globalOpts.db,
        verbose: globalOpts.verbose,
        interactive: options.interactive,
        select: options.select,
        prompt: options.prompt,
        skipDuplicates: options.skipDuplicates,
        dryRun: options.dryRun,
        format: options.format,
      });
      printImportResults(result, options.format, options.dryRun);
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

// Helper function
function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

// Artifact commands
const artifactCmd = program
  .command('artifact')
  .description('Artifact management commands');

artifactCmd
  .command('list')
  .description('List all artifact directories')
  .action(() => {
    try {
      const artifacts = artifactListCommand({});
      if (artifacts.length === 0) {
        console.log('No artifacts found.');
        return;
      }

      console.log('Artifacts:');
      let totalSize = 0;
      for (const artifact of artifacts) {
        console.log(`  ${artifact.runId}: ${formatBytesUtil(artifact.sizeBytes)} (${artifact.rowCount} rows)`);
        totalSize += artifact.sizeBytes;
      }
      console.log(`\nTotal: ${formatBytesUtil(totalSize)} across ${artifacts.length} runs`);
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

artifactCmd
  .command('prune')
  .description('Prune old artifact directories')
  .option('-k, --keep-last <n>', 'Keep the last N runs (default: 5)', parseInt)
  .option('--dry-run', 'Show what would be deleted without deleting')
  .action((options) => {
    const globalOpts = program.opts();
    try {
      const result = artifactPruneCommand({
        db: globalOpts.db,
        keepLast: options.keepLast ?? 5,
        dryRun: options.dryRun,
      });

      if (options.dryRun) {
        console.log('\nDry run complete. No files were deleted.');
        console.log(`Would delete ${result.prunedRunIds.length} artifact directories.`);
      } else {
        console.log(`\nPruned ${result.deletedCount} artifact directories.`);
        console.log(`Freed ${formatBytesUtil(result.bytesFreed)}.`);
      }

      if (result.keptRunIds.length > 0) {
        console.log(`Kept ${result.keptRunIds.length} most recent runs.`);
      }
    } catch (error) {
      console.error(`Error: ${(error as Error).message}`);
      process.exit(1);
    }
  });

program.parse();
