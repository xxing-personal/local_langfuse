import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import Database from 'better-sqlite3';
import { initCommand, resolveDbPath } from './init.js';

describe('initCommand', () => {
  let testDir: string;
  let dbPath: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `promptops-cli-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(testDir, { recursive: true });
    dbPath = join(testDir, 'test.db');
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

  it('should create a new database', () => {
    const result = initCommand({ db: dbPath });

    expect(result).toBe(dbPath);
    expect(existsSync(dbPath)).toBe(true);

    // Verify tables exist
    const db = new Database(dbPath, { readonly: true });
    const tables = db.prepare(`
      SELECT name FROM sqlite_master WHERE type='table' ORDER BY name
    `).all() as { name: string }[];
    db.close();

    const tableNames = tables.map(t => t.name);
    expect(tableNames).toContain('prompts');
    expect(tableNames).toContain('prompt_versions');
    expect(tableNames).toContain('prompt_labels');
    expect(tableNames).toContain('datasets');
    expect(tableNames).toContain('runs');
  });

  it('should create parent directories if they do not exist', () => {
    const nestedPath = join(testDir, 'nested', 'dir', 'test.db');

    const result = initCommand({ db: nestedPath });

    expect(result).toBe(nestedPath);
    expect(existsSync(nestedPath)).toBe(true);
  });

  it('should throw if database exists and force is not set', () => {
    // Create the database first
    initCommand({ db: dbPath });

    expect(() => {
      initCommand({ db: dbPath });
    }).toThrow('already exists');
  });

  it('should overwrite database when force is set', () => {
    // Create the database first
    initCommand({ db: dbPath });

    // Add some data
    const db = new Database(dbPath);
    db.prepare(`
      INSERT INTO prompts (id, name, type) VALUES ('test-id', 'test-prompt', 'text')
    `).run();
    db.close();

    // Force reinit
    initCommand({ db: dbPath, force: true });

    // Verify the data is gone
    const db2 = new Database(dbPath, { readonly: true });
    const count = db2.prepare('SELECT COUNT(*) as count FROM prompts').get() as { count: number };
    db2.close();

    expect(count.count).toBe(0);
  });

  it('should use WAL mode', () => {
    initCommand({ db: dbPath });

    const db = new Database(dbPath, { readonly: true });
    const mode = db.pragma('journal_mode') as { journal_mode: string }[];
    db.close();

    expect(mode[0].journal_mode).toBe('wal');
  });
});

describe('resolveDbPath', () => {
  it('should return absolute path from relative path', () => {
    const result = resolveDbPath({ db: 'test.db' });
    expect(result).toMatch(/^\/.*test\.db$/);
  });

  it('should return provided absolute path', () => {
    const result = resolveDbPath({ db: '/absolute/path/test.db' });
    expect(result).toBe('/absolute/path/test.db');
  });

  it('should use default path when not specified', () => {
    const result = resolveDbPath({});
    expect(result).toMatch(/\.promptops\/prompts\.db$/);
  });
});
