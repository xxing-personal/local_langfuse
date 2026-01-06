import * as vscode from 'vscode';
import { DatabaseService } from '../services/database';
import { getWebviewHtml } from './common/utils';
import type { EvalRun, EvalItemResult } from '@local-promptops/core';

interface RunSummary {
  id: string;
  promptRefType: string;
  promptRefValue: string;
  status: string;
  startedAt: string | null;
  datasetId: string;
  summary: {
    totalRows?: number;
    successRows?: number;
    errorRows?: number;
    scores?: Record<string, { mean: number; passRate: number; count: number }>;
  } | null;
}

interface AlignedRow {
  rowIndex: number;
  input: unknown;
  results: Record<string, EvalItemResult | null>;
}

interface ComparisonData {
  runs: RunSummary[];
  datasetMismatch: boolean;
  warning?: string;
}

interface PageData {
  rows: AlignedRow[];
  page: number;
  totalPages: number;
  totalRows: number;
}

export class EvalComparisonPanel {
  public static currentPanel: EvalComparisonPanel | undefined;
  public static readonly viewType = 'promptops.evalComparison';

  private readonly _panel: vscode.WebviewPanel;
  private readonly _extensionUri: vscode.Uri;
  private _disposables: vscode.Disposable[] = [];
  private _runIds: string[];
  private _runs: EvalRun[] = [];

  public static createOrShow(
    extensionUri: vscode.Uri,
    dbService: DatabaseService,
    runIds: string[]
  ) {
    const column = vscode.window.activeTextEditor?.viewColumn;

    // Singleton panel - update runIds if exists
    if (EvalComparisonPanel.currentPanel) {
      EvalComparisonPanel.currentPanel._runIds = runIds;
      EvalComparisonPanel.currentPanel._panel.reveal(column);
      EvalComparisonPanel.currentPanel._loadRuns();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      EvalComparisonPanel.viewType,
      'Compare Eval Runs',
      column || vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'dist', 'webviews')],
        retainContextWhenHidden: true,
      }
    );

    EvalComparisonPanel.currentPanel = new EvalComparisonPanel(
      panel,
      extensionUri,
      dbService,
      runIds
    );
  }

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    private readonly dbService: DatabaseService,
    runIds: string[]
  ) {
    this._panel = panel;
    this._extensionUri = extensionUri;
    this._runIds = runIds;

    this._update();

    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

    this._panel.webview.onDidReceiveMessage(
      message => this._handleMessage(message),
      null,
      this._disposables
    );
  }

  private _handleMessage(message: { command: string; page?: number; pageSize?: number }) {
    switch (message.command) {
      case 'ready':
        this._loadRuns();
        break;
      case 'getPage':
        if (message.page !== undefined && message.pageSize !== undefined) {
          this._sendPage(message.page, message.pageSize);
        }
        break;
    }
  }

  private _loadRuns() {
    this._runs = this._runIds
      .map(id => this.dbService.getEvalRun(id))
      .filter((r): r is EvalRun => r !== undefined);

    this._sendComparisonData();
  }

  private _sendComparisonData() {
    // Check for dataset mismatch
    const datasetIds = new Set(this._runs.map(r => r.datasetId));
    const datasetMismatch = datasetIds.size > 1;

    const runs: RunSummary[] = this._runs.map(r => ({
      id: r.id,
      promptRefType: r.promptRefType,
      promptRefValue: r.promptRefValue,
      status: r.status,
      startedAt: r.startedAt,
      datasetId: r.datasetId,
      summary: r.summaryJson ? JSON.parse(r.summaryJson) : null,
    }));

    const data: ComparisonData = {
      runs,
      datasetMismatch,
      warning: datasetMismatch
        ? 'Runs use different datasets - row-level comparison disabled'
        : undefined,
    };

    this._panel.webview.postMessage({
      command: 'comparisonData',
      data,
    });
  }

  private _sendPage(page: number, pageSize: number) {
    if (this._runs.length === 0) {
      this._panel.webview.postMessage({
        command: 'pageData',
        data: { rows: [], page: 0, totalPages: 0, totalRows: 0 },
      });
      return;
    }

    // Use first run as anchor for pagination
    const anchorRunId = this._runs[0].id;
    const { rowIndices, total } = this.dbService.getRowIndicesPaginated(anchorRunId, {
      page,
      pageSize,
    });

    // Fetch results for these row indices from all runs
    const allResults: Record<string, EvalItemResult[]> = {};
    for (const run of this._runs) {
      allResults[run.id] = this.dbService.getResultsByRowIndices(run.id, rowIndices);
    }

    // Align results by row index
    const rows: AlignedRow[] = rowIndices.map(rowIndex => {
      const row: AlignedRow = {
        rowIndex,
        input: null,
        results: {},
      };

      for (const [runId, results] of Object.entries(allResults)) {
        const result = results.find(r => r.rowIndex === rowIndex) || null;
        row.results[runId] = result;

        // Use first available input as canonical
        if (!row.input && result?.inputJson) {
          try {
            row.input = JSON.parse(result.inputJson);
          } catch {
            row.input = result.inputJson;
          }
        }
      }

      return row;
    });

    const pageData: PageData = {
      rows,
      page,
      totalPages: Math.ceil(total / pageSize),
      totalRows: total,
    };

    this._panel.webview.postMessage({
      command: 'pageData',
      data: pageData,
    });
  }

  private _update() {
    this._panel.title = 'Compare Eval Runs';
    this._panel.webview.html = getWebviewHtml(
      this._panel.webview,
      this._extensionUri,
      'Compare Eval Runs',
      ['dist', 'webviews', 'evalComparison', 'index.js']
    );
  }

  public dispose() {
    EvalComparisonPanel.currentPanel = undefined;

    this._panel.dispose();

    while (this._disposables.length) {
      const x = this._disposables.pop();
      if (x) {
        x.dispose();
      }
    }
  }
}
