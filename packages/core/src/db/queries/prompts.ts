import Database from 'better-sqlite3';
import { generateId } from '../connection.js';
import type { PromptType } from '../../prompt/types.js';

export interface Prompt {
  id: string;
  name: string;
  type: PromptType;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PromptVersion {
  id: string;
  promptId: string;
  versionInt: number;
  content: string;
  configJson: string | null;
  format: 'md' | 'json' | null;
  contentHash: string;
  createdAt: string;
  createdBy: string | null;
}

export interface PromptLabel {
  promptId: string;
  label: string;
  promptVersionId: string;
  updatedAt: string;
  updatedBy: string | null;
}

export interface PromptWithVersion extends Prompt {
  versionId: string;
  versionInt: number;
  content: string;
  configJson: string | null;
  format: 'md' | 'json' | null;
  contentHash: string;
}

export class PromptQueries {
  constructor(private db: Database.Database) {}

  /**
   * Creates a new prompt with its first version
   */
  createPrompt(params: {
    name: string;
    type: PromptType;
    description?: string;
    content: string;
    configJson?: string;
    format?: 'md' | 'json';
    contentHash: string;
    createdBy?: string;
  }): { promptId: string; versionId: string } {
    const promptId = generateId();
    const versionId = generateId();

    this.db.transaction(() => {
      // Create prompt
      this.db.prepare(`
        INSERT INTO prompts (id, name, type, description)
        VALUES (?, ?, ?, ?)
      `).run(promptId, params.name, params.type, params.description ?? null);

      // Create first version
      this.db.prepare(`
        INSERT INTO prompt_versions (id, prompt_id, version_int, content, config_json, format, content_hash, created_by)
        VALUES (?, ?, 1, ?, ?, ?, ?, ?)
      `).run(
        versionId,
        promptId,
        params.content,
        params.configJson ?? null,
        params.format ?? null,
        params.contentHash,
        params.createdBy ?? null
      );

      // Create 'latest' label pointing to first version
      this.db.prepare(`
        INSERT INTO prompt_labels (prompt_id, label, prompt_version_id)
        VALUES (?, 'latest', ?)
      `).run(promptId, versionId);
    })();

    return { promptId, versionId };
  }

