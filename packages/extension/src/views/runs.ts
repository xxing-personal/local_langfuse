import * as vscode from 'vscode';
import { DatabaseService, Run } from '../services/database.js';

type RunTreeItem = RunItem | RunGroupItem;

export class RunsTreeProvider implements vscode.TreeDataProvider<RunTreeItem> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<RunTreeItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(private readonly dbService: DatabaseService) {
    dbService.onDidChange(() => this.refresh());
  }

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: RunTreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: RunTreeItem): RunTreeItem[] {
    if (!this.dbService.isConnected) {
      return [];
    }

    if (!element) {
      // Root level: group runs by prompt name
      const runs = this.dbService.listRuns(100);
      const groups = new Map<string, Run[]>();

      for (const run of runs) {
        const existing = groups.get(run.promptName) || [];
        existing.push(run);
        groups.set(run.promptName, existing);
      }

      return Array.from(groups.entries()).map(
        ([promptName, promptRuns]) => new RunGroupItem(promptName, promptRuns.length)
      );
    }

    if (element instanceof RunGroupItem) {
      const runs = this.dbService.getRunsByPrompt(element.promptName, 50);
      return runs.map((r) => new RunItem(r));
    }

    return [];
  }
}

class RunGroupItem extends vscode.TreeItem {
  constructor(
    public readonly promptName: string,
    public readonly count: number
  ) {
    super(promptName, vscode.TreeItemCollapsibleState.Collapsed);

    this.contextValue = 'runGroup';
    this.description = `${count} runs`;
    this.iconPath = new vscode.ThemeIcon('symbol-method');
  }
}

class RunItem extends vscode.TreeItem {
  constructor(public readonly run: Run) {
    const label = new Date(run.startedAt).toLocaleString();
    super(label, vscode.TreeItemCollapsibleState.None);

    this.contextValue = 'run';
    this.description = this.getDescription();
    this.tooltip = this.getTooltip();
    this.iconPath = this.getIcon();

    this.command = {
      command: 'promptops.run.view',
      title: 'View Run',
      arguments: [this],
    };
  }

  private getDescription(): string {
    const parts: string[] = [];

    if (this.run.latencyMs !== null) {
      parts.push(`${this.run.latencyMs}ms`);
    }

    const tokenCount = (this.run.tokensIn ?? 0) + (this.run.tokensOut ?? 0);
    if (tokenCount > 0) {
      parts.push(`${tokenCount} tokens`);
    }

    if (this.run.status === 'error') {
      parts.push('error');
    }

    return parts.join(' | ') || 'run';
  }

  private getTooltip(): string {
    const parts = [
      `ID: ${this.run.id}`,
      `Prompt: ${this.run.promptName}`,
      `Time: ${new Date(this.run.startedAt).toLocaleString()}`,
    ];

    if (this.run.latencyMs !== null) {
      parts.push(`Latency: ${this.run.latencyMs}ms`);
    }

    const tokenCount = (this.run.tokensIn ?? 0) + (this.run.tokensOut ?? 0);
    if (tokenCount > 0) {
      parts.push(`Tokens: ${tokenCount}`);
    }

    if (this.run.errorText) {
      parts.push(`Error: ${this.run.errorText}`);
    }

    return parts.join('\n');
  }

  private getIcon(): vscode.ThemeIcon {
    if (this.run.status === 'error') {
      return new vscode.ThemeIcon('error', new vscode.ThemeColor('testing.iconFailed'));
    }
    return new vscode.ThemeIcon('pulse', new vscode.ThemeColor('testing.iconPassed'));
  }
}
