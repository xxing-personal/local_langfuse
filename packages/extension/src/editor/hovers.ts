import * as vscode from 'vscode';
import { StatsService } from '../services/stats';
import { parsePromptFile } from '@local-promptops/core';

export class PromptHoverProvider implements vscode.HoverProvider {
    constructor(private readonly statsService: StatsService) { }

    provideHover(document: vscode.TextDocument, position: vscode.Position, _token: vscode.CancellationToken): vscode.ProviderResult<vscode.Hover> {
        const text = document.getText();

        // 1. Detect if we are hovering over the frontmatter "name" or just generally in the file
        // For MVP, if we hover over the "model: ..." key or the name, show stats.

        const range = document.getWordRangeAtPosition(position);
        const word = document.getText(range);

        // Simple heuristic: check if line starts with 'name:' or 'model:'
        const line = document.lineAt(position.line).text;
        if (!line.trim().startsWith('name:') && !line.trim().startsWith('model:')) {
            return null;
        }

        try {
            const parsed = parsePromptFile(text);
            if (!parsed || !parsed.config.name) return null;

            const stats = this.statsService.getPromptStats(parsed.config.name);
            if (!stats) return null;

            const markdown = new vscode.MarkdownString();
            markdown.appendMarkdown(`### Prompt Performance (${parsed.config.name})\n`);
            markdown.appendMarkdown(`| Metric | Value |\n`);
            markdown.appendMarkdown(`| :--- | :--- |\n`);
            markdown.appendMarkdown(`| **Run Count** | ${stats.runCount} |\n`);
            markdown.appendMarkdown(`| **Avg Latency** | ${stats.avgLatency}ms |\n`);
            markdown.appendMarkdown(`| **Error Rate** | ${(stats.errorRate * 100).toFixed(1)}% |\n`);

            if (stats.lastRunStatus === 'error') {
                markdown.appendMarkdown(`\n\n🔴 **Last run failed**`);
            } else {
                markdown.appendMarkdown(`\n\n🟢 **Last run successful**`);
            }

            return new vscode.Hover(markdown);
        } catch {
            return null;
        }
    }
}
