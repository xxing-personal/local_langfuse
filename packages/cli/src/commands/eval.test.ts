import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import Database from 'better-sqlite3';
import { initCommand } from './init.js';
import { evalRunCommand, evalRunCommandAsync, evalListCommand, evalResultsCommand } from './eval.js';
import { MockProvider } from '@local-promptops/core';
import type { LLMResponse } from '@local-promptops/core';

describe('evalRunCommand', () => {
  let testDir: string;
  let dbPath: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `promptops-cli-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(testDir, { recursive: true });
    dbPath = join(testDir, 'test.db');
    initCommand({ db: dbPath });

    // Set up test data
    const db = new Database(dbPath);
    db.pragma('foreign_keys = ON');

    // Create a prompt
    db.prepare(`
      INSERT INTO prompts (id, name, type) VALUES ('p1', 'greeting', 'text')
    `).run();
    db.prepare(`
      INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash)
      VALUES ('v1', 'p1', 1, 'Hello {{name}}!', 'hash1')
    `).run();
    db.prepare(`
      INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
      VALUES ('p1', 'production', 'v1')
    `).run();

    // Create a dataset (blob storage)
    const datasetContent = [
      '{"input": {"name": "Alice"}, "expected": {"output": "Hello Alice!"}}',
      '{"input": {"name": "Bob"}, "expected": {"output": "Hello Bob!"}}',
    ].join('\n');

    db.prepare(`
      INSERT INTO datasets (id, name, storage_kind, blob)
      VALUES ('d1', 'test_dataset', 'blob', ?)
    `).run(Buffer.from(datasetContent, 'utf8'));

    db.close();
  });

  afterEach(() => {
    try {
      if (existsSync(testDir)) {
        rmSync(testDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup errors
    }
  });

  it('should run evaluation from spec file', () => {
    const specPath = join(testDir, 'test.eval.yaml');
    writeFileSync(specPath, `
name: test_eval
dataset: test_dataset
prompt:
  name: greeting
  ref: label:production
scorers:
  - type: exact_match
    field: output
    expected_field: output
`);

    const result = evalRunCommand(specPath, { db: dbPath });

    expect(result.status).toBe('done');
    expect(result.totalRows).toBe(2);
    expect(result.successRows).toBe(2);
    expect(result.errorRows).toBe(0);
    expect(result.runId).toHaveLength(16);
  });

  it('should handle dry run', () => {
    const specPath = join(testDir, 'test.eval.yaml');
    writeFileSync(specPath, `
name: dry_run_test
dataset: test_dataset
prompt:
  name: greeting
  ref: label:production
`);

    const result = evalRunCommand(specPath, { db: dbPath, dryRun: true });

    expect(result.runId).toBe('dry-run');
    expect(result.totalRows).toBe(2);
  });

  it('should throw for non-existent dataset', () => {
    const specPath = join(testDir, 'test.eval.yaml');
    writeFileSync(specPath, `
name: bad_dataset
dataset: nonexistent
prompt:
  name: greeting
  ref: label:production
`);

    expect(() => evalRunCommand(specPath, { db: dbPath })).toThrow('not found');
  });

  it('should throw for non-existent prompt', () => {
    const specPath = join(testDir, 'test.eval.yaml');
    writeFileSync(specPath, `
name: bad_prompt
dataset: test_dataset
prompt:
  name: nonexistent
  ref: label:production
`);

    expect(() => evalRunCommand(specPath, { db: dbPath })).toThrow('not found');
  });

  it('should run contains scorer', () => {
    const specPath = join(testDir, 'test.eval.yaml');
    writeFileSync(specPath, `
name: contains_test
dataset: test_dataset
prompt:
  name: greeting
  ref: label:production
scorers:
  - type: contains
    field: output
    value: "Hello"
`);

    const result = evalRunCommand(specPath, { db: dbPath });

    expect(result.status).toBe('done');
    expect(result.scores['contains:output'].passRate).toBe(1);
  });

  it('should run regex scorer', () => {
    const specPath = join(testDir, 'test.eval.yaml');
    writeFileSync(specPath, `
name: regex_test
dataset: test_dataset
prompt:
  name: greeting
  ref: label:production
scorers:
  - type: regex
    field: output
    pattern: ^Hello [A-Za-z]+!$
`);

    const result = evalRunCommand(specPath, { db: dbPath });

    expect(result.status).toBe('done');
    expect(result.scores['regex:output'].passRate).toBe(1);
  });
});

describe('evalListCommand', () => {
  let testDir: string;
  let dbPath: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `promptops-cli-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(testDir, { recursive: true });
    dbPath = join(testDir, 'test.db');
    initCommand({ db: dbPath });
  });

  afterEach(() => {
    try {
      if (existsSync(testDir)) {
        rmSync(testDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup errors
    }
  });

  it('should return empty list for no specs', () => {
    const result = evalListCommand({ db: dbPath });
    expect(result).toHaveLength(0);
  });

  it('should list eval specs', () => {
    const db = new Database(dbPath);
    db.prepare(`
      INSERT INTO eval_specs (id, name, spec_yaml)
      VALUES ('s1', 'spec1', 'name: spec1'),
             ('s2', 'spec2', 'name: spec2')
    `).run();
    db.close();

    const result = evalListCommand({ db: dbPath });

    expect(result).toHaveLength(2);
    expect(result.map(s => s.name).sort()).toEqual(['spec1', 'spec2']);
  });

  it('should include run counts', () => {
    const db = new Database(dbPath);
    db.pragma('foreign_keys = ON');

    // Create spec
    db.prepare(`
      INSERT INTO eval_specs (id, name, spec_yaml) VALUES ('s1', 'spec1', 'name: spec1')
    `).run();

    // Create prompt and dataset for foreign keys
    db.prepare(`
      INSERT INTO prompts (id, name, type) VALUES ('p1', 'prompt1', 'text')
    `).run();
    db.prepare(`
      INSERT INTO datasets (id, name, storage_kind) VALUES ('d1', 'data1', 'blob')
    `).run();

    // Create runs
    db.prepare(`
      INSERT INTO eval_runs (id, eval_spec_id, dataset_id, prompt_ref_type, prompt_ref_value, status)
      VALUES ('r1', 's1', 'd1', 'label', 'prod', 'done'),
             ('r2', 's1', 'd1', 'label', 'prod', 'done')
    `).run();
    db.close();

    const result = evalListCommand({ db: dbPath });

    expect(result[0].runsCount).toBe(2);
    expect(result[0].lastRunStatus).toBe('done');
  });
});

