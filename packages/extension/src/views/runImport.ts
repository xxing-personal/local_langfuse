import * as vscode from 'vscode';
import type { ParsedRunRecord, ParseSummary } from '@local-promptops/core';

type RunImportTreeItem = RunImportGroupItem | RunImportItem;

/**
 * Format a timestamp for display.
 */
function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Tree item representing a run in the import view.
 */
export class RunImportItem extends vscode.TreeItem {
  public checked: boolean;

  constructor(public readonly parsed: ParsedRunRecord, checked: boolean = false) {
    const record = parsed.record;
    const resolution = parsed.resolution;

    // Label format: "lineNumber. promptName - timestamp - latency"
    const label = record
      ? `${parsed.lineNumber}. ${record.prompt.name} - ${formatTime(record.started_at)} - ${record.latency_ms ?? '-'}ms`
      : `Line ${parsed.lineNumber}: Parse Error`;

    super(label, vscode.TreeItemCollapsibleState.None);

    this.checked = checked;

    // Set icon based on status
    if (parsed.parseError) {
      this.iconPath = new vscode.ThemeIcon(
        'error',
        new vscode.ThemeColor('errorForeground')
      );
      this.description = parsed.parseError.substring(0, 40);
      this.contextValue = 'runImportItem.error';
    } else if (resolution?.status === 'ready') {
      this.iconPath = this.checked
        ? new vscode.ThemeIcon(
            'check',
            new vscode.ThemeColor('testing.iconPassed')
          )
        : new vscode.ThemeIcon('circle-outline');
      this.description = `v${resolution.versionInt}`;
      this.contextValue = 'runImportItem.ready';

      // Click to toggle selection
      this.command = {
        command: 'promptops.runImport.toggleItem',
        title: 'Toggle Selection',
        arguments: [this],
      };
    } else if (resolution?.status === 'warning') {
      this.iconPath = new vscode.ThemeIcon(
        'warning',
        new vscode.ThemeColor('problemsWarningIcon.foreground')
      );
      this.description = resolution.warning?.substring(0, 30);
      this.contextValue = 'runImportItem.warning';
    }

    // Tooltip with more details
    if (record) {
      const tooltipParts = [
        `Line: ${parsed.lineNumber}`,
        `Prompt: ${record.prompt.name}`,
        `Ref: ${record.prompt.ref ?? 'production'}`,
        `Time: ${record.started_at}`,
      ];

      if (record.latency_ms !== undefined) {
        tooltipParts.push(`Latency: ${record.latency_ms}ms`);
      }

      if (resolution?.status === 'ready') {
        tooltipParts.push(`Resolves to: v${resolution.versionInt}`);
      } else if (resolution?.warning) {
        tooltipParts.push(`Warning: ${resolution.warning}`);
      }

      this.tooltip = tooltipParts.join('\n');
    } else if (parsed.parseError) {
      this.tooltip = `Parse Error: ${parsed.parseError}`;
    }
  }
}

/**
 * Group header for categorizing runs by status.
 */
export class RunImportGroupItem extends vscode.TreeItem {
  constructor(
    public readonly groupType: 'ready' | 'warning' | 'error',
    public readonly items: RunImportItem[],
    public readonly count: number
  ) {
    const labels = {
      ready: `Ready to Import (${count})`,
      warning: `Warnings (${count})`,
      error: `Parse Errors (${count})`,
    };

    super(labels[groupType], vscode.TreeItemCollapsibleState.Expanded);

    const icons = {
      ready: new vscode.ThemeIcon(
        'check-all',
        new vscode.ThemeColor('testing.iconPassed')
      ),
      warning: new vscode.ThemeIcon(
        'warning',
        new vscode.ThemeColor('problemsWarningIcon.foreground')
      ),
      error: new vscode.ThemeIcon(
        'error',
        new vscode.ThemeColor('errorForeground')
      ),
    };

    this.iconPath = icons[groupType];
    this.contextValue = `runImportGroup.${groupType}`;
  }
}

/**
 * Tree data provider for the run import view.
 */
