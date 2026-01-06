#!/usr/bin/env node

/**
 * Setup script - initializes the database and imports all prompt versions
 */

import { execSync } from 'child_process';
import { existsSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, '..');
const promptsDir = join(projectRoot, '..', 'prompts');
const dbPath = join(projectRoot, '.promptops', 'prompts.db');

// CLI path - use local CLI from monorepo
const cliPath = join(projectRoot, '..', '..', 'packages', 'cli', 'dist', 'index.js');
const cli = `node ${cliPath}`;

function run(cmd) {
  console.log(`> ${cmd}`);
  try {
    execSync(cmd, { cwd: projectRoot, stdio: 'inherit' });
  } catch (e) {
    // Continue on error for label commands (label might already exist)
  }
}

console.log('🚀 Setting up PromptOps demo...\n');

// Create .promptops directory
if (!existsSync(join(projectRoot, '.promptops'))) {
  mkdirSync(join(projectRoot, '.promptops'), { recursive: true });
}

// Initialize database
console.log('📦 Initializing database...');
run(`${cli} init --force`);

// Import prompts in version order
console.log('\n📝 Importing prompts...\n');

const prompts = ['greeting', 'assistant', 'summarizer'];

for (const prompt of prompts) {
  console.log(`\n--- ${prompt} ---`);

  // Import v1, v2, v3 (per-prompt versioning structure)
  run(`${cli} prompt import ${promptsDir}/${prompt}/v1.prompt.md`);
  run(`${cli} prompt import ${promptsDir}/${prompt}/v2.prompt.md`);
  run(`${cli} prompt import ${promptsDir}/${prompt}/v3.prompt.md`);
}

// Import eval specs
console.log('\n📊 Importing evals...\n');
const evalsDir = join(projectRoot, '..', 'evals');
run(`${cli} eval import ${evalsDir}/greeting-quality.eval.yaml`);
run(`${cli} eval import ${evalsDir}/summarizer-eval.eval.yaml`);

// Import datasets
console.log('\n📁 Importing datasets...\n');
const datasetsDir = join(projectRoot, '..', 'datasets');
run(`${cli} dataset import ${datasetsDir}/greeting-inputs.jsonl`);
run(`${cli} dataset import ${datasetsDir}/summarizer-inputs.jsonl`);

// Set up labels
console.log('\n🏷️  Setting up labels...\n');

// Production: stable v2 (requires --force for protected label)
run(`${cli} label set greeting production 2 --force`);
run(`${cli} label set assistant production 2 --force`);
run(`${cli} label set summarizer production 2 --force`);

// Staging: testing v3
run(`${cli} label set greeting staging 3`);
run(`${cli} label set assistant staging 3`);
run(`${cli} label set summarizer staging 3`);

// Show results
console.log('\n✅ Setup complete!\n');
run(`${cli} prompt list`);
console.log('');
run(`${cli} label list`);

console.log(`
🎉 Demo ready!

Try these commands:
  npm run demo           # Run with production prompts
  npm run demo:staging   # Run with staging prompts (v3)
  npm run demo:claude    # Run with Claude model
  npm run chat           # Interactive chat demo
  npm run summarize      # Text summarization demo
  npm run compare        # Compare prompt versions
  npm run stats          # View run statistics

Run Ingestion:
  npm run export-runs       # Export runs to JSONL
  npm run import-runs       # Import runs from JSONL
  npm run runs-to-dataset   # Convert runs to dataset

Run Evals (YAML specs are read directly, not imported):
  ${cli} eval run ../evals/greeting-quality.eval.yaml --sync
`);
