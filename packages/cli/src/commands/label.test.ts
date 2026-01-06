import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import Database from 'better-sqlite3';
import { initCommand } from './init.js';
import { labelListCommand, labelSetCommand, labelRemoveCommand } from './label.js';

describe('labelListCommand', () => {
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
      VALUES ('p1', 'greeting', 'text'),
             ('p2', 'farewell', 'text')
    `).run();
    db.prepare(`
      INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash)
      VALUES ('v1', 'p1', 1, 'Hello', 'hash1'),
             ('v2', 'p1', 2, 'Hi', 'hash2'),
             ('v3', 'p2', 1, 'Goodbye', 'hash3')
    `).run();
    db.prepare(`
      INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
      VALUES ('p1', 'production', 'v1'),
             ('p1', 'staging', 'v2'),
             ('p2', 'production', 'v3')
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

  it('should list all labels', () => {
    const result = labelListCommand(undefined, { db: dbPath });

    expect(result).toHaveLength(3);
    expect(result.find(l => l.promptName === 'greeting' && l.label === 'production')).toBeDefined();
    expect(result.find(l => l.promptName === 'greeting' && l.label === 'staging')).toBeDefined();
    expect(result.find(l => l.promptName === 'farewell' && l.label === 'production')).toBeDefined();
  });

  it('should filter by prompt name', () => {
    const result = labelListCommand('greeting', { db: dbPath });

    expect(result).toHaveLength(2);
    expect(result.every(l => l.promptName === 'greeting')).toBe(true);
  });

  it('should include version info', () => {
    const result = labelListCommand('greeting', { db: dbPath });

    const production = result.find(l => l.label === 'production');
    expect(production).toBeDefined();
    expect(production!.versionInt).toBe(1);

    const staging = result.find(l => l.label === 'staging');
    expect(staging).toBeDefined();
    expect(staging!.versionInt).toBe(2);
  });
});

describe('labelSetCommand', () => {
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
      INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash)
      VALUES ('v1', 'p1', 1, 'Hello', 'hash1'),
             ('v2', 'p1', 2, 'Hi', 'hash2')
    `).run();
    db.prepare(`
      INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
      VALUES ('p1', 'production', 'v1')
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

  it('should create a new label', () => {
    const result = labelSetCommand('greeting', 'staging', 2, { db: dbPath });

    expect(result.label).toBe('staging');
    expect(result.versionInt).toBe(2);

    // Verify in database
    const db = new Database(dbPath, { readonly: true });
    const label = db.prepare(`
      SELECT * FROM prompt_labels
      WHERE prompt_id = 'p1' AND label = 'staging'
    `).get() as { prompt_version_id: string };
    db.close();

    expect(label).toBeDefined();
    expect(label.prompt_version_id).toBe('v2');
  });

  it('should update existing label', () => {
    // production points to v1, move it to v2
    const result = labelSetCommand('greeting', 'production', 2, { db: dbPath, force: true });

    expect(result.versionInt).toBe(2);

    // Verify in database
    const db = new Database(dbPath, { readonly: true });
    const label = db.prepare(`
      SELECT * FROM prompt_labels
      WHERE prompt_id = 'p1' AND label = 'production'
    `).get() as { prompt_version_id: string };
    db.close();

    expect(label.prompt_version_id).toBe('v2');
  });

  it('should throw for protected label without force', () => {
    expect(() => {
      labelSetCommand('greeting', 'production', 2, { db: dbPath });
    }).toThrow('protected');
  });

  it('should allow updating protected label with force', () => {
    const result = labelSetCommand('greeting', 'production', 2, { db: dbPath, force: true });
    expect(result.versionInt).toBe(2);
  });

  it('should throw for non-existent prompt', () => {
    expect(() => {
      labelSetCommand('nonexistent', 'staging', 1, { db: dbPath });
    }).toThrow('not found');
  });

  it('should throw for non-existent version', () => {
    expect(() => {
      labelSetCommand('greeting', 'staging', 99, { db: dbPath });
    }).toThrow('not found');
  });
});

describe('labelRemoveCommand', () => {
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
      INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash)
      VALUES ('v1', 'p1', 1, 'Hello', 'hash1')
    `).run();
    db.prepare(`
      INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
      VALUES ('p1', 'production', 'v1'),
             ('p1', 'staging', 'v1'),
             ('p1', 'latest', 'v1')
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

  it('should remove a label', () => {
    labelRemoveCommand('greeting', 'staging', { db: dbPath });

    // Verify removed
    const db = new Database(dbPath, { readonly: true });
    const label = db.prepare(`
      SELECT * FROM prompt_labels
      WHERE prompt_id = 'p1' AND label = 'staging'
    `).get();
    db.close();

    expect(label).toBeUndefined();
  });

  it('should throw for protected label without force', () => {
    expect(() => {
      labelRemoveCommand('greeting', 'production', { db: dbPath });
    }).toThrow('protected');
  });

  it('should allow removing protected label with force', () => {
    labelRemoveCommand('greeting', 'production', { db: dbPath, force: true });

    // Verify removed
    const db = new Database(dbPath, { readonly: true });
    const label = db.prepare(`
      SELECT * FROM prompt_labels
      WHERE prompt_id = 'p1' AND label = 'production'
    `).get();
    db.close();

    expect(label).toBeUndefined();
  });

  it('should throw when removing latest label', () => {
    expect(() => {
      labelRemoveCommand('greeting', 'latest', { db: dbPath });
    }).toThrow('Cannot remove');
  });

  it('should throw for non-existent label', () => {
    expect(() => {
      labelRemoveCommand('greeting', 'nonexistent', { db: dbPath });
    }).toThrow('not found');
  });
});
