import { existsSync, mkdirSync, unlinkSync } from 'fs';
import { dirname, resolve } from 'path';
import { createConnection, runMigrations } from '@local-promptops/core';
import type { InitOptions } from '../types.js';

const DEFAULT_DB_PATH = '.promptops/prompts.db';
const DEFAULT_MIGRATIONS_DIR = new URL('../../../../migrations', import.meta.url).pathname;

/**
 * Initializes a new promptops database.
 *
 * @param options - Command options
 * @returns Path to the created database
 * @throws Error if database already exists and force is not set
 */
export function initCommand(options: InitOptions): string {
  const dbPath = resolve(options.db ?? DEFAULT_DB_PATH);
  const dbDir = dirname(dbPath);

  // Check if database already exists
  if (existsSync(dbPath)) {
    if (!options.force) {
      throw new Error(
        `Database already exists at ${dbPath}. Use --force to overwrite.`
      );
    }
    // Force mode: delete existing database and WAL files
    unlinkSync(dbPath);
    if (existsSync(`${dbPath}-wal`)) {
      unlinkSync(`${dbPath}-wal`);
    }
    if (existsSync(`${dbPath}-shm`)) {
      unlinkSync(`${dbPath}-shm`);
    }
  }

  // Create directory if it doesn't exist
  if (!existsSync(dbDir)) {
    mkdirSync(dbDir, { recursive: true });
  }

  // Create database and run migrations
  const db = createConnection({ dbPath });

  try {
    runMigrations(db, DEFAULT_MIGRATIONS_DIR);

    if (options.verbose) {
      console.log(`Database initialized at: ${dbPath}`);
      console.log(`Migrations applied from: ${DEFAULT_MIGRATIONS_DIR}`);
    }

    return dbPath;
  } finally {
    db.close();
  }
}

/**
 * Gets the default database path for the current directory.
 */
export function getDefaultDbPath(): string {
  return resolve(DEFAULT_DB_PATH);
}

/**
 * Resolves the database path from options or default.
 */
export function resolveDbPath(options: { db?: string }): string {
  return resolve(options.db ?? DEFAULT_DB_PATH);
}
