import * as vscode from 'vscode';
import { getWebviewHtml } from '../webviews/common/utils';

export class PromptPlaygroundProvider implements vscode.CustomTextEditorProvider {
    public static readonly viewType = 'promptops.playground';

    constructor(private readonly context: vscode.ExtensionContext) { }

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
                        const { parsePromptFile, compile, compileChat, OpenAIProvider } = require('@local-promptops/core');

                        const text = document.getText();
                        const parsed = parsePromptFile(text);
                        const vars = e.variables;

                        let messages: { role: string; content: string }[] = [];

                        if (parsed.config.type === 'chat') {
                            messages = compileChat(parsed.content, vars);
                        } else {
                            const compiled = compile(parsed.content, vars);
                            messages = [{ role: 'user', content: compiled }];
                        }

                        const config = vscode.workspace.getConfiguration('promptops');
                        const apiKey = config.get<string>('openaiApiKey');

                        if (!apiKey) {
                            webviewPanel.webview.postMessage({
                                type: 'stream',
                                chunk: 'Error: OpenAI API Key not configured. Set "promptops.openaiApiKey" in settings.'
                            });
                            webviewPanel.webview.postMessage({ type: 'done' });
                            return;
                        }

                        // TODO: Model configuration from UI
                        const provider = new OpenAIProvider(apiKey);

                        webviewPanel.webview.postMessage({ type: 'stream', chunk: 'Calling OpenAI...\n\n' });

                        const response = await provider.chat({
                            model: 'gpt-3.5-turbo',
                            messages: messages as any, // Type check bypass for now
                        });

                        webviewPanel.webview.postMessage({ type: 'stream', chunk: response.content });
                        webviewPanel.webview.postMessage({ type: 'done' });

                    } catch (error) {
                        webviewPanel.webview.postMessage({
                            type: 'stream',
                            chunk: `Error: ${(error as Error).message}`
                        });
                        webviewPanel.webview.postMessage({ type: 'done' });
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
