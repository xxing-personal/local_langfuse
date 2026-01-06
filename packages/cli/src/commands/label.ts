import { existsSync } from 'fs';
import Database from 'better-sqlite3';
import { PromptQueries } from '@local-promptops/core';
import type { LabelSetOptions } from '../types.js';
import { resolveDbPath } from './init.js';

export interface LabelInfo {
  promptName: string;
  label: string;
  versionInt: number;
  versionId: string;
  updatedAt: string;
}

/**
 * Lists all labels for a prompt or all prompts.
 *
 * @param promptName - Optional prompt name to filter by
 * @param options - Command options
 * @returns Array of label information
 */
export function labelListCommand(
  promptName: string | undefined,
  options: { db?: string }
): LabelInfo[] {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath, { readonly: true });
  db.pragma('foreign_keys = ON');

  try {
    let query = `
      SELECT
        p.name as prompt_name,
        pl.label,
        pv.version_int,
        pv.id as version_id,
        pl.updated_at
      FROM prompt_labels pl
      JOIN prompts p ON p.id = pl.prompt_id
      JOIN prompt_versions pv ON pv.id = pl.prompt_version_id
    `;

    const params: string[] = [];

    if (promptName) {
      query += ' WHERE p.name = ?';
      params.push(promptName);
    }

    query += ' ORDER BY p.name, pl.label';

    const rows = db.prepare(query).all(...params) as Array<{
      prompt_name: string;
      label: string;
      version_int: number;
      version_id: string;
      updated_at: string;
    }>;

    return rows.map(row => ({
      promptName: row.prompt_name,
      label: row.label,
      versionInt: row.version_int,
      versionId: row.version_id,
      updatedAt: row.updated_at,
    }));
  } finally {
    db.close();
  }
}

/**
 * Sets a label to point to a specific version.
 *
 * @param promptName - The prompt name
 * @param label - The label to set
 * @param version - The version number to point to
 * @param options - Command options
 * @returns The updated label info
 */
export function labelSetCommand(
  promptName: string,
  label: string,
  version: number,
  options: LabelSetOptions
): LabelInfo {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  try {
    const queries = new PromptQueries(db);
    const prompt = queries.getByName(promptName);

    if (!prompt) {
      throw new Error(`Prompt "${promptName}" not found`);
    }

    // Check for protected labels
    if (!options.force) {
      const protectedLabels = getProtectedLabels(db);
      if (protectedLabels.includes(label)) {
        throw new Error(
          `Label "${label}" is protected. Use --force to override.`
        );
      }
    }

    // Find the version
    const versionRow = db.prepare(`
      SELECT id FROM prompt_versions
      WHERE prompt_id = ? AND version_int = ?
    `).get(prompt.id, version) as { id: string } | undefined;

    if (!versionRow) {
      throw new Error(`Version ${version} not found for prompt "${promptName}"`);
    }

    // Set the label
    queries.setLabel(prompt.id, label, versionRow.id);

    return {
      promptName,
      label,
      versionInt: version,
      versionId: versionRow.id,
      updatedAt: new Date().toISOString(),
    };
  } finally {
    db.close();
  }
}

/**
 * Removes a label from a prompt.
 *
 * @param promptName - The prompt name
 * @param label - The label to remove
 * @param options - Command options
 */
export function labelRemoveCommand(
  promptName: string,
  label: string,
  options: LabelSetOptions
): void {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  try {
    // Check for protected labels
    if (!options.force) {
      const protectedLabels = getProtectedLabels(db);
      if (protectedLabels.includes(label)) {
        throw new Error(
          `Label "${label}" is protected. Use --force to override.`
        );
      }
    }

    // Cannot remove 'latest' label
    if (label === 'latest') {
      throw new Error('Cannot remove the "latest" label');
    }

    const result = db.prepare(`
      DELETE FROM prompt_labels
      WHERE prompt_id = (SELECT id FROM prompts WHERE name = ?)
        AND label = ?
    `).run(promptName, label);

    if (result.changes === 0) {
      throw new Error(`Label "${label}" not found for prompt "${promptName}"`);
    }
  } finally {
    db.close();
  }
}

/**
 * Gets the list of protected labels from settings.
 */
function getProtectedLabels(db: Database.Database): string[] {
  const row = db.prepare(`
    SELECT value FROM settings WHERE key = 'protected_labels'
  `).get() as { value: string } | undefined;

  if (!row) {
    return ['production'];
  }

  try {
    return JSON.parse(row.value);
  } catch {
    return ['production'];
  }
}
