import * as vscode from 'vscode';
import { extractVariables } from '@local-promptops/core';

export class VariableDecorationProvider implements vscode.Disposable {
  private readonly decorationType: vscode.TextEditorDecorationType;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly statsService?: any) { // Type as any for now to avoid circular dependency issues if not exported
    this.decorationType = vscode.window.createTextEditorDecorationType({
      color: new vscode.ThemeColor('promptops.variable.foreground'),
      backgroundColor: new vscode.ThemeColor('promptops.variable.background'),
      borderRadius: '3px',
    });

    // Update decorations when active editor changes
    this.disposables.push(
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (editor) {
          this.updateDecorations(editor);
        }
      })
    );

    // Update decorations when document changes
    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument((event) => {
        const editor = vscode.window.activeTextEditor;
        if (editor && event.document === editor.document) {
          this.updateDecorations(editor);
        }
      })
    );

    // Initial update
    if (vscode.window.activeTextEditor) {
      this.updateDecorations(vscode.window.activeTextEditor);
    }
  }

  private updateDecorations(editor: vscode.TextEditor): void {
    if (editor.document.languageId !== 'promptmd' && !editor.document.uri.scheme.startsWith('promptdb')) {
      editor.setDecorations(this.decorationType, []);
      return;
    }

    const text = editor.document.getText();
    const decorations: vscode.DecorationOptions[] = [];

    // Extract prompt name if possible to query stats
    let promptName: string | undefined;
    const nameMatch = text.match(/^name:\s*(.+)$/m);
    if (nameMatch) {
      promptName = nameMatch[1].trim();
    }

    // Match template variables: {{variable}}, {{variable.path}}, etc.
    const variableRegex = /\{\{([^}]+)\}\}/g;
    let match;

    while ((match = variableRegex.exec(text)) !== null) {
      const startPos = editor.document.positionAt(match.index);
      const endPos = editor.document.positionAt(match.index + match[0].length);
      const range = new vscode.Range(startPos, endPos);

      const variableName = match[1].trim();
      const hoverMessage = new vscode.MarkdownString();
      hoverMessage.appendMarkdown(`**Variable:** \`${variableName}\`\n\n`);
      hoverMessage.appendMarkdown('Template variable that will be replaced at runtime.');

      if (this.statsService && promptName) {
        try {
          const samples = this.statsService.getVariableSamples(promptName, variableName);
          if (samples.length > 0) {
            hoverMessage.appendMarkdown('\n\n**Recent Run Values:**\n');
            samples.forEach((s: string) => hoverMessage.appendMarkdown(`- \`${s}\`\n`));
          }
        } catch (e) {
          // ignore
        }
      }

      decorations.push({
        range,
        hoverMessage,
      });
    }

    editor.setDecorations(this.decorationType, decorations);
  }

  dispose(): void {
    this.decorationType.dispose();
    this.disposables.forEach((d) => d.dispose());
  }
}

/**
 * Gets all variables used in a prompt template.
 */
export function getPromptVariables(content: string): string[] {
  try {
    return extractVariables(content);
  } catch {
    // Fall back to simple regex extraction
    const variables = new Set<string>();
    const regex = /\{\{([^}]+)\}\}/g;
    let match;

    while ((match = regex.exec(content)) !== null) {
      const varName = match[1].trim().split('.')[0].split(' ')[0];
      if (varName && !varName.startsWith('#') && !varName.startsWith('/')) {
        variables.add(varName);
      }
    }

    return Array.from(variables);
  }
}
