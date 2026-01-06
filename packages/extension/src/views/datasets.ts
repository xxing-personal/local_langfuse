import * as vscode from 'vscode';
import * as fs from 'fs';
import { DatabaseService } from '../services/database.js';
import { createDatasetUri } from '../filesystem/provider.js';

export class DatasetsTreeProvider implements vscode.TreeDataProvider<DatasetItem> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<DatasetItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(private readonly dbService: DatabaseService) {
    dbService.onDidChange(() => this.refresh());
  }

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: DatasetItem): vscode.TreeItem {
    return element;
  }

  getChildren(element?: DatasetItem): DatasetItem[] {
    if (!this.dbService.isConnected) {
      return [];
    }

    if (!element) {
      const datasets = this.dbService.listDatasets();
      return datasets.map((d) => new DatasetItem(d.id, d.name, d.storageKind, this.getRowCount(d)));
    }

    return [];
  }

  private getRowCount(dataset: { blob?: Buffer | null; path?: string | null; storageKind: string }): number {
    // Handle both blob and path-based datasets
    let content = '';

    if (dataset.storageKind === 'blob' && dataset.blob) {
      content = dataset.blob.toString('utf8');
    } else if (dataset.storageKind === 'path' && dataset.path) {
      try {
        content = fs.readFileSync(dataset.path, 'utf8');
      } catch {
        return 0; // File not readable
      }
    }

    return content.split('\n').filter((line: string) => line.trim()).length;
  }
}

class DatasetItem extends vscode.TreeItem {
  constructor(
    public readonly datasetId: string,
    public readonly name: string,
    public readonly storageKind: string,
    public readonly rowCount?: number
  ) {
    super(name, vscode.TreeItemCollapsibleState.None);

    this.contextValue = 'dataset';
    this.description = rowCount !== undefined ? `${rowCount} rows` : storageKind;
    this.tooltip = `Dataset: ${name}`;
    this.iconPath = new vscode.ThemeIcon('database');

    this.command = {
      command: 'promptops.dataset.preview',
      title: 'Preview Dataset',
      arguments: [{ datasetId: datasetId, name: name }],
    };
  }
}