  /**
   * Creates a new version of an existing prompt
   */
  createVersion(params: {
    promptId: string;
    content: string;
    configJson?: string;
    format?: 'md' | 'json';
    contentHash: string;
    createdBy?: string;
  }): string {
    const versionId = generateId();

    this.db.transaction(() => {
      // Get next version number
      const maxVersion = this.db.prepare(`
        SELECT MAX(version_int) as max_version FROM prompt_versions WHERE prompt_id = ?
      `).get(params.promptId) as { max_version: number | null };

      const nextVersion = (maxVersion?.max_version ?? 0) + 1;

      // Create new version
      this.db.prepare(`
        INSERT INTO prompt_versions (id, prompt_id, version_int, content, config_json, format, content_hash, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        versionId,
        params.promptId,
        nextVersion,
        params.content,
        params.configJson ?? null,
        params.format ?? null,
        params.contentHash,
        params.createdBy ?? null
      );

      // Update 'latest' label
      this.db.prepare(`
        INSERT OR REPLACE INTO prompt_labels (prompt_id, label, prompt_version_id, updated_at)
        VALUES (?, 'latest', ?, datetime('now'))
      `).run(params.promptId, versionId);

      // Update prompt's updated_at
      this.db.prepare(`
        UPDATE prompts SET updated_at = datetime('now') WHERE id = ?
      `).run(params.promptId);
    })();

    return versionId;
  }

  /**
   * Gets a prompt by name
   */
  getByName(name: string): Prompt | null {
    const row = this.db.prepare(`
      SELECT id, name, type, description, created_at, updated_at
      FROM prompts WHERE name = ?
    `).get(name) as any;

    if (!row) return null;

    return {
      id: row.id,
      name: row.name,
      type: row.type,
      description: row.description,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Gets a prompt with a specific version
   */
  getVersion(promptName: string, versionInt: number): PromptWithVersion | null {
    const row = this.db.prepare(`
      SELECT p.id, p.name, p.type, p.description, p.created_at, p.updated_at,
             pv.id as version_id, pv.version_int, pv.content, pv.config_json,
             pv.format, pv.content_hash
      FROM prompts p
      JOIN prompt_versions pv ON p.id = pv.prompt_id
      WHERE p.name = ? AND pv.version_int = ?
    `).get(promptName, versionInt) as any;

    if (!row) return null;

    return {
      id: row.id,
      name: row.name,
      type: row.type,
      description: row.description,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      versionId: row.version_id,
      versionInt: row.version_int,
      content: row.content,
      configJson: row.config_json,
      format: row.format,
      contentHash: row.content_hash,
    };
  }

  /**
   * Gets a prompt by label
   */
  getByLabel(promptName: string, label: string): PromptWithVersion | null {
    const row = this.db.prepare(`
      SELECT p.id, p.name, p.type, p.description, p.created_at, p.updated_at,
             pv.id as version_id, pv.version_int, pv.content, pv.config_json,
             pv.format, pv.content_hash
      FROM prompts p
      JOIN prompt_labels pl ON p.id = pl.prompt_id
      JOIN prompt_versions pv ON pl.prompt_version_id = pv.id
      WHERE p.name = ? AND pl.label = ?
    `).get(promptName, label) as any;

    if (!row) return null;

    return {
      id: row.id,
      name: row.name,
      type: row.type,
      description: row.description,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      versionId: row.version_id,
      versionInt: row.version_int,
      content: row.content,
      configJson: row.config_json,
      format: row.format,
      contentHash: row.content_hash,
    };
  }

  /**
   * Gets the latest version of a prompt
   */
  getLatest(promptName: string): PromptWithVersion | null {
    return this.getByLabel(promptName, 'latest');
  }

  /**
   * Sets a label to point to a specific version
   */
  setLabel(promptId: string, label: string, versionId: string, updatedBy?: string): void {
    this.db.prepare(`
      INSERT OR REPLACE INTO prompt_labels (prompt_id, label, prompt_version_id, updated_at, updated_by)
      VALUES (?, ?, ?, datetime('now'), ?)
    `).run(promptId, label, versionId, updatedBy ?? null);
  }

  /**
   * Gets all labels for a prompt
   */
  getLabels(promptId: string): PromptLabel[] {
    const rows = this.db.prepare(`
      SELECT prompt_id, label, prompt_version_id, updated_at, updated_by
      FROM prompt_labels WHERE prompt_id = ?
    `).all(promptId) as any[];

    return rows.map(row => ({
      promptId: row.prompt_id,
      label: row.label,
      promptVersionId: row.prompt_version_id,
      updatedAt: row.updated_at,
      updatedBy: row.updated_by,
    }));
  }

  /**
   * Lists all prompts
   */
  list(): Prompt[] {
    const rows = this.db.prepare(`
      SELECT id, name, type, description, created_at, updated_at
      FROM prompts ORDER BY name
    `).all() as any[];

    return rows.map(row => ({
      id: row.id,
      name: row.name,
      type: row.type,
      description: row.description,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  /**
   * Lists all versions of a prompt
   */
  listVersions(promptId: string): PromptVersion[] {
    const rows = this.db.prepare(`
      SELECT id, prompt_id, version_int, content, config_json, format, content_hash, created_at, created_by
      FROM prompt_versions WHERE prompt_id = ? ORDER BY version_int DESC
    `).all(promptId) as any[];

    return rows.map(row => ({
      id: row.id,
      promptId: row.prompt_id,
      versionInt: row.version_int,
      content: row.content,
      configJson: row.config_json,
      format: row.format,
      contentHash: row.content_hash,
      createdAt: row.created_at,
      createdBy: row.created_by,
    }));
  }

  /**
   * Checks if a version with the same content hash already exists
   */
  findByContentHash(promptId: string, contentHash: string): PromptVersion | null {
    const row = this.db.prepare(`
      SELECT id, prompt_id, version_int, content, config_json, format, content_hash, created_at, created_by
      FROM prompt_versions WHERE prompt_id = ? AND content_hash = ?
    `).get(promptId, contentHash) as any;

    if (!row) return null;

    return {
      id: row.id,
      promptId: row.prompt_id,
      versionInt: row.version_int,
      content: row.content,
      configJson: row.config_json,
      format: row.format,
      contentHash: row.content_hash,
      createdAt: row.created_at,
      createdBy: row.created_by,
    };
  }

  /**
   * Gets a version by ID
   */
  getVersionById(versionId: string): PromptVersion | null {
    const row = this.db.prepare(`
      SELECT id, prompt_id, version_int, content, config_json, format, content_hash, created_at, created_by
      FROM prompt_versions WHERE id = ?
    `).get(versionId) as any;

    if (!row) return null;

    return {
      id: row.id,
      promptId: row.prompt_id,
      versionInt: row.version_int,
      content: row.content,
      configJson: row.config_json,
      format: row.format,
      contentHash: row.content_hash,
      createdAt: row.created_at,
      createdBy: row.created_by,
    };
  }

  /**
   * Checks if a version has any runs referencing it
   */
  hasRuns(versionId: string): boolean {
    const result = this.db.prepare(`
      SELECT COUNT(*) as count FROM runs WHERE prompt_version_id = ?
    `).get(versionId) as { count: number };
    return result.count > 0;
  }

  /**
   * Deletes a version. Returns labels that were pointing to this version.
   * Throws if:
   * - Version has runs referencing it
   * - Version is the only version of the prompt
   *
   * Note: Labels pointing to this version will be auto-deleted via CASCADE.
   * If this version has 'latest' label, caller should reassign it first.
   */
  deleteVersion(versionId: string): { deletedLabels: string[] } {
    const version = this.getVersionById(versionId);
    if (!version) {
      throw new Error('Version not found');
    }

    // Check for runs
    if (this.hasRuns(versionId)) {
      throw new Error('Cannot delete version: it has runs referencing it');
    }

    // Check if it's the only version
    const versionCount = this.db.prepare(`
      SELECT COUNT(*) as count FROM prompt_versions WHERE prompt_id = ?
    `).get(version.promptId) as { count: number };

    if (versionCount.count <= 1) {
      throw new Error('Cannot delete the only version of a prompt');
    }

    // Get labels that will be deleted
    const labels = this.db.prepare(`
      SELECT label FROM prompt_labels WHERE prompt_version_id = ?
    `).all(versionId) as { label: string }[];

    const deletedLabels = labels.map(l => l.label);

    // Delete the version (labels cascade)
    this.db.prepare(`
      DELETE FROM prompt_versions WHERE id = ?
    `).run(versionId);

    return { deletedLabels };
  }

  /**
   * Gets the previous version (by version_int) before the given version
   */
  getPreviousVersion(promptId: string, currentVersionInt: number): PromptVersion | null {
    const row = this.db.prepare(`
      SELECT id, prompt_id, version_int, content, config_json, format, content_hash, created_at, created_by
      FROM prompt_versions
      WHERE prompt_id = ? AND version_int < ?
      ORDER BY version_int DESC
      LIMIT 1
    `).get(promptId, currentVersionInt) as any;

    if (!row) return null;

    return {
      id: row.id,
      promptId: row.prompt_id,
      versionInt: row.version_int,
      content: row.content,
      configJson: row.config_json,
      format: row.format,
      contentHash: row.content_hash,
      createdAt: row.created_at,
      createdBy: row.created_by,
    };
  }

  /**
   * Gets the next version (by version_int) after the given version
   */
  getNextVersion(promptId: string, currentVersionInt: number): PromptVersion | null {
    const row = this.db.prepare(`
      SELECT id, prompt_id, version_int, content, config_json, format, content_hash, created_at, created_by
      FROM prompt_versions
      WHERE prompt_id = ? AND version_int > ?
      ORDER BY version_int ASC
      LIMIT 1
    `).get(promptId, currentVersionInt) as any;

    if (!row) return null;

    return {
      id: row.id,
      promptId: row.prompt_id,
      versionInt: row.version_int,
      content: row.content,
      configJson: row.config_json,
      format: row.format,
      contentHash: row.content_hash,
      createdAt: row.created_at,
      createdBy: row.created_by,
    };
  }
}