describe('evalResultsCommand', () => {
  let testDir: string;
  let dbPath: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `promptops-cli-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(testDir, { recursive: true });
    dbPath = join(testDir, 'test.db');
    initCommand({ db: dbPath });

    // Set up test data
    const db = new Database(dbPath);
    db.pragma('foreign_keys = ON');

    // Create spec
    db.prepare(`
      INSERT INTO eval_specs (id, name, spec_yaml) VALUES ('s1', 'spec1', 'name: spec1')
    `).run();

    // Create prompt and dataset for foreign keys
    db.prepare(`
      INSERT INTO prompts (id, name, type) VALUES ('p1', 'prompt1', 'text')
    `).run();
    db.prepare(`
      INSERT INTO datasets (id, name, storage_kind) VALUES ('d1', 'data1', 'blob')
    `).run();

    // Create run
    db.prepare(`
      INSERT INTO eval_runs (id, eval_spec_id, dataset_id, prompt_ref_type, prompt_ref_value, status, summary_json)
      VALUES ('r1', 's1', 'd1', 'label', 'prod', 'done', '{"totalRows": 2}')
    `).run();

    // Create results
    db.prepare(`
      INSERT INTO eval_item_results (id, eval_run_id, row_index, input_json, output_json, scores_json)
      VALUES
        ('ir1', 'r1', 0, '{"x": 1}', '"output1"', '[{"name": "s1", "score": 1, "passed": true}]'),
        ('ir2', 'r1', 1, '{"x": 2}', '"output2"', '[{"name": "s1", "score": 0, "passed": false}]')
    `).run();
    db.close();
  });

  afterEach(() => {
    try {
      if (existsSync(testDir)) {
        rmSync(testDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup errors
    }
  });

  it('should get run results', () => {
    const result = evalResultsCommand('r1', { db: dbPath });

    expect(result.run.id).toBe('r1');
    expect(result.run.status).toBe('done');
    expect(result.run.summary).toEqual({ totalRows: 2 });
    expect(result.results).toHaveLength(2);
    expect(result.results[0].input).toEqual({ x: 1 });
    expect(result.results[0].output).toBe('output1');
  });

  it('should throw for non-existent run', () => {
    expect(() => evalResultsCommand('nonexistent', { db: dbPath })).toThrow('not found');
  });
});

describe('evalRunCommandAsync', () => {
  let testDir: string;
  let dbPath: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `promptops-cli-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(testDir, { recursive: true });
    dbPath = join(testDir, 'test.db');
    initCommand({ db: dbPath });

    // Set up test data
    const db = new Database(dbPath);
    db.pragma('foreign_keys = ON');

    // Create a prompt
    db.prepare(`
      INSERT INTO prompts (id, name, type) VALUES ('p1', 'greeting', 'text')
    `).run();
    db.prepare(`
      INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash)
      VALUES ('v1', 'p1', 1, 'Hello {{name}}!', 'hash1')
    `).run();
    db.prepare(`
      INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
      VALUES ('p1', 'production', 'v1')
    `).run();

    // Create a dataset (blob storage)
    const datasetContent = [
      '{"input": {"name": "Alice"}, "expected": {"output": "Hello Alice!"}}',
      '{"input": {"name": "Bob"}, "expected": {"output": "Hello Bob!"}}',
    ].join('\n');

    db.prepare(`
      INSERT INTO datasets (id, name, storage_kind, blob)
      VALUES ('d1', 'test_dataset', 'blob', ?)
    `).run(Buffer.from(datasetContent, 'utf8'));

    db.close();
  });

  afterEach(() => {
    try {
      if (existsSync(testDir)) {
        rmSync(testDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup errors
    }
  });

  it('should run async evaluation with MockProvider', async () => {
    const specPath = join(testDir, 'test.eval.yaml');
    writeFileSync(specPath, `
name: async_test
dataset: test_dataset
prompt:
  name: greeting
  ref: label:production
scorers:
  - type: contains
    field: output
    value: "Hello"
`);

    const mockResponses: LLMResponse[] = [
      { content: 'Hello Alice! Nice to meet you.', model: 'mock' },
      { content: 'Hello Bob! How are you?', model: 'mock' },
    ];
    const provider = new MockProvider(mockResponses);

    const result = await evalRunCommandAsync(specPath, {
      db: dbPath,
      provider,
      model: 'mock',
    });

    expect(result.status).toBe('done');
    expect(result.totalRows).toBe(2);
    expect(result.successRows).toBe(2);
    expect(result.errorRows).toBe(0);
    expect(result.scores['contains:output'].passRate).toBe(1);
  });

  it('should run async evaluation with llm_judge', async () => {
    const specPath = join(testDir, 'judge.eval.yaml');
    writeFileSync(specPath, `
name: judge_test
dataset: test_dataset
prompt:
  name: greeting
  ref: label:production
runner:
  concurrency: 1
scorers:
  - type: llm_judge
    rubric: "Does the response greet the person by name? Score 1 if yes, 0 if no."
`);

    // Responses: 2 for LLM output, 2 for judge evaluations
    const mockResponses: LLMResponse[] = [
      { content: 'Hello Alice!', model: 'mock' },
      { content: '{"score": 1, "reasoning": "Greets Alice by name"}', model: 'mock' },
      { content: 'Hello Bob!', model: 'mock' },
      { content: '{"score": 1, "reasoning": "Greets Bob by name"}', model: 'mock' },
    ];
    const provider = new MockProvider(mockResponses);

    const result = await evalRunCommandAsync(specPath, {
      db: dbPath,
      provider,
      model: 'mock',
    });

    expect(result.status).toBe('done');
    expect(result.totalRows).toBe(2);
    expect(result.scores['llm_judge'].passRate).toBe(1);
  });

  it('should handle LLM errors gracefully', async () => {
    const specPath = join(testDir, 'error.eval.yaml');
    writeFileSync(specPath, `
name: error_test
dataset: test_dataset
prompt:
  name: greeting
  ref: label:production
runner:
  retries: 0
scorers:
  - type: contains
    field: output
    value: "Hello"
`);

    // Empty provider will throw errors
    const provider = new MockProvider([]);

    const result = await evalRunCommandAsync(specPath, {
      db: dbPath,
      provider,
      model: 'mock',
    });

    expect(result.errorRows).toBe(2);
    expect(result.successRows).toBe(0);
  });

  it('should run dry-run mode without calling LLM', async () => {
    const specPath = join(testDir, 'dryrun.eval.yaml');
    writeFileSync(specPath, `
name: dryrun_test
dataset: test_dataset
prompt:
  name: greeting
  ref: label:production
`);

    const result = await evalRunCommandAsync(specPath, {
      db: dbPath,
      dryRun: true,
    });

    expect(result.runId).toBe('dry-run');
    expect(result.status).toBe('done');
    expect(result.totalRows).toBe(2);
  });

  it('should respect concurrency setting', async () => {
    const specPath = join(testDir, 'concurrency.eval.yaml');
    writeFileSync(specPath, `
name: concurrency_test
dataset: test_dataset
prompt:
  name: greeting
  ref: label:production
runner:
  concurrency: 1
scorers:
  - type: contains
    field: output
    value: "Hello"
`);

    const mockResponses: LLMResponse[] = [
      { content: 'Hello Alice!', model: 'mock' },
      { content: 'Hello Bob!', model: 'mock' },
    ];
    const provider = new MockProvider(mockResponses);

    const result = await evalRunCommandAsync(specPath, {
      db: dbPath,
      provider,
      model: 'mock',
      concurrency: 1,
    });

    expect(result.status).toBe('done');
    expect(result.totalRows).toBe(2);
  });

  it('should record LLM output instead of compiled prompt', async () => {
    const specPath = join(testDir, 'output.eval.yaml');
    writeFileSync(specPath, `
name: output_test
dataset: test_dataset
prompt:
  name: greeting
  ref: label:production
scorers:
  - type: exact_match
    field: output
    expected_field: output
`);

    // LLM responses that match expected
    const mockResponses: LLMResponse[] = [
      { content: 'Hello Alice!', model: 'mock' },
      { content: 'Hello Bob!', model: 'mock' },
    ];
    const provider = new MockProvider(mockResponses);

    const result = await evalRunCommandAsync(specPath, {
      db: dbPath,
      provider,
      model: 'mock',
    });

    expect(result.status).toBe('done');
    expect(result.scores['exact_match:output'].passRate).toBe(1);
  });
});
