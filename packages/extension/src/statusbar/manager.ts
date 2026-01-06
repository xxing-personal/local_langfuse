import * as vscode from 'vscode';
import { DatabaseService } from '../services/database.js';

export class StatusBarManager implements vscode.Disposable {
  private readonly statusBarItem: vscode.StatusBarItem;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly dbService: DatabaseService) {
    this.statusBarItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Left,
      100
    );

    this.update();

    // Update on database changes
    this.disposables.push(
      dbService.onDidChange(() => this.update())
    );

    // Update on active editor change
    this.disposables.push(
      vscode.window.onDidChangeActiveTextEditor(() => this.update())
    );

    this.statusBarItem.show();
  }

  private update(): void {
    if (!this.dbService.isConnected) {
      this.statusBarItem.text = '$(database) PromptOps: Not initialized';
      this.statusBarItem.tooltip = 'Click to initialize database';
      this.statusBarItem.command = 'promptops.init';
      this.statusBarItem.backgroundColor = undefined;
      return;
    }

    const stats = this.dbService.getStats();

    this.statusBarItem.text = `$(beaker) ${stats.prompts} prompts`;
    this.statusBarItem.tooltip = new vscode.MarkdownString(
      `**PromptOps**\n\n` +
      `- Prompts: ${stats.prompts}\n` +
      `- Versions: ${stats.versions}\n` +
      `- Labels: ${stats.labels}\n` +
      `- Datasets: ${stats.datasets}\n` +
      `- Eval specs: ${stats.evalSpecs}\n` +
      `- Eval runs: ${stats.evalRuns}\n` +
      `- SDK runs: ${stats.runs}\n\n` +
      `Click to open quick switcher`
    );
    this.statusBarItem.command = 'promptops.quickSwitch';
    this.statusBarItem.backgroundColor = undefined;
  }

  dispose(): void {
    this.statusBarItem.dispose();
    this.disposables.forEach((d) => d.dispose());
  }
}
