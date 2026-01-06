import * as vscode from 'vscode';
import { DatabaseService } from '../services/database.js';

type EvalTreeItem = EvalSpecItem | EvalRunItem;

export class EvalsTreeProvider implements vscode.TreeDataProvider<EvalTreeItem> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<EvalTreeItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(private readonly dbService: DatabaseService) {
    dbService.onDidChange(() => this.refresh());
  }

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: EvalTreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: EvalTreeItem): EvalTreeItem[] {
    if (!this.dbService.isConnected) {
      return [];
    }

    if (!element) {
      const specs = this.dbService.listEvalSpecs();
      return specs.map((s) => new EvalSpecItem(s.id, s.name));
    }

    if (element instanceof EvalSpecItem) {
      const runs = this.dbService.listEvalRuns(element.specId);
      return runs.map((r) => new EvalRunItem(
        r.id,
        element.specId,
        r.status,
        r.startedAt,
        r.finishedAt,
        r.summaryJson,
        r.promptRefType,
        r.promptRefValue
      ));
    }

    return [];
  }

  getParent(element: EvalTreeItem): EvalTreeItem | null {
    if (element instanceof EvalRunItem) {
      const spec = this.dbService.getEvalSpecById(element.specId);
      if (spec) {
        return new EvalSpecItem(spec.id, spec.name);
      }
    }
    return null;
  }
}

export class EvalSpecItem extends vscode.TreeItem {
  constructor(
    public readonly specId: string,
    public readonly name: string
  ) {
    super(name, vscode.TreeItemCollapsibleState.Collapsed);

    this.contextValue = 'evalSpec';
    this.tooltip = `Evaluation spec: ${name}`;
    this.iconPath = new vscode.ThemeIcon('beaker');
  }
}

export class EvalRunItem extends vscode.TreeItem {
  constructor(
    public readonly runId: string,
    public readonly specId: string,
    public readonly status: string,
    public readonly startedAt?: string | null,
    public readonly finishedAt?: string | null,
    public readonly summaryJson?: string | null,
    public readonly promptRefType?: string,
    public readonly promptRefValue?: string
  ) {
    const label = EvalRunItem.formatLabel(startedAt, runId, promptRefType, promptRefValue);

    super(label, vscode.TreeItemCollapsibleState.None);

    this.contextValue = 'evalRun';
    this.description = this.getStatusDescription();
    this.tooltip = this.getTooltip();
    this.iconPath = this.getStatusIcon();

    this.command = {
      command: 'promptops.eval.viewResults',
      title: 'View Results',
      arguments: [this],
    };
  }

  private static formatLabel(
    startedAt?: string | null,
    runId?: string,
    promptRefType?: string,
    promptRefValue?: string
  ): string {
    // Build version prefix: "v3" for version refs, raw label for label refs
    const prefix = promptRefType === 'version'
      ? `v${promptRefValue}`
      : promptRefValue || '';

    if (startedAt) {
      const d = new Date(startedAt);
      const shortDate = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      return prefix ? `${prefix} · ${shortDate}, ${time}` : `${shortDate}, ${time}`;
    }
    return prefix || (runId?.slice(0, 8) ?? 'Unknown');
  }

  private getStatusDescription(): string {
    if (this.summaryJson) {
      try {
        const summary = JSON.parse(this.summaryJson);
        if (summary.scores) {
          const scoreNames = Object.keys(summary.scores);
          if (scoreNames.length > 0) {
            const firstScore = summary.scores[scoreNames[0]];
            if (firstScore && typeof firstScore.passRate === 'number') {
              return `${(firstScore.passRate * 100).toFixed(0)}% pass`;
            }
          }
        }
        if (summary.successRows !== undefined && summary.totalRows !== undefined) {
          return `${summary.successRows}/${summary.totalRows} rows`;
        }
      } catch {
        // Ignore parse errors
      }
    }
    return this.status;
  }

  private getTooltip(): string {
    const parts = [`Status: ${this.status}`];
    if (this.promptRefType && this.promptRefValue) {
      const refLabel = this.promptRefType === 'version'
        ? `Version: ${this.promptRefValue}`
        : `Label: ${this.promptRefValue}`;
      parts.push(refLabel);
    }
    if (this.startedAt) {
      parts.push(`Started: ${new Date(this.startedAt).toLocaleString()}`);
    }
    if (this.finishedAt) {
      parts.push(`Finished: ${new Date(this.finishedAt).toLocaleString()}`);
    }
    return parts.join('\n');
  }

  private getStatusIcon(): vscode.ThemeIcon {
    switch (this.status) {
      case 'done':
        return new vscode.ThemeIcon('check', new vscode.ThemeColor('testing.iconPassed'));
      case 'failed':
        return new vscode.ThemeIcon('error', new vscode.ThemeColor('testing.iconFailed'));
      case 'running':
        return new vscode.ThemeIcon('sync~spin');
      case 'pending':
        return new vscode.ThemeIcon('clock');
      default:
        return new vscode.ThemeIcon('circle-outline');
    }
  }
}
