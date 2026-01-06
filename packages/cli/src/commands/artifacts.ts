/**
 * Artifact lifecycle management commands.
 */

import { existsSync, readdirSync, rmSync, statSync } from 'fs';
import { join, resolve } from 'path';
import Database from 'better-sqlite3';
import { EvalQueries, runMigrations } from '@local-promptops/core';
import { resolveDbPath } from './init.js';

const MIGRATIONS_DIR = new URL('../../../../migrations', import.meta.url).pathname;

export interface ArtifactPruneOptions {
  db?: string;
  /** Keep the last N runs (default: 5) */
  keepLast?: number;
  /** Dry run - show what would be deleted without deleting */
  dryRun?: boolean;
  /** Project root directory */
  projectRoot?: string;
}

export interface ArtifactPruneResult {
  /** Number of artifact directories deleted */
  deletedCount: number;
  /** Total bytes freed */
  bytesFreed: number;
  /** Run IDs that were pruned */
  prunedRunIds: string[];
  /** Run IDs that were kept */
  keptRunIds: string[];
}

/**
 * Gets the size of a directory recursively.
 */
function getDirectorySize(dirPath: string): number {
  let size = 0;
  
  if (!existsSync(dirPath)) {
    return 0;
  }

  const entries = readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      size += getDirectorySize(fullPath);
    } else {
      try {
        size += statSync(fullPath).size;
      } catch {
        // Ignore errors for files we can't stat
      }
    }
  }
  
  return size;
}

/**
 * Prunes old artifact directories, keeping only the most recent N runs.
 * This is a global prune across all eval specs.
 */
export function artifactPruneCommand(options: ArtifactPruneOptions): ArtifactPruneResult {
  const dbPath = resolveDbPath(options);
  const projectRoot = options.projectRoot ?? process.cwd();
  const keepLast = options.keepLast ?? 5;
  const dryRun = options.dryRun ?? false;

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Apply any pending migrations
  runMigrations(db, MIGRATIONS_DIR);

  try {
    const evalQueries = new EvalQueries(db);

    // Get all runs ordered by creation date (newest first)
    const allRuns = db.prepare(`
      SELECT id, created_at, status
      FROM eval_runs
      ORDER BY created_at DESC
    `).all() as Array<{ id: string; created_at: string; status: string }>;

    // Determine which runs to keep and which to prune
    const keptRunIds = allRuns.slice(0, keepLast).map(r => r.id);
    const prunedRunIds: string[] = [];
    let deletedCount = 0;
    let bytesFreed = 0;

    // Artifact directory structure: .promptops/artifacts/evals/<runId>/
    const artifactsDir = resolve(projectRoot, '.promptops', 'artifacts', 'evals');

    if (existsSync(artifactsDir)) {
      const runDirs = readdirSync(artifactsDir, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => d.name);

      for (const runId of runDirs) {
        // Check if this run should be pruned
        if (!keptRunIds.includes(runId)) {
          const runDir = join(artifactsDir, runId);
          const dirSize = getDirectorySize(runDir);

          if (dryRun) {
            console.log(`Would delete: ${runDir} (${formatBytes(dirSize)})`);
          } else {
            try {
              rmSync(runDir, { recursive: true, force: true });
              deletedCount++;
              bytesFreed += dirSize;
              prunedRunIds.push(runId);
            } catch (err) {
              console.error(`Failed to delete ${runDir}: ${(err as Error).message}`);
            }
          }
        }
      }
    }

    // Also check for orphaned artifact directories (runs that no longer exist in DB)
    if (existsSync(artifactsDir)) {
      const allRunIds = new Set(allRuns.map(r => r.id));
      const runDirs = readdirSync(artifactsDir, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => d.name);

      for (const runId of runDirs) {
        if (!allRunIds.has(runId) && !prunedRunIds.includes(runId)) {
          const runDir = join(artifactsDir, runId);
          const dirSize = getDirectorySize(runDir);

          if (dryRun) {
            console.log(`Would delete orphaned: ${runDir} (${formatBytes(dirSize)})`);
          } else {
            try {
              rmSync(runDir, { recursive: true, force: true });
              deletedCount++;
              bytesFreed += dirSize;
              prunedRunIds.push(runId);
            } catch (err) {
              console.error(`Failed to delete ${runDir}: ${(err as Error).message}`);
            }
          }
        }
      }
    }

    return {
      deletedCount,
      bytesFreed,
      prunedRunIds,
      keptRunIds,
    };
  } finally {
    db.close();
  }
}

/**
 * Lists all artifact directories with their sizes.
 */
export function artifactListCommand(options: { projectRoot?: string }): Array<{
  runId: string;
  sizeBytes: number;
  rowCount: number;
}> {
  const projectRoot = options.projectRoot ?? process.cwd();
  const artifactsDir = resolve(projectRoot, '.promptops', 'artifacts', 'evals');

  if (!existsSync(artifactsDir)) {
    return [];
  }

  const results: Array<{ runId: string; sizeBytes: number; rowCount: number }> = [];

  const runDirs = readdirSync(artifactsDir, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name);

  for (const runId of runDirs) {
    const runDir = join(artifactsDir, runId);
    const rowsDir = join(runDir, 'rows');
    
    let rowCount = 0;
    if (existsSync(rowsDir)) {
      rowCount = readdirSync(rowsDir, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .length;
    }

    results.push({
      runId,
      sizeBytes: getDirectorySize(runDir),
      rowCount,
    });
  }

  return results.sort((a, b) => b.sizeBytes - a.sizeBytes);
}

/**
 * Formats bytes into a human-readable string.
 */
export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}
