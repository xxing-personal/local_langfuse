import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createConnection, runMigrations, generateId } from './connection.js';
import { unlinkSync, existsSync, mkdirSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

describe('connection', () => {
  let dbPath: string;
  let migrationsDir: string;

  beforeEach(() => {
    const testDir = join(tmpdir(), `promptops-test-${Date.now()}`);
    mkdirSync(testDir, { recursive: true });
    dbPath = join(testDir, 'test.db');
    migrationsDir = join(testDir, 'migrations');
    mkdirSync(migrationsDir, { recursive: true });
  });

  afterEach(() => {
    // Clean up test files
    const testDir = join(dbPath, '..');
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true, force: true });
    }
  });

  describe('createConnection', () => {
    it('should create a new database file', () => {
      const db = createConnection({ dbPath });
      expect(existsSync(dbPath)).toBe(true);
      db.close();
    });

    it('should enable WAL mode', () => {
      const db = createConnection({ dbPath });
      const result = db.pragma('journal_mode');
      expect(result[0].journal_mode).toBe('wal');
      db.close();
    });

    it('should enable foreign keys', () => {
      const db = createConnection({ dbPath });
      const result = db.pragma('foreign_keys');
      expect(result[0].foreign_keys).toBe(1);
      db.close();
    });

    it('should open in readonly mode when specified', () => {
      // First create the DB
      const db1 = createConnection({ dbPath });
      db1.close();

      // Then open in readonly
      const db2 = createConnection({ dbPath, readonly: true });
      expect(() => {
        db2.exec('CREATE TABLE test (id TEXT)');
      }).toThrow();
      db2.close();
    });
  });

  describe('runMigrations', () => {
    it('should create _migrations table', () => {
      const db = createConnection({ dbPath });
      runMigrations(db, migrationsDir);

      const tables = db.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='_migrations'"
      ).all();
      expect(tables.length).toBe(1);
      db.close();
    });

    it('should apply migrations in order', () => {
      // Create test migrations
      writeFileSync(
        join(migrationsDir, '001_first.sql'),
        'CREATE TABLE first (id TEXT PRIMARY KEY);'
      );
      writeFileSync(
        join(migrationsDir, '002_second.sql'),
        'CREATE TABLE second (id TEXT PRIMARY KEY);'
      );

      const db = createConnection({ dbPath });
      runMigrations(db, migrationsDir);

      // Check both tables exist
      const tables = db.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
      ).all() as { name: string }[];

      const tableNames = tables.map(t => t.name);
      expect(tableNames).toContain('first');
      expect(tableNames).toContain('second');
      expect(tableNames).toContain('_migrations');
      db.close();
    });

    it('should not re-apply already applied migrations', () => {
      writeFileSync(
        join(migrationsDir, '001_test.sql'),
        'CREATE TABLE test (id TEXT PRIMARY KEY);'
      );

      const db = createConnection({ dbPath });

      // Run migrations twice
      runMigrations(db, migrationsDir);
      runMigrations(db, migrationsDir);

      // Should still only have one entry
      const migrations = db.prepare('SELECT * FROM _migrations').all();
      expect(migrations.length).toBe(1);
      db.close();
    });

    it('should record migration application time', () => {
      writeFileSync(
        join(migrationsDir, '001_test.sql'),
        'CREATE TABLE test (id TEXT);'
      );

      const db = createConnection({ dbPath });
      runMigrations(db, migrationsDir);

      const migrations = db.prepare('SELECT * FROM _migrations').all() as any[];
      expect(migrations[0].name).toBe('001_test.sql');
      expect(migrations[0].applied_at).toBeDefined();
      db.close();
    });
  });

  describe('generateId', () => {
    it('should generate a 16-character hex string', () => {
      const id = generateId();
      expect(id.length).toBe(16);
      expect(/^[0-9a-f]+$/.test(id)).toBe(true);
    });

    it('should generate unique IDs', () => {
      const ids = new Set<string>();
      for (let i = 0; i < 1000; i++) {
        ids.add(generateId());
      }
      expect(ids.size).toBe(1000);
    });
  });
});
