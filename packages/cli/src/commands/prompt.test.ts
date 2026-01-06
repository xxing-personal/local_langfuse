import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import Database from 'better-sqlite3';
import { initCommand } from './init.js';
import { promptListCommand, promptImportCommand, promptExportCommand } from './prompt.js';

describe('promptListCommand', () => {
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

  it('should return empty list for empty database', () => {
    const result = promptListCommand({ db: dbPath });
    expect(result).toHaveLength(0);
  });

  it('should list prompts with their metadata', () => {
    // Add test data
    const db = new Database(dbPath);
    db.pragma('foreign_keys = ON');
    db.prepare(`
      INSERT INTO prompts (id, name, type, description)
      VALUES ('p1', 'greeting', 'text', 'A greeting prompt')
    `).run();
    db.prepare(`
      INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash)
      VALUES ('v1', 'p1', 1, 'Hello!', 'hash1')
    `).run();
    db.prepare(`
      INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
      VALUES ('p1', 'production', 'v1')
    `).run();
    db.close();

    const result = promptListCommand({ db: dbPath });

    expect(result).toHaveLength(1);
    expect(result[0].name).toBe('greeting');
    expect(result[0].type).toBe('text');
    expect(result[0].description).toBe('A greeting prompt');
    expect(result[0].latestVersion).toBe(1);
    expect(result[0].labels).toContain('production');
  });

  it('should list multiple labels for a prompt', () => {
    const db = new Database(dbPath);
    db.pragma('foreign_keys = ON');
    db.prepare(`
      INSERT INTO prompts (id, name, type)
      VALUES ('p1', 'test', 'text')
    `).run();
    db.prepare(`
      INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash)
      VALUES ('v1', 'p1', 1, 'Hello', 'hash1'),
             ('v2', 'p1', 2, 'Goodbye', 'hash2')
    `).run();
    db.prepare(`
      INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
      VALUES ('p1', 'production', 'v1'),
             ('p1', 'staging', 'v2'),
             ('p1', 'latest', 'v2')
    `).run();
    db.close();

    const result = promptListCommand({ db: dbPath });

    expect(result[0].latestVersion).toBe(2);
    expect(result[0].labels).toContain('production');
    expect(result[0].labels).toContain('staging');
    expect(result[0].labels).toContain('latest');
  });
});

