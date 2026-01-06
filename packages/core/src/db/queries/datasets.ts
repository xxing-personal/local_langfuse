import Database from 'better-sqlite3';
import { generateId } from '../connection.js';

export interface Dataset {
  id: string;
  name: string;
  format: 'jsonl';
  storageKind: 'path' | 'blob';
  path: string | null;
  blob: Buffer | null;
  createdAt: string;
  updatedAt: string;
}

// DatasetRow is now exported from '../../jsonl/index.js' as the canonical type

export interface CreateDatasetParams {
  name: string;
  storageKind: 'path' | 'blob';
  path?: string;
  blob?: Buffer;
}

export class DatasetQueries {
  constructor(private db: Database.Database) {}

  /**
   * Creates a new dataset.
   */
  create(params: CreateDatasetParams): string {
    const id = generateId();

    this.db.prepare(`
      INSERT INTO datasets (id, name, storage_kind, path, blob)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      id,
      params.name,
      params.storageKind,
      params.path ?? null,
      params.blob ?? null
    );

    return id;
  }

  /**
   * Gets a dataset by name.
   */
  getByName(name: string): Dataset | null {
    const row = this.db.prepare(`
      SELECT id, name, format, storage_kind, path, blob, created_at, updated_at
      FROM datasets WHERE name = ?
    `).get(name) as {
      id: string;
      name: string;
      format: 'jsonl';
      storage_kind: 'path' | 'blob';
      path: string | null;
      blob: Buffer | null;
      created_at: string;
      updated_at: string;
    } | undefined;

    if (!row) return null;

    return {
      id: row.id,
      name: row.name,
      format: row.format,
      storageKind: row.storage_kind,
      path: row.path,
      blob: row.blob,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Gets a dataset by ID.
   */
  getById(id: string): Dataset | null {
    const row = this.db.prepare(`
      SELECT id, name, format, storage_kind, path, blob, created_at, updated_at
      FROM datasets WHERE id = ?
    `).get(id) as {
      id: string;
      name: string;
      format: 'jsonl';
      storage_kind: 'path' | 'blob';
      path: string | null;
      blob: Buffer | null;
      created_at: string;
      updated_at: string;
    } | undefined;

    if (!row) return null;

    return {
      id: row.id,
      name: row.name,
      format: row.format,
      storageKind: row.storage_kind,
      path: row.path,
      blob: row.blob,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Lists all datasets.
   */
  list(): Dataset[] {
    const rows = this.db.prepare(`
      SELECT id, name, format, storage_kind, path, blob, created_at, updated_at
      FROM datasets ORDER BY name
    `).all() as Array<{
      id: string;
      name: string;
      format: 'jsonl';
      storage_kind: 'path' | 'blob';
      path: string | null;
      blob: Buffer | null;
      created_at: string;
      updated_at: string;
    }>;

    return rows.map(row => ({
      id: row.id,
      name: row.name,
      format: row.format,
      storageKind: row.storage_kind,
      path: row.path,
      blob: row.blob,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  /**
   * Updates a dataset's content.
   */
  updateContent(id: string, content: { path?: string; blob?: Buffer }): void {
    this.db.prepare(`
      UPDATE datasets
      SET path = COALESCE(?, path),
          blob = COALESCE(?, blob),
          updated_at = datetime('now')
      WHERE id = ?
    `).run(content.path ?? null, content.blob ?? null, id);
  }

  /**
   * Converts an existing dataset to path storage and updates the file path.
   */
  updateToPath(id: string, filePath: string): void {
    this.db.prepare(`
      UPDATE datasets
      SET storage_kind = 'path',
          path = ?,
          blob = NULL,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(filePath, id);
  }

  /**
   * Updates a blob dataset's content.
   * Only works for blob-storage datasets. Path datasets are read-only.
   */
  updateBlob(id: string, blob: Buffer): boolean {
    const result = this.db.prepare(`
      UPDATE datasets
      SET blob = ?,
          updated_at = datetime('now')
      WHERE id = ? AND storage_kind = 'blob'
    `).run(blob, id);
    return result.changes > 0;
  }

  /**
   * Gets a dataset by file path.
   */
  getByPath(path: string): Dataset | null {
    const row = this.db.prepare(`
      SELECT id, name, format, storage_kind, path, blob, created_at, updated_at
      FROM datasets WHERE path = ?
    `).get(path) as {
      id: string;
      name: string;
      format: 'jsonl';
      storage_kind: 'path' | 'blob';
      path: string | null;
      blob: Buffer | null;
      created_at: string;
      updated_at: string;
    } | undefined;

    if (!row) return null;

    return {
      id: row.id,
      name: row.name,
      format: row.format,
      storageKind: row.storage_kind,
      path: row.path,
      blob: row.blob,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Updates the updated_at timestamp (for mtime sync).
   */
  touchUpdatedAt(id: string): void {
    this.db.prepare(`
      UPDATE datasets SET updated_at = datetime('now') WHERE id = ?
    `).run(id);
  }

  /**
   * Deletes a dataset.
   */
  delete(id: string): boolean {
    const result = this.db.prepare('DELETE FROM datasets WHERE id = ?').run(id);
    return result.changes > 0;
  }
}
