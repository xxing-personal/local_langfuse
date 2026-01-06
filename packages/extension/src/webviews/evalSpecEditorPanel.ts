import * as vscode from 'vscode';
import { DatabaseService, PromptLabelWithVersion } from '../services/database';
import { getWebviewHtml } from './common/utils';
import type { Prompt, Dataset, EvalSpec } from '@local-promptops/core';

interface PromptMetadata {
  id: string;
  name: string;
  labels: PromptLabelWithVersion[];
  latestVersion: number;
}

interface DatasetMetadata {
  id: string;
  name: string;
}

interface EditorMetadata {
  datasets: DatasetMetadata[];
  prompts: PromptMetadata[];
}

export class EvalSpecEditorPanel {
  public static currentPanel: EvalSpecEditorPanel | undefined;
  public static readonly viewType = 'promptops.evalSpecEditor';

  private readonly _panel: vscode.WebviewPanel;
  private readonly _extensionUri: vscode.Uri;
  private _disposables: vscode.Disposable[] = [];
  private _specId: string | undefined;
  private _mode: 'new' | 'edit';

  public static createOrShow(
    extensionUri: vscode.Uri,
    dbService: DatabaseService,
    specId?: string
  ) {
    const column = vscode.window.activeTextEditor?.viewColumn;

    // If we already have a panel, show it and update for the new spec
    if (EvalSpecEditorPanel.currentPanel) {
      EvalSpecEditorPanel.currentPanel._panel.reveal(column);
      EvalSpecEditorPanel.currentPanel._specId = specId;
      EvalSpecEditorPanel.currentPanel._mode = specId ? 'edit' : 'new';
      EvalSpecEditorPanel.currentPanel._update();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      EvalSpecEditorPanel.viewType,
      specId ? 'Edit Eval Spec' : 'New Eval Spec',
      column || vscode.ViewColumn.One,
      {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.joinPath(extensionUri, 'dist', 'webviews')],
        retainContextWhenHidden: true,
      }
    );

