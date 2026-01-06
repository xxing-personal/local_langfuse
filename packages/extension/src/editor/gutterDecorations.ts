import * as vscode from 'vscode';
import { StatsService } from '../services/stats';
import { parsePromptFile } from '@local-promptops/core';

export class GutterDecorationProvider {
    private successDecoration: vscode.TextEditorDecorationType;
    private errorDecoration: vscode.TextEditorDecorationType;

    constructor(private readonly statsService: StatsService) {
        this.successDecoration = vscode.window.createTextEditorDecorationType({
            gutterIconPath: vscode.Uri.parse('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMCAxMCI+PGNpcmNsZSBjeD0iNSIgY3k9IjUiIHI9IjMiIGZpbGw9IiM0Q0ExNzAiLz48L3N2Zz4='),
            gutterIconSize: 'contain',
        });

        this.errorDecoration = vscode.window.createTextEditorDecorationType({
            gutterIconPath: vscode.Uri.parse('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMCAxMCI+PGNpcmNsZSBjeD0iNSIgY3k9IjUiIHI9IjMiIGZpbGw9IiNENzNBRDYiLz48L3N2Zz4='),
            gutterIconSize: 'contain',
        });

        // Listen for stats changes to update active editors
        statsService.onDidChange(() => {
            this.updateAllEditors();
        });

        // Listen for active editor changes
        vscode.window.onDidChangeActiveTextEditor(() => {
            this.updateAllEditors();
        });

        // Listen for text changes
        vscode.workspace.onDidChangeTextDocument(e => {
            if (vscode.window.activeTextEditor && e.document === vscode.window.activeTextEditor.document) {
                this.updateActiveEditor(vscode.window.activeTextEditor);
            }
        });

        this.updateAllEditors();
    }

    private updateAllEditors() {
        vscode.window.visibleTextEditors.forEach(editor => this.updateActiveEditor(editor));
    }

    private updateActiveEditor(editor: vscode.TextEditor) {
        if (editor.document.languageId !== 'promptmd') return;

        const text = editor.document.getText();
        let parsed;
        try {
            parsed = parsePromptFile(text);
        } catch {
            return; // Invalid syntax
        }

        if (!parsed || !parsed.config.name) {
            editor.setDecorations(this.successDecoration, []);
            editor.setDecorations(this.errorDecoration, []);
            return;
        }

        const stats = this.statsService.getPromptStats(parsed.config.name);
        if (!stats) return;

        // Decorate the first line (or the 'name:' line if we parsed lines)
        // For simplicity, decorate line 0
        const range = new vscode.Range(0, 0, 0, 0);

        if (stats.lastRunStatus === 'error' || stats.errorRate > 0.1) {
            editor.setDecorations(this.errorDecoration, [range]);
            editor.setDecorations(this.successDecoration, []);
        } else {
            editor.setDecorations(this.successDecoration, [range]);
            editor.setDecorations(this.errorDecoration, []);
        }
    }

    dispose() {
        this.successDecoration.dispose();
        this.errorDecoration.dispose();
    }
}