describe('promptImportCommand', () => {
  let testDir: string;
  let dbPath: string;
  let promptFile: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `promptops-cli-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(testDir, { recursive: true });
    dbPath = join(testDir, 'test.db');
    promptFile = join(testDir, 'test-prompt.md');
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

  it('should import a new prompt', () => {
    const content = `---
type: text
name: greeting
---

Hello {{name}}!`;

    writeFileSync(promptFile, content);

    const result = promptImportCommand(promptFile, { db: dbPath });

    expect(result.isNew).toBe(true);
    expect(result.versionInt).toBe(1);
  });

  it('should create new version when importing to existing prompt', () => {
    const content1 = `---
type: text
name: greeting
---

Hello {{name}}!`;

    const content2 = `---
type: text
name: greeting
---

Goodbye {{name}}!`;

    writeFileSync(promptFile, content1);
    promptImportCommand(promptFile, { db: dbPath });

    writeFileSync(promptFile, content2);
    const result = promptImportCommand(promptFile, { db: dbPath });

    expect(result.isNew).toBe(false);
    expect(result.versionInt).toBe(2);
  });

  it('should not create duplicate version for same content', () => {
    const content = `---
type: text
name: greeting
---

Hello {{name}}!`;

    writeFileSync(promptFile, content);
    const result1 = promptImportCommand(promptFile, { db: dbPath });
    const result2 = promptImportCommand(promptFile, { db: dbPath });

    expect(result1.versionId).toBe(result2.versionId);
    expect(result2.isNew).toBe(false);
  });

  it('should set label when specified (with force for protected label)', () => {
    const content = `---
type: text
name: greeting
---

Hello!`;

    writeFileSync(promptFile, content);
    promptImportCommand(promptFile, { db: dbPath, label: 'production', force: true });

    const db = new Database(dbPath, { readonly: true });
    const label = db.prepare(`
      SELECT label FROM prompt_labels
      WHERE prompt_id = (SELECT id FROM prompts WHERE name = 'greeting')
        AND label = 'production'
    `).get() as { label: string } | undefined;
    db.close();

    expect(label).toBeDefined();
    expect(label!.label).toBe('production');
  });

  it('should throw when setting protected label without force', () => {
    const content = `---
type: text
name: greeting
---

Hello!`;

    writeFileSync(promptFile, content);
    expect(() => {
      promptImportCommand(promptFile, { db: dbPath, label: 'production' });
    }).toThrow('Label "production" is protected. Use --force to override.');
  });

  it('should set non-protected labels without force', () => {
    const content = `---
type: text
name: greeting
---

Hello!`;

    writeFileSync(promptFile, content);
    promptImportCommand(promptFile, { db: dbPath, label: 'staging' });

    const db = new Database(dbPath, { readonly: true });
    const label = db.prepare(`
      SELECT label FROM prompt_labels
      WHERE prompt_id = (SELECT id FROM prompts WHERE name = 'greeting')
        AND label = 'staging'
    `).get() as { label: string } | undefined;
    db.close();

    expect(label).toBeDefined();
    expect(label!.label).toBe('staging');
  });

  it('should throw for non-existent file', () => {
    expect(() => {
      promptImportCommand('/nonexistent/file.md', { db: dbPath });
    }).toThrow('not found');
  });
});

describe('promptExportCommand', () => {
  let testDir: string;
  let dbPath: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `promptops-cli-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(testDir, { recursive: true });
    dbPath = join(testDir, 'test.db');
    initCommand({ db: dbPath });

    // Add test data
    const db = new Database(dbPath);
    db.pragma('foreign_keys = ON');
    db.prepare(`
      INSERT INTO prompts (id, name, type)
      VALUES ('p1', 'greeting', 'text')
    `).run();
    db.prepare(`
      INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash, config_json)
      VALUES ('v1', 'p1', 1, 'Hello {{name}}!', 'hash1', '{"type":"text","name":"greeting"}'),
             ('v2', 'p1', 2, 'Goodbye {{name}}!', 'hash2', '{"type":"text","name":"greeting"}')
    `).run();
    db.prepare(`
      INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
      VALUES ('p1', 'production', 'v1'),
             ('p1', 'staging', 'v2'),
             ('p1', 'latest', 'v2')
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

  it('should export latest version by default', () => {
    const result = promptExportCommand('greeting', { db: dbPath });

    expect(result).toContain('Goodbye {{name}}!');
    expect(result).toContain('type: text');
  });

  it('should export specific version', () => {
    const result = promptExportCommand('greeting', { db: dbPath, version: 1 });

    expect(result).toContain('Hello {{name}}!');
  });

  it('should export by label', () => {
    const result = promptExportCommand('greeting', { db: dbPath, label: 'production' });

    expect(result).toContain('Hello {{name}}!');
  });

  it('should write to file when output specified', () => {
    const outputPath = join(testDir, 'output.md');
    promptExportCommand('greeting', { db: dbPath, output: outputPath });

    expect(existsSync(outputPath)).toBe(true);
    const content = readFileSync(outputPath, 'utf8');
    expect(content).toContain('Goodbye {{name}}!');
  });

  it('should throw for non-existent prompt', () => {
    expect(() => {
      promptExportCommand('nonexistent', { db: dbPath });
    }).toThrow('not found');
  });

  it('should throw for non-existent version', () => {
    expect(() => {
      promptExportCommand('greeting', { db: dbPath, version: 99 });
    }).toThrow('not found');
  });

  it('should throw for non-existent label', () => {
    expect(() => {
      promptExportCommand('greeting', { db: dbPath, label: 'nonexistent' });
    }).toThrow('not found');
  });
});
