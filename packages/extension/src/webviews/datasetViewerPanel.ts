import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { DatabaseService } from '../services/database';
import { getWebviewHtml } from './common/utils';
import { generateDatasetRows } from '../services/datasetRowGenerator';
import { getModelOptionsForWebview } from '../shared/llmModels';
import {
  parseDatasetJsonl,
  serializeDatasetJsonl,
  type ParsedLine,
  type ParseResult,
  type DatasetRow,
  type MediaRef,
} from '@local-promptops/core';

const MAX_ROWS = 10000;

interface CachedData {
  datasetId: string;
  parseResult: ParseResult;
  isTruncated: boolean;
  rawContent: string;
}

export class DatasetViewerPanel {
  public static currentPanel: DatasetViewerPanel | undefined;
  private readonly _panel: vscode.WebviewPanel;
  private readonly _extensionUri: vscode.Uri;
  private _disposables: vscode.Disposable[] = [];

  // Cache parsed data to avoid re-parsing on every page request
  private _cache: CachedData | null = null;

  public static createOrShow(
    extensionUri: vscode.Uri,
    dbService: DatabaseService,
    datasetId: string
  ) {
    const column = vscode.window.activeTextEditor?.viewColumn;

    if (DatasetViewerPanel.currentPanel) {
      DatasetViewerPanel.currentPanel._panel.reveal(column);
      DatasetViewerPanel.currentPanel._update(datasetId);
      return;
    }

    // Include workspace folders in localResourceRoots for media file access
    const workspaceFolders = vscode.workspace.workspaceFolders || [];
    const localResourceRoots = [
      vscode.Uri.joinPath(extensionUri, 'dist', 'webviews'),
      ...workspaceFolders.map(f => f.uri),
    ];

    const panel = vscode.window.createWebviewPanel(
      'datasetViewer',
      'Dataset Viewer',
      column || vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots,
        retainContextWhenHidden: true,
      }
    );

