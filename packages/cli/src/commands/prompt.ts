import { existsSync, readFileSync, writeFileSync } from 'fs';
import Database from 'better-sqlite3';
import {
  PromptQueries,
  parsePromptFile,
  serializePromptFile,
} from '@local-promptops/core';
import type {
  PromptListOptions,
  PromptImportOptions,
  PromptExportOptions,
} from '../types.js';
import { resolveDbPath } from './init.js';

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

/**
 * Checks if a label is protected and throws if force is not set.
 */
function checkProtectedLabel(
  db: Database.Database,
  label: string,
  force: boolean | undefined
): void {
  if (!force) {
    const protectedLabels = getProtectedLabels(db);
    if (protectedLabels.includes(label)) {
      throw new Error(
        `Label "${label}" is protected. Use --force to override.`
      );
    }
  }
}

export interface PromptListItem {
  name: string;
  type: 'text' | 'chat';
  description: string | null;
  latestVersion: number;
  labels: string[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Lists all prompts in the database.
 *
 * @param options - Command options
 * @returns Array of prompt summaries
 */
export function promptListCommand(options: PromptListOptions): PromptListItem[] {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath, { readonly: true });
  db.pragma('foreign_keys = ON');

  try {
    const rows = db.prepare(`
      SELECT
        p.name,
        p.type,
        p.description,
        p.created_at,
        p.updated_at,
        (SELECT MAX(version_int) FROM prompt_versions WHERE prompt_id = p.id) as latest_version,
        (SELECT GROUP_CONCAT(pl.label, ', ')
         FROM prompt_labels pl
         WHERE pl.prompt_id = p.id) as labels
      FROM prompts p
      ORDER BY p.name
    `).all() as Array<{
      name: string;
      type: 'text' | 'chat';
      description: string | null;
      created_at: string;
      updated_at: string;
      latest_version: number | null;
      labels: string | null;
    }>;

    return rows.map(row => ({
      name: row.name,
      type: row.type,
      description: row.description,
      latestVersion: row.latest_version ?? 0,
      labels: row.labels ? row.labels.split(', ') : [],
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  } finally {
    db.close();
  }
}

/**
 * Imports a prompt from a file.
 *
 * @param filePath - Path to the prompt file
 * @param options - Command options
 * @returns The created prompt info
 */
export function promptImportCommand(
  filePath: string,
  options: PromptImportOptions
): { promptId: string; versionId: string; versionInt: number; isNew: boolean } {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  if (!existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  const fileContent = readFileSync(filePath, 'utf8');
  const parsed = parsePromptFile(fileContent);

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  try {
    const queries = new PromptQueries(db);

    // Check if prompt exists
    const existing = queries.getByName(parsed.config.name);

    let promptId: string;
    let versionId: string;
    let versionInt: number;
    let isNew: boolean;

    if (existing) {
      // Check for duplicate content
      const duplicate = queries.findByContentHash(existing.id, parsed.contentHash);
      if (duplicate) {
        // Content already exists, just update label if specified
        if (options.label) {
          checkProtectedLabel(db, options.label, options.force);
          queries.setLabel(existing.id, options.label, duplicate.id);
        }
        return {
          promptId: existing.id,
          versionId: duplicate.id,
          versionInt: duplicate.versionInt,
          isNew: false,
        };
      }

      // Create new version
      versionId = queries.createVersion({
        promptId: existing.id,
        content: parsed.content,
        contentHash: parsed.contentHash,
        configJson: JSON.stringify(parsed.config),
      });

      // Get the version number by querying the database directly
      const versionRow = db.prepare(`
        SELECT version_int FROM prompt_versions WHERE id = ?
      `).get(versionId) as { version_int: number };
      versionInt = versionRow.version_int;
      promptId = existing.id;
      isNew = false;

      // Update label if specified
      if (options.label) {
        checkProtectedLabel(db, options.label, options.force);
        queries.setLabel(existing.id, options.label, versionId);
      }
    } else {
      // Create new prompt
      const result = queries.createPrompt({
        name: parsed.config.name,
        type: parsed.config.type,
        content: parsed.content,
        contentHash: parsed.contentHash,
        configJson: JSON.stringify(parsed.config),
        description: parsed.config.description,
      });

      promptId = result.promptId;
      versionId = result.versionId;
      versionInt = 1;
      isNew = true;

      // Set label if specified (defaults to 'latest' which is auto-set)
      if (options.label && options.label !== 'latest') {
        checkProtectedLabel(db, options.label, options.force);
        queries.setLabel(promptId, options.label, versionId);
      }
    }

    return { promptId, versionId, versionInt, isNew };
  } finally {
    db.close();
  }
}

/**
 * Exports a prompt to a file or stdout.
 *
 * @param name - Prompt name
 * @param options - Command options
 * @returns The serialized prompt content
 */
export function promptExportCommand(
  name: string,
  options: PromptExportOptions
): string {
  const dbPath = resolveDbPath(options);

  if (!existsSync(dbPath)) {
    throw new Error(`Database not found at ${dbPath}. Run 'promptops init' first.`);
  }

  const db = new Database(dbPath, { readonly: true });
  db.pragma('foreign_keys = ON');

  try {
    const queries = new PromptQueries(db);
    const prompt = queries.getByName(name);

    if (!prompt) {
      throw new Error(`Prompt "${name}" not found`);
    }

    interface VersionData {
      content: string;
      configJson: string | null;
    }

    let version: VersionData | undefined;

    if (options.version !== undefined) {
      // Get specific version
      version = db.prepare(`
        SELECT content, config_json as configJson
        FROM prompt_versions
        WHERE prompt_id = ? AND version_int = ?
      `).get(prompt.id, options.version) as VersionData | undefined;

      if (!version) {
        throw new Error(`Version ${options.version} not found for prompt "${name}"`);
      }
    } else if (options.label) {
      // Get by label
      version = db.prepare(`
        SELECT pv.content, pv.config_json as configJson
        FROM prompt_labels pl
        JOIN prompt_versions pv ON pv.id = pl.prompt_version_id
        WHERE pl.prompt_id = ? AND pl.label = ?
      `).get(prompt.id, options.label) as VersionData | undefined;

      if (!version) {
        throw new Error(`Label "${options.label}" not found for prompt "${name}"`);
      }
    } else {
      // Get latest version
      version = db.prepare(`
        SELECT content, config_json as configJson
        FROM prompt_versions
        WHERE prompt_id = ?
        ORDER BY version_int DESC
        LIMIT 1
      `).get(prompt.id) as VersionData | undefined;

      if (!version) {
        throw new Error(`No versions found for prompt "${name}"`);
      }
    }

    // Serialize the prompt
    const config = version.configJson ? JSON.parse(version.configJson) : { name: prompt.name, type: prompt.type };
    const content = serializePromptFile(config, version.content);

    // Write to file or return
    if (options.output) {
      writeFileSync(options.output, content, 'utf8');
    }

    return content;
  } finally {
    db.close();
  }
}
