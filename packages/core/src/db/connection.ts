import Database from 'better-sqlite3';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

export interface DBOptions {
  dbPath: string;
  readonly?: boolean;
}

/**
 * Creates a SQLite database connection with WAL mode enabled.
 */
export function createConnection(options: DBOptions): Database.Database {
  const db = new Database(options.dbPath, {
    readonly: options.readonly ?? false,
  });

  // Enable WAL mode for concurrent access
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  return db;
}

/**
 * Runs pending SQL migrations from the migrations directory.
 */
export function runMigrations(db: Database.Database, migrationsDir: string): void {
  // Create migrations tracking table if it doesn't exist
  db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // Get list of applied migrations
  const applied = new Set(
    db.prepare('SELECT name FROM _migrations').all().map((r: any) => r.name)
  );

  // Get list of migration files sorted by name
  const migrationFiles = readdirSync(migrationsDir)
    .filter(f => f.endsWith('.sql'))
    .sort();

  // Apply pending migrations in a transaction
  for (const file of migrationFiles) {
    if (!applied.has(file)) {
      const sql = readFileSync(join(migrationsDir, file), 'utf-8');

      db.transaction(() => {
        db.exec(sql);
        db.prepare('INSERT INTO _migrations (name) VALUES (?)').run(file);
      })();
    }
  }
}

/**
 * Generates a random hex ID (16 characters = 8 bytes)
 */
export function generateId(): string {
  return [...Array(16)].map(() => Math.floor(Math.random() * 16).toString(16)).join('');
}