    DatasetViewerPanel.currentPanel = new DatasetViewerPanel(panel, extensionUri, dbService, datasetId);
  }

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    private readonly dbService: DatabaseService,
    private datasetId: string
  ) {
    this._panel = panel;
    this._extensionUri = extensionUri;

    // Set initial HTML
    this._panel.webview.html = this._getHtmlForWebview();

    this._update(datasetId);

    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

    this._panel.webview.onDidReceiveMessage(
      message => {
        switch (message.command) {
          case 'getDatasetData':
            this._sendDatasetData();
            break;
          case 'getPage':
            this._sendPage(message.page, message.pageSize, message.searchQuery);
            break;
          case 'addRow':
            this._handleAddRow(message.row);
            break;
          case 'updateRow':
            this._handleUpdateRow(message.index, message.row);
            break;
          case 'deleteRow':
            this._handleDeleteRow(message.index);
            break;
          case 'getGenerationOptions':
            this._sendGenerationOptions(message.requestId);
            break;
          case 'generateRows':
            this._handleGenerateRows(message.requestId, message.promptName, message.userPrompt, message.model, message.count);
            break;
          case 'openInExplorer':
            this._handleOpenInExplorer(message.path);
            break;
          case 'getMediaUrl':
            this._handleGetMediaUrl(message.path, message.type, message.requestId);
            break;
        }
      },
      null,
      this._disposables
    );
  }

  private _loadAndCacheData(): boolean {
    // Return cached if same dataset
    if (this._cache && this._cache.datasetId === this.datasetId) {
      return true;
    }

    const dataset = this.dbService.getDatasetById(this.datasetId);
    if (!dataset) return false;

    let content = '';
    if (dataset.storageKind === 'blob' && dataset.blob) {
      content = dataset.blob.toString('utf8');
    } else if (dataset.storageKind === 'path' && dataset.path) {
      try {
        content = fs.readFileSync(dataset.path, 'utf8');
      } catch {
        return false;
      }
    }

    // Parse using shared JSONL module
    const parseResult = parseDatasetJsonl(content);

    // Check if truncated
    const isTruncated = parseResult.lines.length > MAX_ROWS;
    if (isTruncated) {
      parseResult.lines = parseResult.lines.slice(0, MAX_ROWS);
    }

    this._cache = {
      datasetId: this.datasetId,
      parseResult,
      isTruncated,
      rawContent: content,
    };

    return true;
  }

  private _sendDatasetData() {
    const dataset = this.dbService.getDatasetById(this.datasetId);
    if (!dataset) {
      this._panel.webview.postMessage({ command: 'error', message: 'Dataset not found' });
      return;
    }

    if (!this._loadAndCacheData()) {
      this._panel.webview.postMessage({ command: 'error', message: 'Cannot read dataset' });
      return;
    }

    const cache = this._cache!;
    const isPathBased = dataset.storageKind === 'path';
    const hasParseErrors = cache.parseResult.errorCount > 0;
    const canEdit = !isPathBased && !cache.isTruncated && !hasParseErrors;

    // Get base URI for media file access
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    const baseUri = workspaceFolder
      ? this._panel.webview.asWebviewUri(workspaceFolder.uri).toString()
      : undefined;

    this._panel.webview.postMessage({
      command: 'datasetData',
      data: {
        dataset: {
          id: dataset.id,
          name: dataset.name,
          storageKind: dataset.storageKind,
          path: dataset.path,
        },
        totalRows: cache.parseResult.lines.length,
        // Safety flags for UI
        isPathBased,
        isTruncated: cache.isTruncated,
        hasParseErrors,
        parseErrorCount: cache.parseResult.errorCount,
        parseErrorIndices: cache.parseResult.errorIndices,
        canEdit,
        baseUri,
      }
    });
  }

  private _sendPage(page: number, pageSize: number, searchQuery: string) {
    if (!this._loadAndCacheData()) return;

    const cache = this._cache!;
    const dataset = this.dbService.getDatasetById(this.datasetId);
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '';

    let rows = cache.parseResult.lines.map(line => ({
      index: line.index,
      input: line.row?.input ?? { _raw: line.raw },
      expected: line.row?.expected,
      metadata: line.row?.metadata,
      // Normalize media paths relative to dataset location
      audio: this._normalizeMediaPaths(line.row?.audio, dataset?.path || null, workspaceFolder),
      images: this._normalizeMediaPaths(line.row?.images, dataset?.path || null, workspaceFolder),
      _parseError: !!line.error,
      _errorMessage: line.error,
    }));

    // Filter by search query
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      rows = rows.filter(row => JSON.stringify(row).toLowerCase().includes(q));
    }

    const total = rows.length;
    const start = page * pageSize;
    const pageRows = rows.slice(start, start + pageSize);

    this._panel.webview.postMessage({
      command: 'pageData',
      data: {
        rows: pageRows,
        page,
        totalPages: Math.ceil(total / pageSize),
        totalRows: total
      }
    });
  }

  private _update(datasetId: string) {
    const isNew = this.datasetId !== datasetId;

    // Clear cache if switching datasets
    if (isNew) {
      this._cache = null;
    }

    this.datasetId = datasetId;
    const dataset = this.dbService.getDatasetById(datasetId);
    this._panel.title = `Dataset: ${dataset?.name || 'Unknown'}`;

    // If panel is already visible and we are switching datasets, notify webview
    if (this._panel.visible) {
      this._panel.webview.postMessage({ command: 'refresh' });
    }
  }

  private _getHtmlForWebview(): string {
    return getWebviewHtml(
      this._panel.webview,
      this._extensionUri,
      'Dataset Viewer',
      ['dist', 'webviews', 'datasetViewer', 'index.js']
    );
  }

  private _canEdit(): { canEdit: boolean; reason?: string } {
    const dataset = this.dbService.getDatasetById(this.datasetId);
    if (!dataset) return { canEdit: false, reason: 'Dataset not found' };

    if (dataset.storageKind === 'path') {
      return { canEdit: false, reason: 'Path-based datasets are read-only. Import to database to enable editing.' };
    }

    if (!this._cache) {
      return { canEdit: false, reason: 'Dataset not loaded' };
    }

    if (this._cache.isTruncated) {
      return { canEdit: false, reason: 'Dataset is truncated (exceeds 10,000 rows). Editing disabled to prevent data loss.' };
    }

    if (this._cache.parseResult.errorCount > 0) {
      return { canEdit: false, reason: 'Dataset has parse errors. Fix errors to enable editing.' };
    }

    return { canEdit: true };
  }

  private _saveBlob(): boolean {
    if (!this._cache) return false;

    const dataset = this.dbService.getDatasetById(this.datasetId);
    if (!dataset || dataset.storageKind !== 'blob') return false;

    // Serialize parsed lines back to JSONL (preserving raw lines for parse errors)
    const content = serializeDatasetJsonl(this._cache.parseResult.lines);
    const blob = Buffer.from(content, 'utf8');

    return this.dbService.updateDatasetBlob(this.datasetId, blob);
  }

  private _handleAddRow(row: {
    input: Record<string, unknown>;
    expected?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    audio?: MediaRef[];
    images?: MediaRef[];
  }) {
    const editCheck = this._canEdit();
    if (!editCheck.canEdit) {
      this._panel.webview.postMessage({ command: 'error', message: editCheck.reason });
      return;
    }

    try {
      if (!this._cache) throw new Error('Dataset not loaded');

      // Create row data with all fields including media
      const rowData: DatasetRow = {
        input: row.input,
        expected: row.expected,
        metadata: row.metadata,
        audio: row.audio,
        images: row.images,
      };

      // Create new parsed line
      const newLine: ParsedLine = {
        index: this._cache.parseResult.lines.length,
        row: rowData,
        raw: JSON.stringify(rowData),
      };

      // Add to cache
      this._cache.parseResult.lines.push(newLine);
      this._cache.parseResult.validCount++;

      // Save to database
      if (!this._saveBlob()) {
        throw new Error('Failed to save to database');
      }

      // Notify webview to refresh
      this._panel.webview.postMessage({ command: 'refresh' });
    } catch (e) {
      this._panel.webview.postMessage({ command: 'error', message: `Failed to add row: ${(e as Error).message}` });
    }
  }

  private _handleUpdateRow(index: number, row: {
    input: Record<string, unknown>;
    expected?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    audio?: MediaRef[];
    images?: MediaRef[];
  }) {
    const editCheck = this._canEdit();
    if (!editCheck.canEdit) {
      this._panel.webview.postMessage({ command: 'error', message: editCheck.reason });
      return;
    }

    try {
      if (!this._cache) throw new Error('Dataset not loaded');

      if (index < 0 || index >= this._cache.parseResult.lines.length) {
        throw new Error('Row index out of bounds');
      }

      // Preserve existing media fields if not provided in the update
      const existing = this._cache.parseResult.lines[index].row;
      const rowData: DatasetRow = {
        input: row.input,
        expected: row.expected,
        metadata: row.metadata,
        audio: row.audio ?? existing?.audio,
        images: row.images ?? existing?.images,
      };

      // Update the parsed line
      this._cache.parseResult.lines[index] = {
        index,
        row: rowData,
        raw: JSON.stringify(rowData),
      };

      // Save to database
      if (!this._saveBlob()) {
        throw new Error('Failed to save to database');
      }

      // Notify webview to refresh
      this._panel.webview.postMessage({ command: 'refresh' });
    } catch (e) {
      this._panel.webview.postMessage({ command: 'error', message: `Failed to update row: ${(e as Error).message}` });
    }
  }

  private _handleDeleteRow(index: number) {
    const editCheck = this._canEdit();
    if (!editCheck.canEdit) {
      this._panel.webview.postMessage({ command: 'error', message: editCheck.reason });
      return;
    }

    try {
      if (!this._cache) throw new Error('Dataset not loaded');

      if (index < 0 || index >= this._cache.parseResult.lines.length) {
        throw new Error('Row index out of bounds');
      }

      // Remove the line and reindex
      this._cache.parseResult.lines.splice(index, 1);
      this._cache.parseResult.lines.forEach((line, i) => {
        line.index = i;
      });

      // Save to database
      if (!this._saveBlob()) {
        throw new Error('Failed to save to database');
      }

      // Notify webview to refresh
      this._panel.webview.postMessage({ command: 'refresh' });
    } catch (e) {
      this._panel.webview.postMessage({ command: 'error', message: `Failed to delete row: ${(e as Error).message}` });
    }
  }

  /**
   * Send generation options (prompts, models, capacity) to the webview.
   */
  private _sendGenerationOptions(requestId: string) {
    try {
      const prompts = this.dbService.listPrompts();
      const models = getModelOptionsForWebview();
      const currentRows = this._cache?.parseResult.lines.length ?? 0;
      const remainingCapacity = MAX_ROWS - currentRows;

      this._panel.webview.postMessage({
        command: 'generationOptions',
        requestId,
        data: {
          prompts: prompts.map(p => ({ name: p.name, type: p.type })),
          models,
          currentRows,
          maxRows: MAX_ROWS,
          remainingCapacity,
        },
      });
    } catch (e) {
      this._panel.webview.postMessage({
        command: 'generationOptionsError',
        requestId,
        error: (e as Error).message,
      });
    }
  }

  /**
   * Handle row generation request from webview.
   */
  private async _handleGenerateRows(
    requestId: string,
    promptName: string,
    userPrompt: string,
    model: string,
    count: number
  ) {
    const editCheck = this._canEdit();
    if (!editCheck.canEdit) {
      this._panel.webview.postMessage({
        command: 'generateRowsError',
        requestId,
        error: editCheck.reason,
      });
      return;
    }

    try {
      const currentRows = this._cache?.parseResult.lines.length ?? 0;

      const result = await generateDatasetRows(this.dbService, {
        promptName,
        userPrompt,
        model,
        count,
        maxRows: MAX_ROWS,
        currentRows,
      });

      if (!result.success) {
        this._panel.webview.postMessage({
          command: 'generateRowsError',
          requestId,
          error: result.error,
        });
        return;
      }

      // Append generated rows
      this._appendRows(result.rows);

      this._panel.webview.postMessage({
        command: 'generateRowsResult',
        requestId,
        data: { count: result.rows.length },
      });

      // Refresh the view
      this._panel.webview.postMessage({ command: 'refresh' });
    } catch (e) {
      this._panel.webview.postMessage({
        command: 'generateRowsError',
        requestId,
        error: (e as Error).message,
      });
    }
  }

  /**
   * Sanitize a relative path to prevent path traversal attacks.
   * Returns null if the path is invalid/dangerous.
   */
  private _sanitizeRelativePath(relativePath: string): string | null {
    // Normalize separators
    const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');

    // Check for path traversal attempts
    if (normalized.includes('..')) {
      return null;
    }

    // Remove any leading ./
    return normalized.replace(/^\.\//, '');
  }

  /**
   * Normalize media paths relative to the dataset file location.
   * Resolves paths like "../assets/foo.png" to "assets/foo.png" relative to workspace.
   */
  private _normalizeMediaPaths(
    mediaRefs: MediaRef[] | undefined,
    datasetPath: string | null,
    workspaceFolder: string
  ): MediaRef[] | undefined {
    if (!mediaRefs || !datasetPath) return mediaRefs;

    const datasetDir = path.dirname(datasetPath);

    return mediaRefs.map(ref => {
      if (!ref.path) return ref;

      // If path contains .., resolve it relative to dataset directory
      if (ref.path.includes('..')) {
        // Resolve the absolute path
        const absolutePath = path.resolve(datasetDir, ref.path);

        // Make it relative to workspace
        const relativePath = path.relative(workspaceFolder, absolutePath);

        // Normalize separators for cross-platform
        const normalized = relativePath.replace(/\\/g, '/');

        return { ...ref, path: normalized };
      }

      return ref;
    });
  }

  /**
   * Open a file in the system file explorer.
   */
  private _handleOpenInExplorer(relativePath: string) {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (!workspaceFolder) {
      vscode.window.showErrorMessage('No workspace folder open');
      return;
    }

    const sanitized = this._sanitizeRelativePath(relativePath);
    if (!sanitized) {
      vscode.window.showErrorMessage('Invalid or unsafe file path');
      return;
    }

    const fullPath = vscode.Uri.joinPath(workspaceFolder.uri, sanitized);
    vscode.commands.executeCommand('revealFileInOS', fullPath);
  }

  /**
   * Get a webview-accessible URL for a media file.
   * Used by MediaPreview component for audio/image playback.
   */
  private _handleGetMediaUrl(relativePath: string, type: 'audio' | 'image', requestId?: string) {
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    if (!workspaceFolder) {
      this._panel.webview.postMessage({
        command: 'mediaUrlError',
        requestId,
        error: 'No workspace folder open',
      });
      return;
    }

    try {
      // Sanitize path to prevent path traversal attacks
      const sanitized = this._sanitizeRelativePath(relativePath);
      if (!sanitized) {
        throw new Error('Invalid or unsafe file path');
      }

      const fullUri = vscode.Uri.joinPath(workspaceFolder.uri, sanitized);
      const webviewUri = this._panel.webview.asWebviewUri(fullUri);

      this._panel.webview.postMessage({
        command: 'mediaUrl',
        requestId,
        path: relativePath,
        url: webviewUri.toString(),
        type,
      });
    } catch (e) {
      this._panel.webview.postMessage({
        command: 'mediaUrlError',
        requestId,
        error: (e as Error).message,
      });
    }
  }

  /**
   * Append multiple rows to the dataset.
   * Reusable by both addRow and generateRows.
   */
  private _appendRows(rows: DatasetRow[]) {
    if (!this._cache) throw new Error('Dataset not loaded');

    for (const row of rows) {
      // Include all fields including media references
      const rowData: DatasetRow = {
        input: row.input,
        expected: row.expected,
        metadata: row.metadata,
        audio: row.audio,
        images: row.images,
      };
      const newLine: ParsedLine = {
        index: this._cache.parseResult.lines.length,
        row: rowData,
        raw: JSON.stringify(rowData),
      };
      this._cache.parseResult.lines.push(newLine);
      this._cache.parseResult.validCount++;
    }

    if (!this._saveBlob()) {
      throw new Error('Failed to save to database');
    }
  }

  public dispose() {
    DatasetViewerPanel.currentPanel = undefined;
    this._cache = null;
    this._panel.dispose();
    while (this._disposables.length) {
      this._disposables.pop()?.dispose();
    }
  }
}