export class RunImportTreeProvider
  implements vscode.TreeDataProvider<RunImportTreeItem>
{
  private _onDidChangeTreeData = new vscode.EventEmitter<
    RunImportTreeItem | undefined
  >();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private records: ParsedRunRecord[] = [];
  private items: Map<number, RunImportItem> = new Map();
  private filePath: string = '';

  /**
   * Load parsed records for import preview.
   */
  loadRecords(filePath: string, records: ParsedRunRecord[]): void {
    this.filePath = filePath;
    this.records = records;
    this.items.clear();

    // Create items with default selection (all ready items checked)
    for (const r of records) {
      const checked = r.resolution?.status === 'ready';
      this.items.set(r.lineNumber, new RunImportItem(r, checked));
    }

    this._onDidChangeTreeData.fire(undefined);
  }

  /**
   * Toggle selection for an item.
   */
  toggleItem(item: RunImportItem): void {
    const stored = this.items.get(item.parsed.lineNumber);
    if (stored) {
      stored.checked = !stored.checked;
      this._onDidChangeTreeData.fire(stored);
    }
  }

  /**
   * Select all ready items.
   */
  selectAllReady(): void {
    for (const item of this.items.values()) {
      if (item.parsed.resolution?.status === 'ready') {
        item.checked = true;
      }
    }
    this._onDidChangeTreeData.fire(undefined);
  }

  /**
   * Deselect all items.
   */
  deselectAll(): void {
    for (const item of this.items.values()) {
      item.checked = false;
    }
    this._onDidChangeTreeData.fire(undefined);
  }

  /**
   * Get selected line numbers for import.
   */
  getSelectedLineNumbers(): Set<number> {
    const selected = new Set<number>();
    for (const [lineNum, item] of this.items) {
      if (item.checked) {
        selected.add(lineNum);
      }
    }
    return selected;
  }

  /**
   * Get the loaded records.
   */
  getRecords(): ParsedRunRecord[] {
    return this.records;
  }

  /**
   * Get summary of current state.
   */
  getSummary(): ParseSummary & { selected: number } {
    let parseErrors = 0;
    let ready = 0;
    let warnings = 0;
    let selected = 0;

    for (const r of this.records) {
      if (r.parseError) {
        parseErrors++;
      } else if (r.resolution) {
        if (r.resolution.status === 'ready') ready++;
        else if (r.resolution.status === 'warning') warnings++;
      }
    }

    for (const item of this.items.values()) {
      if (item.checked) {
        selected++;
      }
    }

    return {
      total: this.records.length,
      valid: this.records.filter((r) => r.record).length,
      parseErrors,
      ready,
      warnings,
      selected,
    };
  }

  /**
   * Get the loaded file path.
   */
  getFilePath(): string {
    return this.filePath;
  }

  /**
   * Clear the view.
   */
  clear(): void {
    this.records = [];
    this.items.clear();
    this.filePath = '';
    this._onDidChangeTreeData.fire(undefined);
  }

  /**
   * Check if there's data loaded.
   */
  hasData(): boolean {
    return this.records.length > 0;
  }

  // TreeDataProvider implementation

  getTreeItem(element: RunImportTreeItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: RunImportTreeItem): RunImportTreeItem[] {
    if (!element) {
      // Root level: return groups
      const ready: RunImportItem[] = [];
      const warnings: RunImportItem[] = [];
      const errors: RunImportItem[] = [];

      for (const item of this.items.values()) {
        if (item.parsed.parseError) {
          errors.push(item);
        } else if (item.parsed.resolution?.status === 'ready') {
          ready.push(item);
        } else {
          warnings.push(item);
        }
      }

      const groups: RunImportGroupItem[] = [];
      if (ready.length > 0) {
        groups.push(new RunImportGroupItem('ready', ready, ready.length));
      }
      if (warnings.length > 0) {
        groups.push(
          new RunImportGroupItem('warning', warnings, warnings.length)
        );
      }
      if (errors.length > 0) {
        groups.push(new RunImportGroupItem('error', errors, errors.length));
      }

      return groups;
    }

    if (element instanceof RunImportGroupItem) {
      return element.items;
    }

    return [];
  }
}
