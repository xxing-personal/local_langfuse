import * as vscode from 'vscode';
import { getWebviewHtml } from './common/utils';
import { DatabaseService } from '../services/database';

export class DashboardPanel {
    public static currentPanel: DashboardPanel | undefined;
    public static readonly viewType = 'promptops.dashboard';

    private readonly _panel: vscode.WebviewPanel;
    private readonly _extensionUri: vscode.Uri;
    private _disposables: vscode.Disposable[] = [];

    public static createOrShow(extensionUri: vscode.Uri, dbService: DatabaseService) {
        const column = vscode.window.activeTextEditor
            ? vscode.window.activeTextEditor.viewColumn
            : undefined;

        // If we already have a panel, show it.
        if (DashboardPanel.currentPanel) {
            DashboardPanel.currentPanel._panel.reveal(column);
            return;
        }

        // Otherwise, create a new panel.
        const panel = vscode.window.createWebviewPanel(
            DashboardPanel.viewType,
            'PromptOps Dashboard',
            column || vscode.ViewColumn.One,
            {
                enableScripts: true,
                localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'dist', 'webviews')],
            }
        );

        DashboardPanel.currentPanel = new DashboardPanel(panel, extensionUri, dbService);
    }

    public static revive(panel: vscode.WebviewPanel, extensionUri: vscode.Uri, dbService: DatabaseService) {
        DashboardPanel.currentPanel = new DashboardPanel(panel, extensionUri, dbService);
    }

    private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri, private readonly dbService: DatabaseService) {
        this._panel = panel;
        this._extensionUri = extensionUri;

        // Set the webview's initial html content
        this._update();

        // Listen for when the panel is disposed
        // This happens when the user closes the panel or when the panel is closed programmatically
        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

        // Handle messages from the webview
        this._panel.webview.onDidReceiveMessage(
            async (message) => {
                switch (message.command) {
                    case 'getStats':
                        try {
                            const stats = await this.dbService.getDetailedStats();
                            this._panel.webview.postMessage({
                                command: 'stats',
                                data: stats
                            });
                        } catch (e) {
                            console.error('Failed to get stats', e);
                        }
                        return;
                }
            },
            null,
            this._disposables
        );
    }

    public dispose() {
        DashboardPanel.currentPanel = undefined;

        // Clean up our resources
        this._panel.dispose();

        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) {
                x.dispose();
            }
        }
    }

    private _update() {
        const webview = this._panel.webview;
        this._panel.title = 'PromptOps Dashboard';
        this._panel.webview.html = getWebviewHtml(
            webview,
            this._extensionUri,
            'PromptOps Dashboard',
            ['dist', 'webviews', 'dashboard', 'index.js']
        );
    }
}
