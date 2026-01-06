import { readFileSync, existsSync } from 'fs';
import { basename, resolve as resolvePath } from 'path';
import Database from 'better-sqlite3';
import { DatasetQueries } from '@local-promptops/core';
import { resolveDbPath } from './init.js';

export interface DatasetImportOptions {
  db: string;
  verbose?: boolean;
  name?: string;
}

export interface DatasetImportResult {
  id: string;
  name: string;
  rowCount: number;
  action: 'created' | 'updated';
}

export interface DatasetListItem {
  id: string;
  name: string;
  storageKind: string;
  rowCount: number;
  createdAt: string;
}

export function datasetImportCommand(
  file: string,
  options: DatasetImportOptions
): DatasetImportResult {
  const dbPath = resolveDbPath({ db: options.db });
  const db = new Database(dbPath);
  const datasetQueries = new DatasetQueries(db);

  // Resolve to absolute path so media refs can be resolved relative to the dataset file
  const absolutePath = resolvePath(file);

  if (!existsSync(absolutePath)) {
    throw new Error(`Dataset file not found: ${file}`);
  }

  // Read file content
  const content = readFileSync(absolutePath, 'utf8');
  const lines = content.split('\n').filter(l => l.trim());

  // Validate JSONL format
  let validRows = 0;
  for (const line of lines) {
    try {
      const row = JSON.parse(line);
      if (typeof row === 'object' && row !== null && 'input' in row) {
        validRows++;
      }
    } catch {
      // Skip invalid lines
    }
  }

  if (validRows === 0) {
    throw new Error('No valid dataset rows found. Each row must be JSON with an "input" field.');
  }

  // Derive name from filename if not provided
  const name = options.name || basename(file, '.jsonl').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // Check if dataset exists
  const existing = datasetQueries.getByName(name);

  if (existing) {
    // Update existing dataset to point to the file path (path storage)
    datasetQueries.updateToPath(existing.id, absolutePath);
    db.close();
    return {
      id: existing.id,
      name,
      rowCount: validRows,
      action: 'updated',
    };
  }

  // Create new dataset (path storage so media refs stay relative)
  const id = datasetQueries.create({
    name,
    storageKind: 'path',
    path: absolutePath,
  });

  db.close();
  return {
    id,
    name,
    rowCount: validRows,
    action: 'created',
  };
}

export function datasetListCommand(options: { db: string }): DatasetListItem[] {
  const dbPath = resolveDbPath({ db: options.db });
  const db = new Database(dbPath);
  const datasetQueries = new DatasetQueries(db);

  const datasets = datasetQueries.list();

  const result = datasets.map(d => {
    let rowCount = 0;
    if (d.blob) {
      const content = d.blob.toString('utf8');
      rowCount = content.split('\n').filter(l => l.trim()).length;
    }

    return {
      id: d.id,
      name: d.name,
      storageKind: d.storageKind,
      rowCount,
      createdAt: d.createdAt,
    };
  });

  db.close();
  return result;
}
