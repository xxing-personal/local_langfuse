import * as vscode from 'vscode';
import { DatabaseService } from '../services/database.js';
import { createPromptUri } from '../filesystem/provider.js';

type PromptTreeItem = PromptItem | VersionItem | LabelItem | ArchivedSectionItem;

export class PromptsTreeProvider implements vscode.TreeDataProvider<PromptTreeItem> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<PromptTreeItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(private readonly dbService: DatabaseService) {
    // Refresh when database changes
    dbService.onDidChange(() => this.refresh());
  }

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: PromptTreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: PromptTreeItem): PromptTreeItem[] {
    if (!this.dbService.isConnected) {
      return [];
    }

    if (!element) {
      // Root level: list all prompts
      const prompts = this.dbService.listPrompts();
      return prompts.map((p) => new PromptItem(p.id, p.name, p.type, p.description ?? undefined));
    }

    if (element instanceof PromptItem) {
      // Prompt level: show labels, active versions, and archived section
      const items: PromptTreeItem[] = [];

      // Get labels
      const labels = this.dbService.getPromptLabels(element.promptId);
      for (const label of labels) {
        items.push(new LabelItem(element.promptId, element.name, label.label, label.versionInt));
      }

      // Get active (non-archived) versions
      const activeVersions = this.dbService.getActivePromptVersions(element.promptId);
      for (const version of activeVersions) {
        items.push(new VersionItem(element.promptId, element.name, version.versionInt, version.id));
      }

      // Add archived section if there are archived versions
      const archivedVersions = this.dbService.getArchivedPromptVersions(element.promptId);
      if (archivedVersions.length > 0) {
        items.push(new ArchivedSectionItem(element.promptId, element.name, archivedVersions.length));
      }

      return items;
    }

    if (element instanceof ArchivedSectionItem) {
      // Show archived versions
      const archivedVersions = this.dbService.getArchivedPromptVersions(element.promptId);
      return archivedVersions.map(v => new VersionItem(element.promptId, element.promptName, v.versionInt, v.id, true));
    }

    return [];
  }

  getParent(element: PromptTreeItem): PromptTreeItem | null {
    if (element instanceof VersionItem || element instanceof LabelItem) {
      const prompt = this.dbService.getPrompt(element.promptName);
      if (prompt) {
        return new PromptItem(prompt.id, prompt.name, prompt.type, prompt.description ?? undefined);
      }
    }
    return null;
  }
}

class PromptItem extends vscode.TreeItem {
  constructor(
    public readonly promptId: string,
    public readonly name: string,
    public readonly type: 'text' | 'chat',
    public readonly desc?: string
  ) {
    super(name, vscode.TreeItemCollapsibleState.Collapsed);

    this.contextValue = 'prompt';
    this.tooltip = desc || `${type} prompt`;
    this.iconPath = new vscode.ThemeIcon(type === 'chat' ? 'comment-discussion' : 'file-text');

    // Open latest version on click
    this.command = {
      command: 'promptops.prompt.open',
      title: 'Open Prompt',
      arguments: [this],
    };
  }
}

class VersionItem extends vscode.TreeItem {
  constructor(
    public readonly promptId: string,
    public readonly promptName: string,
    public readonly versionInt: number,
    public readonly versionId: string,
    public readonly isArchived: boolean = false
  ) {
    super(`v${versionInt}`, vscode.TreeItemCollapsibleState.None);

    this.contextValue = isArchived ? 'promptVersionArchived' : 'promptVersion';
    this.tooltip = isArchived ? `Version ${versionInt} (archived)` : `Version ${versionInt}`;
    this.iconPath = new vscode.ThemeIcon(
      isArchived ? 'archive' : 'versions',
      isArchived ? new vscode.ThemeColor('disabledForeground') : undefined
    );

    if (isArchived) {
      this.description = '(archived)';
    }

    // Open specific version
    this.command = {
      command: 'vscode.open',
      title: 'Open Version',
      arguments: [createPromptUri(promptName, `v${versionInt}`)],
    };
  }
}

class ArchivedSectionItem extends vscode.TreeItem {
  constructor(
    public readonly promptId: string,
    public readonly promptName: string,
    public readonly count: number
  ) {
    super(`Archived (${count})`, vscode.TreeItemCollapsibleState.Collapsed);

    this.contextValue = 'archivedSection';
    this.tooltip = `${count} archived version(s)`;
    this.iconPath = new vscode.ThemeIcon('archive');
  }
}

class LabelItem extends vscode.TreeItem {
  constructor(
    public readonly promptId: string,
    public readonly promptName: string,
    public readonly labelName: string,
    public readonly versionInt: number
  ) {
    super(labelName, vscode.TreeItemCollapsibleState.None);

    this.contextValue = 'promptLabel';
    this.description = `v${versionInt}`;
    this.tooltip = `Label "${labelName}" points to version ${versionInt}`;

    // Color based on label name
    const iconColor = this.getLabelColor(labelName);
    this.iconPath = new vscode.ThemeIcon('tag', iconColor);

    // Open labeled version
    this.command = {
      command: 'vscode.open',
      title: 'Open Labeled Version',
      arguments: [createPromptUri(promptName, labelName)],
    };
  }

  private getLabelColor(label: string): vscode.ThemeColor | undefined {
    switch (label.toLowerCase()) {
      case 'production':
      case 'prod':
        return new vscode.ThemeColor('promptops.label.production');
      case 'staging':
      case 'stage':
        return new vscode.ThemeColor('promptops.label.staging');
      case 'development':
      case 'dev':
        return new vscode.ThemeColor('promptops.label.development');
      default:
        return undefined;
    }
  }
}
