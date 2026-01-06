import * as vscode from 'vscode';
import * as path from 'path';
import { DatabaseService } from './database.js';
import { validateDatasetRow } from '@local-promptops/core';

export class DatasetDiscoveryService implements vscode.Disposable {
  private watcher: vscode.FileSystemWatcher | undefined;
  private debounceTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly dbService: DatabaseService,
    private readonly outputChannel: vscode.OutputChannel
  ) {}

  async activate(): Promise<void> {
    // Guard against uninitialized DB
    if (!this.dbService.isConnected) {
      this.outputChannel.appendLine('Dataset discovery: DB not connected, skipping initial scan');
      return;
    }

    await this.scanWorkspace();

    this.watcher = vscode.workspace.createFileSystemWatcher('**/*.jsonl');
    this.watcher.onDidCreate(uri => this.debouncedSync(uri));
    // Note: We don't sync on file change for blob datasets - user edits in UI
    this.watcher.onDidDelete(uri => this.handleDelete(uri));
  }

  private debouncedSync(uri: vscode.Uri): void {
    const key = uri.fsPath;
    const existing = this.debounceTimers.get(key);
    if (existing) clearTimeout(existing);
    this.debounceTimers.set(key, setTimeout(() => {
      this.debounceTimers.delete(key);
      this.syncFile(uri);
    }, 500));
  }

  private async scanWorkspace(): Promise<void> {
    const files = await vscode.workspace.findFiles('**/*.jsonl', '{**/node_modules/**,**/.git/**}');
    let discovered = 0;

    for (const file of files) {
      if (await this.syncFile(file)) discovered++;
    }

    if (discovered > 0) {
      this.outputChannel.appendLine(`Discovered ${discovered} dataset(s)`);
    }
  }

  private async syncFile(uri: vscode.Uri): Promise<boolean> {
    // Guard against uninitialized DB
    if (!this.dbService.isConnected) return false;

    const filePath = uri.fsPath;

    if (filePath.includes('node_modules') || filePath.includes('.git')) {
      return false;
    }

    // Read file content
    let content: Buffer;
    try {
      const fileContent = await vscode.workspace.fs.readFile(uri);
      content = Buffer.from(fileContent);
    } catch {
      return false;
    }

    const text = content.toString('utf8');
    if (!this.isValidDataset(text)) return false;

    // Check if dataset already exists by path (for legacy path-based datasets)
    // or by derived name
    const baseName = this.deriveDatasetName(filePath);
    const existingByPath = this.dbService.getDatasetByPath(filePath);
    const existingByName = this.dbService.getDataset(baseName);

    // Skip if we already have this dataset (either by path or exact name match)
    if (existingByPath || existingByName) {
      return false;
    }

    // Create as blob dataset (copy content into database)
    // Handle unique constraint errors with suffix counter
    let name = baseName;
    let suffix = 1;

    while (true) {
      try {
        this.dbService.createDataset(name, content);
        this.outputChannel.appendLine(`Discovered dataset: ${name} (from ${path.basename(filePath)})`);
        return true;
      } catch (err: unknown) {
        // Check for UNIQUE constraint violation
        if (err instanceof Error && err.message.includes('UNIQUE constraint failed')) {
          suffix++;
          name = `${baseName}-${suffix}`;
          if (suffix > 100) {
            this.outputChannel.appendLine(`Failed to create unique name for: ${filePath}`);
            return false;
          }
        } else {
          this.outputChannel.appendLine(`Error creating dataset: ${err}`);
          return false;
        }
      }
    }
  }

  private isValidDataset(content: string): boolean {
    const lines = content.split('\n').filter(l => l.trim());
    if (lines.length === 0) return false;

    try {
      const first = JSON.parse(lines[0]);
      // Use shared validation
      const validation = validateDatasetRow(first);
      return validation.valid;
    } catch {
      return false;
    }
  }

  private deriveDatasetName(filePath: string): string {
    const basename = path.basename(filePath, '.jsonl');
    return basename.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'dataset';
  }

  private handleDelete(uri: vscode.Uri): void {
    this.outputChannel.appendLine(`Dataset file deleted: ${uri.fsPath}`);
    // Note: We don't auto-delete from DB since it's now a copy
    // User can manually delete if needed
  }

  dispose(): void {
    this.watcher?.dispose();
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();
  }
}
