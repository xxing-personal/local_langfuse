import * as vscode from 'vscode';
import { getWebviewHtml } from '../webviews/common/utils';
import { parsePromptFile, extractVariables } from '../utils/prompt';
import { PythonBridge } from '../services/pythonBridge';

export class PromptPlaygroundProvider implements vscode.CustomTextEditorProvider {
    public static readonly viewType = 'promptops.playground';
    private pythonBridge: PythonBridge;

    constructor(private readonly context: vscode.ExtensionContext) {
        this.pythonBridge = new PythonBridge();
    }

    public static register(context: vscode.ExtensionContext): vscode.Disposable {
        const provider = new PromptPlaygroundProvider(context);
        return vscode.window.registerCustomEditorProvider(PromptPlaygroundProvider.viewType, provider);
    }

    public async resolveCustomTextEditor(
        document: vscode.TextDocument,
        webviewPanel: vscode.WebviewPanel,
        _token: vscode.CancellationToken
    ): Promise<void> {
        webviewPanel.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webviews')],
        };

        webviewPanel.webview.html = this.getHtmlForWebview(webviewPanel.webview);

        // Sync document changes to webview
        const changeDocumentSubscription = vscode.workspace.onDidChangeTextDocument((e) => {
            if (e.document.uri.toString() === document.uri.toString()) {
                webviewPanel.webview.postMessage({
                    type: 'update',
                    text: document.getText(),
                });
            }
        });

        webviewPanel.onDidDispose(() => {
            changeDocumentSubscription.dispose();
        });

        // Initial sync
        webviewPanel.webview.postMessage({
            type: 'update',
            text: document.getText(),
        });

        // Handle messages from webview
        webviewPanel.webview.onDidReceiveMessage(async (e) => {
            switch (e.type) {
                case 'run':
                    try {
                        const text = document.getText();
                        const parsed = parsePromptFile(text);
                        const vars = e.variables || {};
                        const model = e.model || 'gemini-2.5-flash';

                        webviewPanel.webview.postMessage({ 
                            type: 'stream', 
                            chunk: `Calling ${model} via Python backend...\n\n` 
                        });

                        // Route LLM call through Python backend
                        const response = await this.pythonBridge.chat({
                            promptContent: parsed.content,
                            promptType: parsed.config.type,
                            variables: vars,
                            model,
                        });

                        webviewPanel.webview.postMessage({ type: 'stream', chunk: response.content });
                        webviewPanel.webview.postMessage({ type: 'done' });

                    } catch (error) {
                        const errorMsg = (error as Error).message;
                        let userMessage = `Error: ${errorMsg}`;
                        
                        // Provide helpful error messages
                        if (errorMsg.includes('ECONNREFUSED') || errorMsg.includes('connect')) {
                            userMessage = 'Error: Python backend not running.\n\n' +
                                'Start it with: promptops serve\n\n' +
                                'Or from the CLI package directory:\n' +
                                'cd packages/cli && source .venv/bin/activate && promptops serve';
                        }
                        
                        webviewPanel.webview.postMessage({
                            type: 'stream',
                            chunk: userMessage
                        });
                        webviewPanel.webview.postMessage({ type: 'done' });
                    }
                    return;
                    
                case 'getVariables':
                    // Extract variables from prompt for the UI
                    try {
                        const text = document.getText();
                        const parsed = parsePromptFile(text);
                        const variables = extractVariables(parsed.content);
                        webviewPanel.webview.postMessage({
                            type: 'variables',
                            variables,
                        });
                    } catch (error) {
                        console.error('Failed to extract variables:', error);
                    }
                    return;
            }
        });
    }

    private getHtmlForWebview(webview: vscode.Webview): string {
        return getWebviewHtml(
            webview,
            this.context.extensionUri,
            'Prompt Playground',
            ['dist', 'webviews', 'playground', 'index.js']
        );
    }
}
