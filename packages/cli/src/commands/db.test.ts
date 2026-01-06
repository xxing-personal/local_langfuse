import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import Database from 'better-sqlite3';
import { initCommand } from './init.js';
import { dbDoctorCommand, dbStatsCommand } from './db.js';

describe('dbDoctorCommand', () => {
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

  it('should return OK for a healthy database', () => {
    const result = dbDoctorCommand({ db: dbPath });

    expect(result.integrityOk).toBe(true);
    expect(result.foreignKeysOk).toBe(true);
    expect(result.orphanedVersions).toBe(0);
    expect(result.orphanedLabels).toBe(0);
    expect(result.orphanedRuns).toBe(0);
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });

  it('should vacuum the database when requested', () => {
    const result = dbDoctorCommand({ db: dbPath, vacuum: true });

    expect(result.vacuumed).toBe(true);
  });

  it('should throw if database does not exist', () => {
    expect(() => {
      dbDoctorCommand({ db: join(testDir, 'nonexistent.db') });
    }).toThrow('not found');
  });

  it('should skip foreign key checks when disabled', () => {
    const result = dbDoctorCommand({ db: dbPath, checkForeignKeys: false });

    expect(result.foreignKeysOk).toBe(true);
  });

  it('should skip orphan checks when disabled', () => {
    const result = dbDoctorCommand({ db: dbPath, checkOrphans: false });

    expect(result.orphanedVersions).toBe(0);
    expect(result.orphanedLabels).toBe(0);
    expect(result.orphanedRuns).toBe(0);
  });
});

describe('dbStatsCommand', () => {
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

  it('should return zero counts for empty database', () => {
    const result = dbStatsCommand({ db: dbPath });

    expect(result.prompts).toBe(0);
    expect(result.versions).toBe(0);
    expect(result.labels).toBe(0);
    expect(result.datasets).toBe(0);
    expect(result.evalSpecs).toBe(0);
    expect(result.evalRuns).toBe(0);
    expect(result.runs).toBe(0);
    expect(result.dbSizeBytes).toBeGreaterThan(0);
  });

  it('should return correct counts after adding data', () => {
    const db = new Database(dbPath);
    db.pragma('foreign_keys = ON');

    // Add a prompt with version and label
    db.prepare(`
      INSERT INTO prompts (id, name, type) VALUES ('p1', 'test-prompt', 'text')
    `).run();
    db.prepare(`
      INSERT INTO prompt_versions (id, prompt_id, version_int, content, content_hash)
      VALUES ('v1', 'p1', 1, 'Hello', 'hash1')
    `).run();
    db.prepare(`
      INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
      VALUES ('p1', 'production', 'v1')
    `).run();

    db.close();

    const result = dbStatsCommand({ db: dbPath });

    expect(result.prompts).toBe(1);
    expect(result.versions).toBe(1);
    expect(result.labels).toBe(1);
    expect(result.datasets).toBe(0);
  });

  it('should throw if database does not exist', () => {
    expect(() => {
      dbStatsCommand({ db: join(testDir, 'nonexistent.db') });
    }).toThrow('not found');
  });
});
