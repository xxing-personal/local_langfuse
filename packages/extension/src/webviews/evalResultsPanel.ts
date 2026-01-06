import * as vscode from 'vscode';
import { DatabaseService } from '../services/database';
import { getWebviewHtml } from './common/utils';

export class EvalResultsPanel {
    // Track all open panels by runId for multi-panel support
    private static panels: Map<string, EvalResultsPanel> = new Map();

    private readonly _panel: vscode.WebviewPanel;
    private readonly _extensionUri: vscode.Uri;
    private _disposables: vscode.Disposable[] = [];

    public static createOrShow(
        extensionUri: vscode.Uri,
        dbService: DatabaseService,
        runId: string
    ) {
        const column = vscode.window.activeTextEditor
            ? vscode.window.activeTextEditor.viewColumn
            : undefined;

        // Check if we already have a panel for this specific run
        const existingPanel = EvalResultsPanel.panels.get(runId);
        if (existingPanel) {
            existingPanel._panel.reveal(column);
            return;
        }

        // Include workspace folders in localResourceRoots for artifact file access
        const workspaceFolders = vscode.workspace.workspaceFolders || [];
        const localResourceRoots = [
            vscode.Uri.joinPath(extensionUri, 'dist', 'webviews'),
            ...workspaceFolders.map(f => f.uri),
        ];

        // Create new panel for this run
        const panel = vscode.window.createWebviewPanel(
            'evalResults',
            'Eval Results',
            column || vscode.ViewColumn.One,
            {
                enableScripts: true,
                localResourceRoots,
            }
        );

        const evalPanel = new EvalResultsPanel(panel, extensionUri, dbService, runId);
        EvalResultsPanel.panels.set(runId, evalPanel);
    }

    private constructor(
        panel: vscode.WebviewPanel,
        extensionUri: vscode.Uri,
        private readonly dbService: DatabaseService,
        private runId: string
    ) {
        this._panel = panel;
        this._extensionUri = extensionUri;

        // Set the webview's initial html content
        this._update(runId);

        // Listen for when the panel is disposed
        // This happens when the user closes the panel or when the panel is closed programmatically
        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

        // Handle messages from the webview
        this._panel.webview.onDidReceiveMessage(
            message => {
                switch (message.command) {
                    case 'getRunData':
                        this._sendRunData();
                        break;
                    case 'getPage':
                        this._sendPage(message.page, message.pageSize, message.filter);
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

    private _sendRunData() {
        const run = this.dbService.getEvalRun(this.runId);
        if (!run) {
            this._panel.webview.postMessage({
                command: 'error',
                message: 'Run not found'
            });
            return;
        }

        const results = this.dbService.getEvalResults(this.runId);

        let summary = null;
        if (run.summaryJson) {
            try {
                summary = JSON.parse(run.summaryJson);
            } catch { }
        }

        // Parse run metadata if present
        let runMetadata = null;
        if (run.runMetadataJson) {
            try {
                runMetadata = JSON.parse(run.runMetadataJson);
            } catch { }
        }

        // Fetch prompt content if we have a promptVersionId
        let promptContent: string | null = null;
        let promptVersionInt: number | null = null;
        if (run.promptVersionId) {
            const version = this.dbService.getPromptVersionById(run.promptVersionId);
            if (version) {
                promptContent = version.content;
                promptVersionInt = version.versionInt;
            }
        }

        // Get base URI for artifact access
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        const baseUri = workspaceFolder
            ? this._panel.webview.asWebviewUri(workspaceFolder.uri).toString()
            : undefined;

        this._panel.webview.postMessage({
            command: 'runData',
            data: { run, results, summary, runMetadata, promptContent, promptVersionInt, baseUri }
        });
    }

    private _sendPage(page: number, pageSize: number, filter: string) {
        // Use DB-level pagination for efficiency with large result sets
        const dbFilter = filter as 'all' | 'pass' | 'fail';
        const { results, total } = this.dbService.getEvalResultsPaginated(this.runId, {
            page,
            pageSize,
            filter: dbFilter
        });

        this._panel.webview.postMessage({
            command: 'pageData',
            data: {
                results,
                page,
                totalPages: Math.ceil(total / pageSize),
                totalResults: total
            }
        });
    }

    private _update(runId: string) {
        this.runId = runId;
        const run = this.dbService.getEvalRun(runId);
        this._panel.title = `Eval Results: ${run?.id.slice(0, 8) || 'Unknown'}`;
        this._panel.webview.html = this._getHtmlForWebview();

        // If the webview is already loaded, it will request data via 'getRunData'
        // But if we are updating an existing panel to a new run, we should probably force push the data too?
        // Actually, simply initializing the HTML will reload the React app, which triggers useEffect -> getRunData.
        // So just updating HTML is sufficient if we want a full reload. 
        // Optimization: If HTML content is static (just script ref), we could just postMessage.
        // For now, let's keep it simple.
    }

    private _getHtmlForWebview(): string {
        return getWebviewHtml(
            this._panel.webview,
            this._extensionUri,
            'Eval Results',
            ['dist', 'webviews', 'evalResults', 'index.js']
        );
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

    public dispose() {
        // Remove this panel from the Map
        EvalResultsPanel.panels.delete(this.runId);

        // Clean up our resources
        this._panel.dispose();

        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) {
                x.dispose();
            }
        }
    }
}
