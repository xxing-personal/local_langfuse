import * as vscode from 'vscode';
import { DatabaseService } from '../services/database.js';
import { parsePromptFile } from '@local-promptops/core';
import { getPromptVariables } from './decorations.js';

export class PromptCodeLensProvider implements vscode.CodeLensProvider {
  private readonly _onDidChangeCodeLenses = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this._onDidChangeCodeLenses.event;

  constructor(private readonly dbService: DatabaseService) {
    dbService.onDidChange(() => this._onDidChangeCodeLenses.fire());
  }

  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    if (document.languageId !== 'promptmd' && !document.uri.path.endsWith('.prompt.md')) {
      return [];
    }

    const lenses: vscode.CodeLens[] = [];
    const text = document.getText();

    try {
      const parsed = parsePromptFile(text);
      const promptName = parsed.config.name;

      // CodeLens at the top of the file
      const topRange = new vscode.Range(0, 0, 0, 0);

      // Show prompt info
      if (promptName && this.dbService.isConnected) {
        const prompt = this.dbService.getPrompt(promptName);
        if (prompt) {
          const versions = this.dbService.getPromptVersions(prompt.id);
          const labels = this.dbService.getPromptLabels(prompt.id);

          // Version count
          lenses.push(
            new vscode.CodeLens(topRange, {
              title: `${versions.length} version${versions.length !== 1 ? 's' : ''}`,
              command: 'promptops.prompt.compare',
              arguments: [promptName],
              tooltip: 'Compare versions',
            })
          );

          // Labels
          if (labels.length > 0) {
            const labelText = labels.map((l) => l.label).join(', ');
            lenses.push(
              new vscode.CodeLens(topRange, {
                title: `Labels: ${labelText}`,
                command: 'promptops.prompt.setLabel',
                arguments: [promptName],
                tooltip: 'Manage labels',
              })
            );
          } else {
            lenses.push(
              new vscode.CodeLens(topRange, {
                title: 'Add label',
                command: 'promptops.prompt.setLabel',
                arguments: [promptName],
                tooltip: 'Assign a label to this version',
              })
            );
          }
        }
      }

      // Variables lens
      const variables = getPromptVariables(parsed.content);
      if (variables.length > 0) {
        lenses.push(
          new vscode.CodeLens(topRange, {
            title: `Variables: ${variables.join(', ')}`,
            command: '',
            tooltip: 'Template variables used in this prompt',
          })
        );
      }

      // Preview/Test lens
      lenses.push(
        new vscode.CodeLens(topRange, {
          title: 'Preview',
          command: 'promptops.prompt.preview',
          arguments: [document.uri],
          tooltip: 'Preview prompt with sample variables',
        })
      );

    } catch {
      // Not a valid prompt file
    }

    return lenses;
  }
}
