import { existsSync } from 'fs';
import Database from 'better-sqlite3';
import type { DbDoctorOptions } from '../types.js';
import { resolveDbPath } from './init.js';

export interface DoctorResult {
  integrityOk: boolean;
  foreignKeysOk: boolean;
  orphanedVersions: number;
  orphanedLabels: number;
  orphanedRuns: number;
  vacuumed: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Runs database health checks and optional maintenance.
 *
 * @param options - Command options
 * @returns Doctor result with findings
 */
export function dbDoctorCommand(options: DbDoctorOptions): DoctorResult {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath);
  db.pragma('foreign_keys = ON');

  const result: DoctorResult = {
    integrityOk: true,
    foreignKeysOk: true,
    orphanedVersions: 0,
    orphanedLabels: 0,
    orphanedRuns: 0,
    vacuumed: false,
    errors: [],
    warnings: [],
  };

  try {
    // Integrity check
    const integrityCheck = db.pragma('integrity_check') as { integrity_check: string }[];
    if (integrityCheck[0]?.integrity_check !== 'ok') {
      result.integrityOk = false;
      result.errors.push(`Integrity check failed: ${integrityCheck[0]?.integrity_check}`);
    }

    // Foreign key check
    if (options.checkForeignKeys !== false) {
      const fkCheck = db.pragma('foreign_key_check') as unknown[];
      if (fkCheck.length > 0) {
        result.foreignKeysOk = false;
        result.errors.push(`Foreign key violations found: ${fkCheck.length}`);
      }
    }

    // Check for orphaned records
    if (options.checkOrphans !== false) {
      // Versions without prompts (shouldn't happen with CASCADE)
      const orphanedVersions = db.prepare(`
        SELECT COUNT(*) as count FROM prompt_versions
        WHERE prompt_id NOT IN (SELECT id FROM prompts)
      `).get() as { count: number };
      result.orphanedVersions = orphanedVersions.count;

      if (orphanedVersions.count > 0) {
        result.warnings.push(`Found ${orphanedVersions.count} orphaned prompt versions`);
      }

      // Labels without versions
      const orphanedLabels = db.prepare(`
        SELECT COUNT(*) as count FROM prompt_labels
        WHERE prompt_version_id NOT IN (SELECT id FROM prompt_versions)
      `).get() as { count: number };
      result.orphanedLabels = orphanedLabels.count;

      if (orphanedLabels.count > 0) {
        result.warnings.push(`Found ${orphanedLabels.count} orphaned labels`);
      }

      // Runs without versions
      const orphanedRuns = db.prepare(`
        SELECT COUNT(*) as count FROM runs
        WHERE prompt_version_id NOT IN (SELECT id FROM prompt_versions)
      `).get() as { count: number };
      result.orphanedRuns = orphanedRuns.count;

      if (orphanedRuns.count > 0) {
        result.warnings.push(`Found ${orphanedRuns.count} orphaned runs`);
      }
    }

    // Vacuum if requested
    if (options.vacuum) {
      db.exec('VACUUM');
      result.vacuumed = true;
    }

    return result;
  } finally {
    db.close();
  }
}

export interface DbStatsResult {
  prompts: number;
  versions: number;
  labels: number;
  datasets: number;
  evalSpecs: number;
  evalRuns: number;
  runs: number;
  dbSizeBytes: number;
}

/**
 * Gets database statistics.
 *
 * @param options - Command options
 * @returns Statistics about the database
 */
export function dbStatsCommand(options: { db?: string }): DbStatsResult {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath, { readonly: true });

  try {
    const counts = db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM prompts) as prompts,
        (SELECT COUNT(*) FROM prompt_versions) as versions,
        (SELECT COUNT(*) FROM prompt_labels) as labels,
        (SELECT COUNT(*) FROM datasets) as datasets,
        (SELECT COUNT(*) FROM eval_specs) as eval_specs,
        (SELECT COUNT(*) FROM eval_runs) as eval_runs,
        (SELECT COUNT(*) FROM runs) as runs
    `).get() as {
      prompts: number;
      versions: number;
      labels: number;
      datasets: number;
      eval_specs: number;
      eval_runs: number;
      runs: number;
    };

    // Get page count and size
    const pageCount = (db.pragma('page_count') as { page_count: number }[])[0]?.page_count ?? 0;
    const pageSize = (db.pragma('page_size') as { page_size: number }[])[0]?.page_size ?? 4096;
    const dbSizeBytes = pageCount * pageSize;

    return {
      prompts: counts.prompts,
      versions: counts.versions,
      labels: counts.labels,
      datasets: counts.datasets,
      evalSpecs: counts.eval_specs,
      evalRuns: counts.eval_runs,
      runs: counts.runs,
      dbSizeBytes,
    };
  } finally {
    db.close();
  }
}
