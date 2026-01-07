import * as vscode from 'vscode';
import {
  type Prompt,
  type PromptVersion,
  type PromptLabel,
  type PromptWithVersion,
  type Dataset,
  type EvalSpec,
  type EvalRun,
  type EvalItemResult,
} from '../types';
import type Database from 'better-sqlite3';
import { existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { createHash } from 'crypto';
import { PythonBridge } from './pythonBridge';
const createConnection = (opts: {dbPath: string}) => {
    const Database = require('better-sqlite3');
    return new Database(opts.dbPath);
};

// Embedded migration SQL to avoid path resolution issues in VS Code extension host
const INIT_MIGRATION_SQL = `
-- Prompts: stable identity
CREATE TABLE IF NOT EXISTS prompts (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    name TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('text', 'chat')),
    description TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Prompt Versions: immutable content snapshots
CREATE TABLE IF NOT EXISTS prompt_versions (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    prompt_id TEXT NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
    version_int INTEGER NOT NULL,
    content TEXT NOT NULL,
    config_json TEXT,
    format TEXT CHECK (format IN ('md', 'json')),
    content_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_by TEXT,
    UNIQUE(prompt_id, version_int)
);

CREATE INDEX IF NOT EXISTS idx_prompt_versions_prompt_version
    ON prompt_versions(prompt_id, version_int DESC);

-- Prompt Labels: movable pointers
CREATE TABLE IF NOT EXISTS prompt_labels (
    prompt_id TEXT NOT NULL REFERENCES prompts(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    prompt_version_id TEXT NOT NULL REFERENCES prompt_versions(id) ON DELETE CASCADE,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_by TEXT,
    PRIMARY KEY (prompt_id, label)
);

CREATE INDEX IF NOT EXISTS idx_prompt_labels_prompt_label
    ON prompt_labels(prompt_id, label);

-- Datasets
CREATE TABLE IF NOT EXISTS datasets (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    name TEXT UNIQUE NOT NULL,
    format TEXT NOT NULL DEFAULT 'jsonl' CHECK (format IN ('jsonl')),
    storage_kind TEXT NOT NULL CHECK (storage_kind IN ('path', 'blob')),
    path TEXT,
    blob BLOB,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Eval Specs
CREATE TABLE IF NOT EXISTS eval_specs (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    name TEXT UNIQUE NOT NULL,
    spec_yaml TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Eval Runs
CREATE TABLE IF NOT EXISTS eval_runs (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    eval_spec_id TEXT NOT NULL REFERENCES eval_specs(id) ON DELETE CASCADE,
    dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
    prompt_ref_type TEXT NOT NULL CHECK (prompt_ref_type IN ('label', 'version')),
    prompt_ref_value TEXT NOT NULL,
    model_config_json TEXT,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
    started_at TEXT,
    finished_at TEXT,
    summary_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Eval Item Results
CREATE TABLE IF NOT EXISTS eval_item_results (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    eval_run_id TEXT NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
    row_index INTEGER NOT NULL,
    input_json TEXT NOT NULL,
    output_json TEXT,
    expected_json TEXT,
    scores_json TEXT,
    error_text TEXT,
    UNIQUE(eval_run_id, row_index)
);

CREATE INDEX IF NOT EXISTS idx_eval_item_results_run_row
    ON eval_item_results(eval_run_id, row_index);

-- Runs (Observability)
CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    kind TEXT NOT NULL CHECK (kind IN ('app', 'eval', 'notebook')),
    prompt_name TEXT NOT NULL,
    prompt_version_id TEXT NOT NULL REFERENCES prompt_versions(id),
    label_used TEXT,
    input_json TEXT NOT NULL,
    output_json TEXT,
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    finished_at TEXT,
    latency_ms INTEGER,
    tokens_in INTEGER,
    tokens_out INTEGER,
    cost_usd REAL,
    status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'error')),
    error_text TEXT,
    metadata_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_runs_prompt_version_started
    ON runs(prompt_version_id, started_at DESC);

-- Settings (for extension/CLI config)
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- Initialize protected labels setting (only if not exists)
INSERT OR IGNORE INTO settings (key, value) VALUES ('protected_labels', '["production"]');
`;

// Migration to add new columns to existing databases (002_eval_metadata)
const MIGRATION_002_EVAL_METADATA = `
-- Add columns only if they don't exist (SQLite doesn't have ADD COLUMN IF NOT EXISTS)
-- We use a transaction and catch errors for columns that already exist
`;

function applyMigration002(db: Database.Database): void {
  // Check if migration is needed by looking for one of the new columns
  const tableInfo = db.prepare("PRAGMA table_info(eval_runs)").all() as Array<{ name: string }>;
  const hasPromptName = tableInfo.some(col => col.name === 'prompt_name');

  if (!hasPromptName) {
    // Apply migration for eval_runs
    db.exec(`ALTER TABLE eval_runs ADD COLUMN prompt_name TEXT;`);
    db.exec(`ALTER TABLE eval_runs ADD COLUMN prompt_version_id TEXT REFERENCES prompt_versions(id);`);
  }

  // Check eval_item_results
  const itemTableInfo = db.prepare("PRAGMA table_info(eval_item_results)").all() as Array<{ name: string }>;
  const hasUsageJson = itemTableInfo.some(col => col.name === 'usage_json');

  if (!hasUsageJson) {
    db.exec(`ALTER TABLE eval_item_results ADD COLUMN usage_json TEXT;`);
  }
}

function applyMigration003(db: Database.Database): void {
  // Check if migration is needed for run_metadata_json column
  const tableInfo = db.prepare("PRAGMA table_info(eval_runs)").all() as Array<{ name: string }>;
  const hasRunMetadata = tableInfo.some(col => col.name === 'run_metadata_json');

  if (!hasRunMetadata) {
    db.exec(`ALTER TABLE eval_runs ADD COLUMN run_metadata_json TEXT;`);
  }
}

export interface Run {
  id: string;
  kind: string;
  promptName: string;
  promptVersionId: string;
  labelUsed: string | null;
  inputJson: string;
  outputJson: string | null;
  startedAt: string;
  finishedAt: string | null;
  latencyMs: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  status: string;
  errorText: string | null;
  metadataJson: string | null;
}

export interface PromptLabelWithVersion extends PromptLabel {
  versionInt: number;
}

export class DatabaseService {
  private db: Database.Database | null = null;
  private dbPath: string | null = null;
  private pythonBridge: PythonBridge;

  private readonly _onDidChange = new vscode.EventEmitter<void>();
  readonly onDidChange = this._onDidChange.event;

  constructor() {
      this.pythonBridge = new PythonBridge();
  }


  get isConnected(): boolean {
    return this.db !== null;
  }

  get path(): string | null {
    return this.dbPath;
  }

  /**
   * Get the underlying database connection.
   * Used for operations that need direct DB access (e.g., RunQueries).
   */
  getDatabase(): Database.Database | null {
    return this.db;
  }

  async connect(dbPath: string): Promise<void> {
    if (!existsSync(dbPath)) {
      throw new Error(`Database not found at ${dbPath}`);
    }

    this.db = createConnection({ dbPath });
    this.dbPath = dbPath;
  }

  async reconnect(dbPath: string): Promise<void> {
    if (!existsSync(dbPath)) {
      throw new Error(`Database not found at ${dbPath}`);
    }

    const nextDb = createConnection({ dbPath });

    if (this.db) {
      this.db.close();
    }

    this.db = nextDb;
    this.dbPath = dbPath;
    this._onDidChange.fire();
  }

  async initialize(dbPath: string): Promise<void> {
    const dir = dirname(dbPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }

    this.db = createConnection({ dbPath });

    // Execute embedded migrations directly to avoid path resolution issues in VS Code extension host
    this.db.exec(INIT_MIGRATION_SQL);

    // Apply incremental migrations for existing databases
    applyMigration002(this.db);
    applyMigration003(this.db);

    this.dbPath = dbPath;
    this._onDidChange.fire();
  }

  disconnect(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.dbPath = null;
    }
  }

  // Prompt operations
  listPrompts(): Prompt[] {
    this.ensureConnected();
    return this.db!.prepare('SELECT * FROM prompts ORDER BY name').all() as Prompt[];
  }

  getPrompt(name: string): Prompt | undefined {
    this.ensureConnected();
    return this.db!.prepare('SELECT * FROM prompts WHERE name = ?').get(name) as Prompt | undefined;
  }

  getPromptVersions(promptId: string): PromptVersion[] {
    this.ensureConnected();
    const rows = this.db!.prepare(`
      SELECT id, prompt_id as promptId, version_int as versionInt, content, config_json as configJson,
             format, content_hash as contentHash, created_at as createdAt, created_by as createdBy
      FROM prompt_versions WHERE prompt_id = ? ORDER BY version_int DESC
    `).all(promptId) as PromptVersion[];
    return rows;
  }

  getPromptVersion(name: string, versionInt: number): PromptWithVersion | undefined {
    this.ensureConnected();
    const row = this.db!.prepare(`
      SELECT p.id, p.name, p.type, p.description, p.created_at as createdAt, p.updated_at as updatedAt,
             pv.id as versionId, pv.version_int as versionInt, pv.content, pv.config_json as configJson,
             pv.content_hash as contentHash, pv.created_at as versionCreatedAt
      FROM prompts p
      JOIN prompt_versions pv ON p.id = pv.prompt_id
      WHERE p.name = ? AND pv.version_int = ?
    `).get(name, versionInt) as PromptWithVersion | undefined;
    return row;
  }

  getPromptVersionById(versionId: string): PromptVersion | undefined {
    this.ensureConnected();
    const row = this.db!.prepare(`
      SELECT id, prompt_id as promptId, version_int as versionInt, content, config_json as configJson,
             format, content_hash as contentHash, created_at as createdAt, created_by as createdBy
      FROM prompt_versions WHERE id = ?
    `).get(versionId) as PromptVersion | undefined;
    return row;
  }

  getPromptByLabel(name: string, label: string): PromptWithVersion | undefined {
    this.ensureConnected();
    const row = this.db!.prepare(`
      SELECT p.id, p.name, p.type, p.description, p.created_at as createdAt, p.updated_at as updatedAt,
             pv.id as versionId, pv.version_int as versionInt, pv.content, pv.config_json as configJson,
             pv.content_hash as contentHash, pv.created_at as versionCreatedAt
      FROM prompts p
      JOIN prompt_labels pl ON p.id = pl.prompt_id
      JOIN prompt_versions pv ON pl.prompt_version_id = pv.id
      WHERE p.name = ? AND pl.label = ?
    `).get(name, label) as PromptWithVersion | undefined;
    return row;
  }

  getLatestPrompt(name: string): PromptWithVersion | undefined {
    this.ensureConnected();
    const row = this.db!.prepare(`
      SELECT p.id, p.name, p.type, p.description, p.created_at as createdAt, p.updated_at as updatedAt,
             pv.id as versionId, pv.version_int as versionInt, pv.content, pv.config_json as configJson,
             pv.content_hash as contentHash, pv.created_at as versionCreatedAt
      FROM prompts p
      JOIN prompt_versions pv ON p.id = pv.prompt_id
      WHERE p.name = ?
      ORDER BY pv.version_int DESC LIMIT 1
    `).get(name) as PromptWithVersion | undefined;
    return row;
  }

  getPromptLabels(promptId: string): PromptLabelWithVersion[] {
    this.ensureConnected();
    const rows = this.db!.prepare(`
      SELECT pl.prompt_id as promptId, pl.label, pl.prompt_version_id as promptVersionId,
             pl.updated_at as updatedAt, pl.updated_by as updatedBy, pv.version_int as versionInt
      FROM prompt_labels pl
      JOIN prompt_versions pv ON pl.prompt_version_id = pv.id
      WHERE pl.prompt_id = ?
    `).all(promptId) as PromptLabelWithVersion[];
    return rows;
  }

  createPrompt(name: string, type: 'text' | 'chat', description?: string, content?: string): string {
    this.ensureConnected();
    const initialContent = content ?? '';
    const contentHash = createHash('sha256').update(initialContent).digest('hex').slice(0, 16);
    
    // Insert Prompt
    this.db!.prepare('INSERT OR IGNORE INTO prompts (name, type, description) VALUES (?, ?, ?)').run(name, type, description);
    
    const prompt = this.getPrompt(name);
    if (!prompt) throw new Error('Failed to create prompt');

    // Insert Version
    this.db!.prepare(`
        INSERT INTO prompt_versions (prompt_id, version_int, content, format, content_hash)
        VALUES (?, 1, ?, 'md', ?)
    `).run(prompt.id, initialContent, contentHash);
    
    this._onDidChange.fire();
    return prompt.id;
  }

  createPromptVersion(promptId: string, content: string): string {
    this.ensureConnected();
    const contentHash = createHash('sha256').update(content).digest('hex').slice(0, 16);
    
    // Get max version
    const result = this.db!.prepare('SELECT MAX(version_int) as maxVer FROM prompt_versions WHERE prompt_id = ?').get(promptId) as {maxVer: number};
    const nextVer = (result.maxVer || 0) + 1;

    this.db!.prepare(`
        INSERT INTO prompt_versions (prompt_id, version_int, content, format, content_hash)
        VALUES (?, ?, ?, 'md', ?)
    `).run(promptId, nextVer, content, contentHash);

    const version = this.db!.prepare('SELECT id FROM prompt_versions WHERE prompt_id = ? AND version_int = ?').get(promptId, nextVer) as {id: string};

    this._onDidChange.fire();
    return version.id;
  }

  setLabel(promptId: string, label: string, versionId: string): void {
    this.ensureConnected();
    this.db!.prepare(`
        INSERT INTO prompt_labels (prompt_id, label, prompt_version_id, updated_at)
        VALUES (?, ?, ?, datetime('now'))
        ON CONFLICT(prompt_id, label) DO UPDATE SET
            prompt_version_id = excluded.prompt_version_id,
            updated_at = excluded.updated_at
    `).run(promptId, label, versionId);
    this._onDidChange.fire();
  }

  removeLabel(promptId: string, label: string): void {
    this.ensureConnected();
    this.db!.prepare(`
      DELETE FROM prompt_labels WHERE prompt_id = ? AND label = ?
    `).run(promptId, label);
    this._onDidChange.fire();
  }

  /**
   * Deletes a version. Handles 'latest' label reassignment automatically.
   * Returns info about what was deleted/changed.
   */
  deletePromptVersion(promptId: string, versionId: string): {
    deletedLabels: string[];
    latestReassignedTo?: number;
  } {
    this.ensureConnected();

    // Get version info first
    const version = this.getPromptVersionById(versionId);
    if (!version) {
      throw new Error('Version not found');
    }

    // Check if version has 'latest' label
    const labels = this.getPromptLabels(promptId);
    const hasLatest = labels.some(l => l.label === 'latest' && l.promptVersionId === versionId);

    let latestReassignedTo: number | undefined;

    if (hasLatest) {
      // Reassign 'latest' to next available version (prefer newer, then older)
      const nextVersion = this.db!.prepare(`
        SELECT id, version_int as versionInt FROM prompt_versions
        WHERE prompt_id = ? AND version_int > ? ORDER BY version_int ASC LIMIT 1
      `).get(promptId, version.versionInt) as { id: string; versionInt: number } | undefined;

      const prevVersion = this.db!.prepare(`
        SELECT id, version_int as versionInt FROM prompt_versions
        WHERE prompt_id = ? AND version_int < ? ORDER BY version_int DESC LIMIT 1
      `).get(promptId, version.versionInt) as { id: string; versionInt: number } | undefined;

      const newLatestVersion = nextVersion ?? prevVersion;

      if (!newLatestVersion) {
        throw new Error('Cannot delete: no other version to reassign "latest" label to');
      }

      // Reassign latest before deletion
      this.setLabel(promptId, 'latest', newLatestVersion.id);
      latestReassignedTo = newLatestVersion.versionInt;
    }

    // Get labels that will be deleted
    const deletedLabels = this.db!.prepare(`
      SELECT label FROM prompt_labels WHERE prompt_version_id = ?
    `).all(versionId) as Array<{ label: string }>;

    // Delete the version (cascades to labels)
    this.db!.prepare('DELETE FROM prompt_versions WHERE id = ?').run(versionId);

    this._onDidChange.fire();

    return {
      deletedLabels: deletedLabels.map(l => l.label).filter(l => l !== 'latest'),
      latestReassignedTo,
    };
  }

  /**
   * Checks if a version has runs referencing it
   */
  versionHasRuns(versionId: string): boolean {
    this.ensureConnected();
    const result = this.db!.prepare(`
      SELECT COUNT(*) as count FROM runs WHERE prompt_version_id = ?
    `).get(versionId) as { count: number };
    return result.count > 0;
  }

  // Archived versions management (visual archive, data preserved in DB)

  private getArchivedVersionIds(): Set<string> {
    this.ensureConnected();
    const row = this.db!.prepare(`
      SELECT value FROM settings WHERE key = 'archived_versions'
    `).get() as { value: string } | undefined;

    if (!row) return new Set();

    try {
      const ids = JSON.parse(row.value) as string[];
      return new Set(ids);
    } catch {
      return new Set();
    }
  }

  private saveArchivedVersionIds(ids: Set<string>): void {
    this.ensureConnected();
    const value = JSON.stringify([...ids]);
    this.db!.prepare(`
      INSERT OR REPLACE INTO settings (key, value) VALUES ('archived_versions', ?)
    `).run(value);
  }

  archiveVersion(versionId: string): void {
    const archived = this.getArchivedVersionIds();
    archived.add(versionId);
    this.saveArchivedVersionIds(archived);
    this._onDidChange.fire();
  }

  unarchiveVersion(versionId: string): void {
    const archived = this.getArchivedVersionIds();
    archived.delete(versionId);
    this.saveArchivedVersionIds(archived);
    this._onDidChange.fire();
  }

  isVersionArchived(versionId: string): boolean {
    return this.getArchivedVersionIds().has(versionId);
  }

  getActivePromptVersions(promptId: string): PromptVersion[] {
    const versions = this.getPromptVersions(promptId);
    const archived = this.getArchivedVersionIds();
    return versions.filter(v => !archived.has(v.id));
  }

  getArchivedPromptVersions(promptId: string): PromptVersion[] {
    const versions = this.getPromptVersions(promptId);
    const archived = this.getArchivedVersionIds();
    return versions.filter(v => archived.has(v.id));
  }

  // Dataset operations
  listDatasets(): Dataset[] {
    this.ensureConnected();
    const rows = this.db!.prepare(`
      SELECT id, name, format, storage_kind as storageKind, path, blob,
             created_at as createdAt, updated_at as updatedAt
      FROM datasets ORDER BY name
    `).all() as Dataset[];
    return rows;
  }

  getDataset(name: string): Dataset | undefined {
    this.ensureConnected();
    const row = this.db!.prepare(`
      SELECT id, name, format, storage_kind as storageKind, path, blob,
             created_at as createdAt, updated_at as updatedAt
      FROM datasets WHERE name = ?
    `).get(name) as Dataset | undefined;
    return row;
  }

  getDatasetById(id: string): Dataset | undefined {
    this.ensureConnected();
    const row = this.db!.prepare(`
      SELECT id, name, format, storage_kind as storageKind, path, blob,
             created_at as createdAt, updated_at as updatedAt
      FROM datasets WHERE id = ?
    `).get(id) as Dataset | undefined;
    return row;
  }

  createDataset(name: string, content: Buffer): string {
    this.ensureConnected();
    const result = this.db!.prepare(`
      INSERT INTO datasets (name, storage_kind, blob) VALUES (?, 'blob', ?)
    `).run(name, content);
    const row = this.db!.prepare('SELECT id FROM datasets WHERE rowid = ?').get(result.lastInsertRowid) as { id: string };
    this._onDidChange.fire();
    return row.id;
  }

  getDatasetByPath(path: string): Dataset | undefined {
    this.ensureConnected();
    const row = this.db!.prepare(`
      SELECT id, name, format, storage_kind as storageKind, path, blob,
             created_at as createdAt, updated_at as updatedAt
      FROM datasets WHERE path = ?
    `).get(path) as Dataset | undefined;
    return row;
  }

  createDatasetFromPath(name: string, filePath: string): string {
    this.ensureConnected();
    const result = this.db!.prepare(`
      INSERT INTO datasets (name, storage_kind, path) VALUES (?, 'path', ?)
    `).run(name, filePath);
    const row = this.db!.prepare('SELECT id FROM datasets WHERE rowid = ?').get(result.lastInsertRowid) as { id: string };
    this._onDidChange.fire();
    return row.id;
  }

  deleteDataset(id: string): boolean {
    this.ensureConnected();
    const result = this.db!.prepare('DELETE FROM datasets WHERE id = ?').run(id);
    if (result.changes > 0) {
      this._onDidChange.fire();
      return true;
    }
    return false;
  }

  updateDatasetBlob(id: string, blob: Buffer): boolean {
    this.ensureConnected();
    const result = this.db!.prepare(`
      UPDATE datasets SET blob = ?, updated_at = datetime('now') WHERE id = ?
    `).run(blob, id);
    if (result.changes > 0) {
      this._onDidChange.fire();
      return true;
    }
    return false;
  }

  touchDatasetTimestamp(id: string): void {
    this.ensureConnected();
    this.db!.prepare(`UPDATE datasets SET updated_at = datetime('now') WHERE id = ?`).run(id);
    this._onDidChange.fire();
  }

  // Eval operations
  listEvalSpecs(): EvalSpec[] {
    this.ensureConnected();
    const rows = this.db!.prepare(`
      SELECT id, name, spec_yaml as specYaml, created_at as createdAt, updated_at as updatedAt
      FROM eval_specs ORDER BY name
    `).all() as EvalSpec[];
    return rows;
  }

  getEvalSpec(name: string): EvalSpec | undefined {
    this.ensureConnected();
    const row = this.db!.prepare(`
      SELECT id, name, spec_yaml as specYaml, created_at as createdAt, updated_at as updatedAt
      FROM eval_specs WHERE name = ?
    `).get(name) as EvalSpec | undefined;
    return row;
  }

  getEvalSpecById(id: string): EvalSpec | undefined {
    this.ensureConnected();
    const row = this.db!.prepare(`
      SELECT id, name, spec_yaml as specYaml, created_at as createdAt, updated_at as updatedAt
      FROM eval_specs WHERE id = ?
    `).get(id) as EvalSpec | undefined;
    return row;
  }

  listEvalRuns(specId?: string): EvalRun[] {
    this.ensureConnected();
    const sql = specId
      ? `SELECT id, eval_spec_id as evalSpecId, dataset_id as datasetId,
                prompt_ref_type as promptRefType, prompt_ref_value as promptRefValue,
                model_config_json as modelConfigJson, status, started_at as startedAt,
                finished_at as finishedAt, summary_json as summaryJson, created_at as createdAt,
                prompt_name as promptName, prompt_version_id as promptVersionId, run_metadata_json as runMetadataJson
         FROM eval_runs WHERE eval_spec_id = ? ORDER BY created_at DESC`
      : `SELECT id, eval_spec_id as evalSpecId, dataset_id as datasetId,
                prompt_ref_type as promptRefType, prompt_ref_value as promptRefValue,
                model_config_json as modelConfigJson, status, started_at as startedAt,
                finished_at as finishedAt, summary_json as summaryJson, created_at as createdAt,
                prompt_name as promptName, prompt_version_id as promptVersionId, run_metadata_json as runMetadataJson
         FROM eval_runs ORDER BY created_at DESC`;

    const rows = specId
      ? this.db!.prepare(sql).all(specId) as EvalRun[]
      : this.db!.prepare(sql).all() as EvalRun[];
    return rows;
  }

  getEvalRun(id: string): EvalRun | undefined {
    this.ensureConnected();
    const row = this.db!.prepare(`
      SELECT id, eval_spec_id as evalSpecId, dataset_id as datasetId,
             prompt_ref_type as promptRefType, prompt_ref_value as promptRefValue,
             model_config_json as modelConfigJson, status, started_at as startedAt,
             finished_at as finishedAt, summary_json as summaryJson, created_at as createdAt,
             prompt_name as promptName, prompt_version_id as promptVersionId, run_metadata_json as runMetadataJson
      FROM eval_runs WHERE id = ?
    `).get(id) as EvalRun | undefined;
    return row;
  }

  getEvalResults(runId: string): EvalItemResult[] {
    this.ensureConnected();
    const rows = this.db!.prepare(`
      SELECT id, eval_run_id as evalRunId, row_index as rowIndex,
             input_json as inputJson, output_json as outputJson,
             expected_json as expectedJson, scores_json as scoresJson,
             error_text as errorText, usage_json as usageJson
      FROM eval_item_results WHERE eval_run_id = ? ORDER BY row_index
    `).all(runId) as EvalItemResult[];
    return rows;
  }

  getEvalResultsPaginated(
    runId: string,
    options: { page: number; pageSize: number; filter?: 'all' | 'pass' | 'fail' }
  ): { results: EvalItemResult[]; total: number } {
    this.ensureConnected();
    const { page, pageSize, filter } = options;
    const offset = page * pageSize;

    // Get total count
    const countRow = this.db!.prepare(`
      SELECT COUNT(*) as count FROM eval_item_results WHERE eval_run_id = ?
    `).get(runId) as { count: number };

    // Get paginated results
    const rows = this.db!.prepare(`
      SELECT id, eval_run_id as evalRunId, row_index as rowIndex,
             input_json as inputJson, output_json as outputJson,
             expected_json as expectedJson, scores_json as scoresJson,
             error_text as errorText, usage_json as usageJson
      FROM eval_item_results WHERE eval_run_id = ?
      ORDER BY row_index LIMIT ? OFFSET ?
    `).all(runId, pageSize, offset) as EvalItemResult[];

    return { results: rows, total: countRow.count };
  }

  getRowIndicesPaginated(
    runId: string,
    options: { page: number; pageSize: number }
  ): { rowIndices: number[]; total: number } {
    this.ensureConnected();
    const { page, pageSize } = options;
    const offset = page * pageSize;

    const countRow = this.db!.prepare(`
      SELECT COUNT(*) as count FROM eval_item_results WHERE eval_run_id = ?
    `).get(runId) as { count: number };

    const rows = this.db!.prepare(`
      SELECT row_index as rowIndex FROM eval_item_results
      WHERE eval_run_id = ? ORDER BY row_index LIMIT ? OFFSET ?
    `).all(runId, pageSize, offset) as Array<{ rowIndex: number }>;

    return { rowIndices: rows.map(r => r.rowIndex), total: countRow.count };
  }

  getResultsByRowIndices(runId: string, rowIndices: number[]): EvalItemResult[] {
    this.ensureConnected();
    if (rowIndices.length === 0) return [];

    const placeholders = rowIndices.map(() => '?').join(',');
    const rows = this.db!.prepare(`
      SELECT id, eval_run_id as evalRunId, row_index as rowIndex,
             input_json as inputJson, output_json as outputJson,
             expected_json as expectedJson, scores_json as scoresJson,
             error_text as errorText, usage_json as usageJson
      FROM eval_item_results WHERE eval_run_id = ? AND row_index IN (${placeholders})
      ORDER BY row_index
    `).all(runId, ...rowIndices) as EvalItemResult[];
    return rows;
  }

  createEvalSpec(name: string, specYaml: string): string {
    this.ensureConnected();
    const result = this.db!.prepare(`
      INSERT INTO eval_specs (name, spec_yaml) VALUES (?, ?)
    `).run(name, specYaml);
    const row = this.db!.prepare('SELECT id FROM eval_specs WHERE rowid = ?').get(result.lastInsertRowid) as { id: string };
    this._onDidChange.fire();
    return row.id;
  }

  updateEvalSpec(id: string, specYaml: string): void {
    this.ensureConnected();
    this.db!.prepare(`
      UPDATE eval_specs SET spec_yaml = ?, updated_at = datetime('now') WHERE id = ?
    `).run(specYaml, id);
    this._onDidChange.fire();
  }

  deleteEvalSpec(id: string): void {
    this.ensureConnected();
    this.db!.prepare('DELETE FROM eval_specs WHERE id = ?').run(id);
    this._onDidChange.fire();
  }

  deleteEvalRun(id: string): void {
    this.ensureConnected();
    this.db!.prepare('DELETE FROM eval_runs WHERE id = ?').run(id);
    this._onDidChange.fire();
  }

  // Run (observability) operations
  listRuns(limit = 100): Run[] {
    this.ensureConnected();
    const stmt = this.db!.prepare(`
      SELECT
        id,
        kind,
        prompt_name as promptName,
        prompt_version_id as promptVersionId,
        label_used as labelUsed,
        input_json as inputJson,
        output_json as outputJson,
        started_at as startedAt,
        finished_at as finishedAt,
        latency_ms as latencyMs,
        tokens_in as tokensIn,
        tokens_out as tokensOut,
        cost_usd as costUsd,
        status,
        error_text as errorText,
        metadata_json as metadataJson
      FROM runs
      ORDER BY started_at DESC
      LIMIT ?
    `);
    return stmt.all(limit) as Run[];
  }

  getRun(id: string): Run | undefined {
    this.ensureConnected();
    const stmt = this.db!.prepare(`
      SELECT
        id,
        kind,
        prompt_name as promptName,
        prompt_version_id as promptVersionId,
        label_used as labelUsed,
        input_json as inputJson,
        output_json as outputJson,
        started_at as startedAt,
        finished_at as finishedAt,
        latency_ms as latencyMs,
        tokens_in as tokensIn,
        tokens_out as tokensOut,
        cost_usd as costUsd,
        status,
        error_text as errorText,
        metadata_json as metadataJson
      FROM runs
      WHERE id = ?
    `);
    return stmt.get(id) as Run | undefined;
  }

  getRunsByPrompt(promptName: string, limit = 50): Run[] {
    this.ensureConnected();
    const stmt = this.db!.prepare(`
      SELECT
        id,
        kind,
        prompt_name as promptName,
        prompt_version_id as promptVersionId,
        label_used as labelUsed,
        input_json as inputJson,
        output_json as outputJson,
        started_at as startedAt,
        finished_at as finishedAt,
        latency_ms as latencyMs,
        tokens_in as tokensIn,
        tokens_out as tokensOut,
        cost_usd as costUsd,
        status,
        error_text as errorText,
        metadata_json as metadataJson
      FROM runs
      WHERE prompt_name = ?
      ORDER BY started_at DESC
      LIMIT ?
    `);
    return stmt.all(promptName, limit) as Run[];
  }

  // Stats
  getStats(): {
    prompts: number;
    versions: number;
    labels: number;
    datasets: number;
    evalSpecs: number;
    evalRuns: number;
    runs: number;
  } {
    this.ensureConnected();

    const promptCount = (this.db!.prepare('SELECT COUNT(*) as count FROM prompts').get() as { count: number }).count;
    const versionCount = (this.db!.prepare('SELECT COUNT(*) as count FROM prompt_versions').get() as { count: number }).count;
    const labelCount = (this.db!.prepare('SELECT COUNT(*) as count FROM prompt_labels').get() as { count: number }).count;
    const datasetCount = (this.db!.prepare('SELECT COUNT(*) as count FROM datasets').get() as { count: number }).count;
    const evalSpecCount = (this.db!.prepare('SELECT COUNT(*) as count FROM eval_specs').get() as { count: number }).count;
    const evalRunCount = (this.db!.prepare('SELECT COUNT(*) as count FROM eval_runs').get() as { count: number }).count;
    const runCount = (this.db!.prepare('SELECT COUNT(*) as count FROM runs').get() as { count: number }).count;

    return {
      prompts: promptCount,
      versions: versionCount,
      labels: labelCount,
      datasets: datasetCount,
      evalSpecs: evalSpecCount,
      evalRuns: evalRunCount,
      runs: runCount,
    };
  }

  getDetailedStats(): {
    totalRuns: number;
    totalPrompts: number;
    successRate: number;
    dailyRuns: { date: string; count: number; errors: number }[];
  } {
    this.ensureConnected();

    const stats = this.getStats();

    // Success rate
    const successResult = this.db!.prepare(`
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN status = 'ok' THEN 1 ELSE 0 END) as ok_count
      FROM runs
    `).get() as { total: number; ok_count: number };

    const successRate = successResult.total > 0 ? successResult.ok_count / successResult.total : 0;

    // Daily runs (last 7 days)
    const dailyResult = this.db!.prepare(`
      SELECT 
        date(started_at) as date,
        COUNT(*) as count,
        SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as errors
      FROM runs
      WHERE started_at >= date('now', '-7 days')
      GROUP BY date(started_at)
      ORDER BY date(started_at) ASC
    `).all() as { date: string; count: number; errors: number }[];

    return {
      totalRuns: stats.runs,
      totalPrompts: stats.prompts,
      successRate,
      dailyRuns: dailyResult
    };
  }

  private ensureConnected(): void {
    if (!this.db) {
      throw new Error('Database not connected. Run "PromptOps: Initialize Database" first.');
    }
  }
}