    EvalSpecEditorPanel.currentPanel = new EvalSpecEditorPanel(
      panel,
      extensionUri,
      dbService,
      specId
    );
  }

  private constructor(
    panel: vscode.WebviewPanel,
    extensionUri: vscode.Uri,
    private readonly dbService: DatabaseService,
    specId?: string
  ) {
    this._panel = panel;
    this._extensionUri = extensionUri;
    this._specId = specId;
    this._mode = specId ? 'edit' : 'new';

    // Set the webview's initial HTML content
    this._update();

    // Listen for when the panel is disposed
    this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

    // Handle messages from the webview
    this._panel.webview.onDidReceiveMessage(
      message => this._handleMessage(message),
      null,
      this._disposables
    );
  }

  private _handleMessage(message: { command: string; name?: string; specYaml?: string; promptId?: string }) {
    switch (message.command) {
      case 'ready':
        this._sendSpecData();
        this._sendMetadata();
        break;

      case 'getPromptLabels':
        if (message.promptId) {
          this._sendPromptLabels(message.promptId);
        }
        break;

      case 'save':
        if (message.name && message.specYaml) {
          this._saveSpec(message.name, message.specYaml);
        }
        break;

      case 'delete':
        this._deleteSpec();
        break;

      case 'runEval':
        this._runEval();
        break;
    }
  }

  private _sendSpecData() {
    if (this._mode === 'edit' && this._specId) {
      const spec = this.dbService.getEvalSpecById(this._specId);
      this._panel.webview.postMessage({
        command: 'specData',
        data: spec ? {
          id: spec.id,
          name: spec.name,
          specYaml: spec.specYaml,
        } : null,
        mode: this._mode,
      });
    } else {
      this._panel.webview.postMessage({
        command: 'specData',
        data: null,
        mode: 'new',
      });
    }
  }

  private _sendMetadata() {
    const datasets = this.dbService.listDatasets();
    const prompts = this.dbService.listPrompts();

    const promptMetadata: PromptMetadata[] = prompts.map(p => {
      const versions = this.dbService.getPromptVersions(p.id);
      const labels = this.dbService.getPromptLabels(p.id);
      return {
        id: p.id,
        name: p.name,
        labels,
        latestVersion: versions.length > 0 ? versions[0].versionInt : 1,
      };
    });

    const metadata: EditorMetadata = {
      datasets: datasets.map(d => ({ id: d.id, name: d.name })),
      prompts: promptMetadata,
    };

    this._panel.webview.postMessage({
      command: 'metadata',
      data: metadata,
    });
  }

  private _sendPromptLabels(promptId: string) {
    const labels = this.dbService.getPromptLabels(promptId);
    this._panel.webview.postMessage({
      command: 'promptLabels',
      promptId,
      labels,
    });
  }

  private async _saveSpec(name: string, specYaml: string) {
    try {
      // Validate name uniqueness for new specs or name changes
      if (this._mode === 'new') {
        const existing = this.dbService.getEvalSpec(name);
        if (existing) {
          this._panel.webview.postMessage({
            command: 'saveError',
            error: `An eval spec named "${name}" already exists.`,
          });
          return;
        }
      }

      let specId: string;
      if (this._mode === 'new') {
        specId = this.dbService.createEvalSpec(name, specYaml);
        this._specId = specId;
        this._mode = 'edit';
        this._panel.title = 'Edit Eval Spec';
      } else {
        specId = this._specId!;
        this.dbService.updateEvalSpec(specId, specYaml);
      }

      this._panel.webview.postMessage({
        command: 'saveSuccess',
        specId,
      });

      vscode.window.showInformationMessage(`Eval spec "${name}" saved successfully.`);
    } catch (error) {
      this._panel.webview.postMessage({
        command: 'saveError',
        error: (error as Error).message,
      });
    }
  }

  private async _deleteSpec() {
    if (!this._specId) {
      vscode.window.showErrorMessage('Cannot delete: spec has not been saved yet.');
      return;
    }

    const spec = this.dbService.getEvalSpecById(this._specId);
    if (!spec) {
      vscode.window.showErrorMessage('Spec not found.');
      return;
    }

    const answer = await vscode.window.showWarningMessage(
      `Delete eval spec "${spec.name}"? This will also delete all associated runs and results. This cannot be undone.`,
      { modal: true },
      'Delete'
    );

    if (answer !== 'Delete') {
      return;
    }

    try {
      this.dbService.deleteEvalSpec(this._specId);
      vscode.window.showInformationMessage(`Eval spec "${spec.name}" deleted.`);
      this._panel.webview.postMessage({ command: 'deleted' });
      this.dispose();
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to delete: ${(error as Error).message}`);
    }
  }

  private _runEval() {
    if (!this._specId) {
      vscode.window.showErrorMessage('Please save the spec before running.');
      return;
    }

    const spec = this.dbService.getEvalSpecById(this._specId);
    if (!spec) {
      vscode.window.showErrorMessage('Spec not found.');
      return;
    }

    // Trigger the existing eval.run command
    vscode.commands.executeCommand('promptops.eval.run', {
      specId: spec.id,
      name: spec.name,
    });
  }

  private _update() {
    this._panel.title = this._mode === 'edit' ? 'Edit Eval Spec' : 'New Eval Spec';
    this._panel.webview.html = getWebviewHtml(
      this._panel.webview,
      this._extensionUri,
      this._panel.title,
      ['dist', 'webviews', 'evalSpecEditor', 'index.js']
    );
  }

  public dispose() {
    EvalSpecEditorPanel.currentPanel = undefined;

    this._panel.dispose();

    while (this._disposables.length) {
      const x = this._disposables.pop();
      if (x) {
        x.dispose();
      }
    }
  }
}
