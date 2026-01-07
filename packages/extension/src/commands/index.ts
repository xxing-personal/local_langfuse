import * as vscode from 'vscode';
import * as fs from 'fs';
import { DatabaseService } from '../services/database.js';
import { PromptsTreeProvider } from '../views/prompts.js';
import { DatasetsTreeProvider } from '../views/datasets.js';
import { EvalsTreeProvider } from '../views/evals.js';
import { RunsTreeProvider } from '../views/runs.js';
import { RunImportTreeProvider, RunImportItem } from '../views/runImport.js';
import { createPromptUri } from '../filesystem/provider.js';
import { parsePromptFile, serializePromptFile, parseRunsJsonl, parseDatasetJsonl, RunQueries, parseYamlPromptFile, listYamlPrompts, isYamlPromptFile, isPromptFile } from '../utils/index.js';
import { PythonBridge } from '../services/pythonBridge.js';
import { join } from 'path';
import { EvalResultsPanel } from '../webviews/evalResultsPanel.js';
import { EvalSpecEditorPanel } from '../webviews/evalSpecEditorPanel.js';
import { DatasetViewerPanel } from '../webviews/datasetViewerPanel.js';
import {
  getEvalModelQuickPickItems,
  getFilteredEvalModelQuickPickItems,
  detectRequiredCapabilities,
  describeRequiredCapabilities,
} from '../shared/llmModels.js';

interface TreeProviders {
  prompts: PromptsTreeProvider;
  datasets: DatasetsTreeProvider;
  evals: EvalsTreeProvider;
  runs: RunsTreeProvider;
  runImport: RunImportTreeProvider;
}

export function registerCommands(
  context: vscode.ExtensionContext,
  dbService: DatabaseService,
  providers: TreeProviders
): void {
  // Initialize database
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.init', async () => {
      const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
      if (!workspaceFolder) {
        vscode.window.showErrorMessage('No workspace folder open');
        return;
      }

      const config = vscode.workspace.getConfiguration('promptops');
      const dbPath = config.get<string>('databasePath', '.promptops/prompts.db');
      const fullPath = join(workspaceFolder.uri.fsPath, dbPath);

      try {
        await dbService.initialize(fullPath);
        vscode.commands.executeCommand('setContext', 'promptops.initialized', true);
        vscode.window.showInformationMessage(`PromptOps database initialized at ${dbPath}`);
        refreshAll(providers);
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to initialize database: ${(error as Error).message}`);
      }
    })
  );

  // Refresh all views (also ensure DB connection)
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.refresh', async () => {
      const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
      if (workspaceFolder) {
        const config = vscode.workspace.getConfiguration('promptops');
        const dbPath = config.get<string>('databasePath', '.promptops/prompts.db');
        const fullPath = join(workspaceFolder.uri.fsPath, dbPath);
        try {
          await dbService.reconnect(fullPath);
          vscode.commands.executeCommand('setContext', 'promptops.initialized', true);
        } catch (error) {
          vscode.window.showErrorMessage(
            `Failed to reconnect database at ${dbPath}: ${(error as Error).message}`
          );
        }
      }
      refreshAll(providers);
    })
  );

  // Open prompt
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.open', async (item?: { name: string }) => {
      if (!item) {
        // Quick pick prompt
        const prompts = dbService.listPrompts();
        const selected = await vscode.window.showQuickPick(
          prompts.map((p) => ({
            label: p.name,
            description: p.type,
            detail: p.description || undefined,
          })),
          { placeHolder: 'Select a prompt to open' }
        );

        if (!selected) return;
        item = { name: selected.label };
      }

      const uri = createPromptUri(item.name, 'latest');
      await vscode.window.showTextDocument(uri);
    })
  );

  // Create prompt
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.create', async () => {
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized. Run "PromptOps: Initialize Database" first.');
        return;
      }

      const name = await vscode.window.showInputBox({
        prompt: 'Enter prompt name',
        placeHolder: 'my-prompt',
        validateInput: (value) => {
          if (!value) return 'Name is required';
          if (!/^[a-z][a-z0-9-_]*$/i.test(value)) {
            return 'Name must start with a letter and contain only letters, numbers, hyphens, and underscores';
          }
          if (dbService.getPrompt(value)) {
            return 'A prompt with this name already exists';
          }
          return null;
        },
      });

      if (!name) return;

      const type = await vscode.window.showQuickPick(
        [
          { label: 'text', description: 'Single text template' },
          { label: 'chat', description: 'Chat messages (system/user/assistant)' },
        ],
        { placeHolder: 'Select prompt type' }
      );

      if (!type) return;

      const description = await vscode.window.showInputBox({
        prompt: 'Enter description (optional)',
        placeHolder: 'Brief description of the prompt',
      });

      try {
        const defaultContent = type.label === 'chat'
          ? JSON.stringify([{ role: 'system', content: 'You are a helpful assistant.' }], null, 2)
          : 'Enter your prompt here. Use {{variable}} for template variables.';

        // Pass content directly to createPrompt - it creates both prompt and v1 in one transaction
        dbService.createPrompt(name, type.label as 'text' | 'chat', description, defaultContent);

        const uri = createPromptUri(name, 'latest');
        await vscode.window.showTextDocument(uri);

        vscode.window.showInformationMessage(`Created prompt "${name}"`);
        providers.prompts.refresh();
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to create prompt: ${(error as Error).message}`);
      }
    })
  );

  // Import prompt from file (supports both .prompt.md and .yaml)
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.import', async () => {
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized. Run "PromptOps: Initialize Database" first.');
        return;
      }

      const files = await vscode.window.showOpenDialog({
        canSelectMany: true,
        filters: { 'Prompt Files': ['prompt.md', 'yaml', 'yml', 'md', 'txt'] },
        title: 'Select prompt file(s) to import',
      });

      if (!files || files.length === 0) return;

      let imported = 0;
      for (const file of files) {
        try {
          const content = await vscode.workspace.fs.readFile(file);
          const text = Buffer.from(content).toString('utf8');
          const filePath = file.fsPath;

          if (isYamlPromptFile(filePath)) {
            // YAML file - may contain multiple prompts
            const yamlPrompts = listYamlPrompts(text);
            
            if (yamlPrompts.length === 0) {
              vscode.window.showWarningMessage(`No prompts found in ${filePath}`);
              continue;
            }

            // If multiple prompts, ask which to import
            let promptsToImport: string[] = yamlPrompts;
            if (yamlPrompts.length > 1) {
              const selected = await vscode.window.showQuickPick(
                [{ label: 'All', picked: true }, ...yamlPrompts.map(p => ({ label: p, picked: false }))],
                { 
                  placeHolder: `Select prompts to import from ${file.path.split('/').pop()}`,
                  canPickMany: true 
                }
              );
              if (!selected || selected.length === 0) continue;
              
              if (selected.some(s => s.label === 'All')) {
                promptsToImport = yamlPrompts;
              } else {
                promptsToImport = selected.map(s => s.label);
              }
            }

            // Import selected prompts
            const { prompts: parsedPrompts } = parseYamlPromptFile(text);
            for (const yamlPrompt of parsedPrompts) {
              if (!promptsToImport.includes(yamlPrompt.name)) continue;

              let prompt = dbService.getPrompt(yamlPrompt.name);
              if (!prompt) {
                dbService.createPrompt(
                  yamlPrompt.name,
                  yamlPrompt.type,
                  yamlPrompt.description
                );
                prompt = dbService.getPrompt(yamlPrompt.name)!;
              }

              dbService.createPromptVersion(prompt.id, yamlPrompt.content);
              imported++;
            }
          } else {
            // MD file - single prompt
            const parsed = parsePromptFile(text);

            let prompt = dbService.getPrompt(parsed.config.name);
            if (!prompt) {
              dbService.createPrompt(
                parsed.config.name,
                parsed.config.type,
                parsed.config.description
              );
              prompt = dbService.getPrompt(parsed.config.name)!;
            }

            dbService.createPromptVersion(prompt.id, parsed.content);
            imported++;
          }
        } catch (error) {
          vscode.window.showWarningMessage(`Failed to import ${file.fsPath}: ${(error as Error).message}`);
        }
      }

      if (imported > 0) {
        vscode.window.showInformationMessage(`Imported ${imported} prompt(s)`);
        providers.prompts.refresh();
      }
    })
  );

  // Add prompt from file with message
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.add', async (fileUri?: vscode.Uri) => {
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized. Run "PromptOps: Initialize Database" first.');
        return;
      }

      // Get file path
      let filePath: string;
      if (fileUri) {
        filePath = fileUri.fsPath;
      } else {
        const files = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { 'Prompt Files': ['prompt.md', 'yaml', 'yml', 'md'] },
          title: 'Select prompt file to add',
        });
        if (!files || files.length === 0) return;
        filePath = files[0].fsPath;
      }

      const content = await vscode.workspace.fs.readFile(vscode.Uri.file(filePath));
      const text = Buffer.from(content).toString('utf8');

      // For YAML files, pick which prompt to add
      let promptToImport: string | undefined;
      if (isYamlPromptFile(filePath)) {
        const yamlPrompts = listYamlPrompts(text);
        if (yamlPrompts.length === 0) {
          vscode.window.showErrorMessage('No prompts found in YAML file');
          return;
        }
        if (yamlPrompts.length > 1) {
          const selected = await vscode.window.showQuickPick(
            yamlPrompts.map(p => ({ label: p })),
            { placeHolder: 'Select prompt to add' }
          );
          if (!selected) return;
          promptToImport = selected.label;
        } else {
          promptToImport = yamlPrompts[0];
        }
      }

      // Get version message
      const message = await vscode.window.showInputBox({
        prompt: 'Enter version message (optional)',
        placeHolder: 'e.g., "Updated greeting format"',
      });

      // Optional label
      const label = await vscode.window.showInputBox({
        prompt: 'Set label (optional, press Enter to skip)',
        placeHolder: 'e.g., staging',
      });

      try {
        // Try Python backend first for consistency
        const pythonBridge = new PythonBridge();
        const isBackendRunning = await pythonBridge.isServerRunning();

        if (isBackendRunning) {
          const result = await pythonBridge.addPrompt({
            filePath,
            promptToImport,
            message: message || undefined,
            label: label || undefined,
          });
          vscode.window.showInformationMessage(
            `${result.action === 'created' ? 'Created' : 'Updated'} prompt → version ${result.version_int}`
          );
        } else {
          // Fallback to direct database operations
          let parsed;
          if (isYamlPromptFile(filePath)) {
            const { prompts } = parseYamlPromptFile(text);
            const yamlPrompt = prompts.find(p => p.name === promptToImport);
            if (!yamlPrompt) {
              vscode.window.showErrorMessage(`Prompt "${promptToImport}" not found`);
              return;
            }
            parsed = {
              config: { name: yamlPrompt.name, type: yamlPrompt.type, description: message || yamlPrompt.description },
              content: yamlPrompt.content,
            };
          } else {
            parsed = parsePromptFile(text);
            if (message) {
              parsed.config.description = message;
            }
          }

          let prompt = dbService.getPrompt(parsed.config.name);
          if (!prompt) {
            dbService.createPrompt(
              parsed.config.name,
              parsed.config.type,
              parsed.config.description
            );
            prompt = dbService.getPrompt(parsed.config.name)!;
          }

          const version = dbService.createPromptVersion(prompt.id, parsed.content);

          if (label) {
            dbService.setLabel(prompt.id, label, version.id);
          }

          vscode.window.showInformationMessage(
            `Added prompt "${parsed.config.name}" version ${version.versionInt}`
          );
        }

        providers.prompts.refresh();
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to add prompt: ${(error as Error).message}`);
      }
    })
  );

  // Diff prompt file against database
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.diffFile', async (fileUri?: vscode.Uri) => {
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized. Run "PromptOps: Initialize Database" first.');
        return;
      }

      // Get file path
      let filePath: string;
      if (fileUri) {
        filePath = fileUri.fsPath;
      } else {
        const files = await vscode.window.showOpenDialog({
          canSelectMany: false,
          filters: { 'Prompt Files': ['prompt.md', 'yaml', 'yml', 'md'] },
          title: 'Select prompt file to diff',
        });
        if (!files || files.length === 0) return;
        filePath = files[0].fsPath;
      }

      const content = await vscode.workspace.fs.readFile(vscode.Uri.file(filePath));
      const text = Buffer.from(content).toString('utf8');

      // For YAML files, pick which prompt to diff
      let promptName: string | undefined;
      let fileContent: string;

      if (isYamlPromptFile(filePath)) {
        const yamlPrompts = listYamlPrompts(text);
        if (yamlPrompts.length === 0) {
          vscode.window.showErrorMessage('No prompts found in YAML file');
          return;
        }
        if (yamlPrompts.length > 1) {
          const selected = await vscode.window.showQuickPick(
            yamlPrompts.map(p => ({ label: p })),
            { placeHolder: 'Select prompt to diff' }
          );
          if (!selected) return;
          promptName = selected.label;
        } else {
          promptName = yamlPrompts[0];
        }

        const { prompts } = parseYamlPromptFile(text);
        const yamlPrompt = prompts.find(p => p.name === promptName);
        if (!yamlPrompt) {
          vscode.window.showErrorMessage(`Prompt "${promptName}" not found`);
          return;
        }
        fileContent = yamlPrompt.content;
      } else {
        const parsed = parsePromptFile(text);
        promptName = parsed.config.name;
        fileContent = parsed.content;
      }

      // Get database version
      const prompt = dbService.getPrompt(promptName);
      if (!prompt) {
        vscode.window.showInformationMessage(`Prompt "${promptName}" not in database. This would be a new prompt.`);
        return;
      }

      const latestVersion = dbService.getLatestPrompt(promptName);
      if (!latestVersion) {
        vscode.window.showErrorMessage('No versions found');
        return;
      }

      const dbContent = latestVersion.content;

      // Create temporary files for diff
      const tmpDir = join(
        vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '',
        '.promptops',
        'tmp'
      );
      
      if (!fs.existsSync(tmpDir)) {
        fs.mkdirSync(tmpDir, { recursive: true });
      }

      const dbFileName = `${promptName}.db-v${latestVersion.versionInt}.prompt.md`;
      const fileFileName = `${promptName}.file.prompt.md`;
      
      const dbFilePath = join(tmpDir, dbFileName);
      const fileFilePath = join(tmpDir, fileFileName);

      fs.writeFileSync(dbFilePath, dbContent, 'utf8');
      fs.writeFileSync(fileFilePath, fileContent, 'utf8');

      // Open VS Code diff view
      await vscode.commands.executeCommand(
        'vscode.diff',
        vscode.Uri.file(dbFilePath),
        vscode.Uri.file(fileFilePath),
        `${promptName}: Database v${latestVersion.versionInt} ↔ File`
      );
    })
  );

  // Export prompt
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.export', async (item?: { name: string }) => {
      if (!dbService.isConnected) return;

      let promptName = item?.name;
      if (!promptName) {
        const prompts = dbService.listPrompts();
        const selected = await vscode.window.showQuickPick(
          prompts.map((p) => ({ label: p.name, description: p.type })),
          { placeHolder: 'Select prompt to export' }
        );
        if (!selected) return;
        promptName = selected.label;
      }

      const prompt = dbService.getPrompt(promptName);
      if (!prompt) return;

      const version = dbService.getLatestPrompt(promptName);
      if (!version) return;

      const content = serializePromptFile(
        {
          name: prompt.name,
          type: prompt.type,
          description: prompt.description ?? undefined,
        },
        version.content
      );

      const uri = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.file(`${promptName}.prompt.md`),
        filters: { 'Prompt Files': ['prompt.md'] },
      });

      if (uri) {
        await vscode.workspace.fs.writeFile(uri, Buffer.from(content, 'utf8'));
        vscode.window.showInformationMessage(`Exported to ${uri.fsPath}`);
      }
    })
  );

  // Set label
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.setLabel', async (item?: { promptId: string; promptName: string }) => {
      if (!dbService.isConnected) return;

      let promptId = item?.promptId;

      if (!promptId) {
        const prompts = dbService.listPrompts();
        const selected = await vscode.window.showQuickPick(
          prompts.map((p) => ({ label: p.name, id: p.id })),
          { placeHolder: 'Select prompt' }
        );
        if (!selected) return;
        promptId = selected.id;
      }

      const versions = dbService.getPromptVersions(promptId);
      const versionPick = await vscode.window.showQuickPick(
        versions.map((v) => ({
          label: `v${v.versionInt}`,
          versionId: v.id,
          versionInt: v.versionInt,
        })),
        { placeHolder: 'Select version to label' }
      );

      if (!versionPick) return;

      const config = vscode.workspace.getConfiguration('promptops');
      const protectedLabels = config.get<string[]>('protectedLabels', ['production', 'staging']);

      const label = await vscode.window.showInputBox({
        prompt: 'Enter label name',
        placeHolder: 'e.g., production, staging, experiment-1',
        validateInput: (value) => {
          if (!value) return 'Label is required';
          if (!/^[a-z][a-z0-9-_]*$/i.test(value)) {
            return 'Label must start with a letter and contain only letters, numbers, hyphens, and underscores';
          }
          return null;
        },
      });

      if (!label) return;

      // Confirm protected label changes
      const existingLabels = dbService.getPromptLabels(promptId);
      const existingLabel = existingLabels.find((l) => l.label === label);

      if (existingLabel && protectedLabels.includes(label)) {
        const confirm = await vscode.window.showWarningMessage(
          `"${label}" is a protected label. Are you sure you want to change it?`,
          { modal: true },
          'Yes, change it'
        );
        if (!confirm) return;
      }

      try {
        dbService.setLabel(promptId, label, versionPick.versionId);
        vscode.window.showInformationMessage(`Label "${label}" set to v${versionPick.versionInt}`);
        providers.prompts.refresh();
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to set label: ${(error as Error).message}`);
      }
    })
  );

  // Remove label
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.removeLabel', async (item?: { promptId: string; labelName: string }) => {
      if (!dbService.isConnected) return;

      const promptId = item?.promptId;
      const label = item?.labelName;

      if (!promptId || !label) {
        vscode.window.showErrorMessage('Please select a label from the tree view');
        return;
      }

      const config = vscode.workspace.getConfiguration('promptops');
      const protectedLabels = config.get<string[]>('protectedLabels', ['production', 'staging']);

      if (protectedLabels.includes(label)) {
        const confirm = await vscode.window.showWarningMessage(
          `"${label}" is a protected label. Are you sure you want to remove it?`,
          { modal: true },
          'Yes, remove it'
        );
        if (!confirm) return;
      }

      try {
        dbService.removeLabel(promptId, label);
        vscode.window.showInformationMessage(`Label "${label}" removed`);
        providers.prompts.refresh();
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to remove label: ${(error as Error).message}`);
      }
    })
  );

  // Archive version
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.archiveVersion', async (item?: { promptId: string; promptName: string; versionInt: number; versionId: string }) => {
      if (!dbService.isConnected) return;

      if (!item) {
        vscode.window.showErrorMessage('Please select a version from the tree view');
        return;
      }

      const { promptId, promptName, versionInt, versionId } = item;

      // Check if it's the only active version
      const activeVersions = dbService.getActivePromptVersions(promptId);
      if (activeVersions.length <= 1) {
        vscode.window.showErrorMessage(
          `Cannot archive v${versionInt}: it's the only active version of "${promptName}". ` +
          `A prompt must have at least one active version.`
        );
        return;
      }

      // Check for labels
      const labels = dbService.getPromptLabels(promptId);
      const versionLabels = labels.filter(l => l.promptVersionId === versionId);

      if (versionLabels.length > 0) {
        const labelNames = versionLabels.map(l => l.label).join(', ');
        vscode.window.showErrorMessage(
          `Cannot archive v${versionInt}: it has labels pointing to it (${labelNames}). ` +
          `Remove or reassign the labels first.`
        );
        return;
      }

      try {
        dbService.archiveVersion(versionId);
        vscode.window.showInformationMessage(`Archived v${versionInt} of "${promptName}"`);
        providers.prompts.refresh();
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to archive version: ${(error as Error).message}`);
      }
    })
  );

  // Unarchive version
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.unarchiveVersion', async (item?: { promptId: string; promptName: string; versionInt: number; versionId: string }) => {
      if (!dbService.isConnected) return;

      if (!item) {
        vscode.window.showErrorMessage('Please select an archived version from the tree view');
        return;
      }

      const { promptName, versionInt, versionId } = item;

      try {
        dbService.unarchiveVersion(versionId);
        vscode.window.showInformationMessage(`Restored v${versionInt} of "${promptName}"`);
        providers.prompts.refresh();
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to restore version: ${(error as Error).message}`);
      }
    })
  );

  // Compare versions
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.compare', async (promptName?: string) => {
      if (!dbService.isConnected) return;

      if (!promptName) {
        const prompts = dbService.listPrompts();
        const selected = await vscode.window.showQuickPick(
          prompts.map((p) => ({ label: p.name })),
          { placeHolder: 'Select prompt to compare' }
        );
        if (!selected) return;
        promptName = selected.label;
      }

      const prompt = dbService.getPrompt(promptName);
      if (!prompt) return;

      const versions = dbService.getPromptVersions(prompt.id);
      if (versions.length < 2) {
        vscode.window.showInformationMessage('Need at least 2 versions to compare');
        return;
      }

      const leftPick = await vscode.window.showQuickPick(
        versions.map((v) => ({ label: `v${v.versionInt}`, versionInt: v.versionInt })),
        { placeHolder: 'Select left version' }
      );
      if (!leftPick) return;

      const rightPick = await vscode.window.showQuickPick(
        versions
          .filter((v) => v.versionInt !== leftPick.versionInt)
          .map((v) => ({ label: `v${v.versionInt}`, versionInt: v.versionInt })),
        { placeHolder: 'Select right version' }
      );
      if (!rightPick) return;

      const leftUri = createPromptUri(promptName, `v${leftPick.versionInt}`);
      const rightUri = createPromptUri(promptName, `v${rightPick.versionInt}`);

      await vscode.commands.executeCommand(
        'vscode.diff',
        leftUri,
        rightUri,
        `${promptName}: v${leftPick.versionInt} ↔ v${rightPick.versionInt}`
      );
    })
  );

  // Create dataset (creates empty blob dataset)
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.dataset.create', async () => {
      if (!dbService.isConnected) return;

      const name = await vscode.window.showInputBox({
        prompt: 'Enter dataset name',
        placeHolder: 'my-dataset',
        validateInput: (value) => {
          if (!value) return 'Name is required';
          if (dbService.getDataset(value)) return 'Dataset already exists';
          // simple validation for filename safety
          if (!/^[a-zA-Z0-9-_]+$/.test(value)) return 'Use only letters, numbers, dashes, and underscores';
          return null;
        }
      });

      if (!name) return;

      try {
        // Create empty blob dataset (no file on disk)
        const emptyContent = Buffer.from('', 'utf8');
        dbService.createDataset(name, emptyContent);

        vscode.window.showInformationMessage(`Dataset "${name}" created`);
        providers.datasets.refresh();

        // Open viewer for editing
        const dataset = dbService.getDataset(name);
        if (dataset) {
          DatasetViewerPanel.createOrShow(context.extensionUri, dbService, dataset.id);
        }
      } catch (e) {
        vscode.window.showErrorMessage(`Failed to create dataset: ${(e as Error).message}`);
      }
    })
  );

  // Import dataset
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.dataset.import', async () => {
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized');
        return;
      }

      const file = await vscode.window.showOpenDialog({
        canSelectMany: false,
        filters: { 'JSONL Files': ['jsonl', 'json'] },
        title: 'Select dataset file',
      });

      if (!file || file.length === 0) return;

      const name = await vscode.window.showInputBox({
        prompt: 'Enter dataset name',
        value: file[0].path.split('/').pop()?.replace(/\.(jsonl|json)$/, ''),
        validateInput: (value) => {
          if (!value) return 'Name is required';
          if (dbService.getDataset(value)) return 'Dataset with this name already exists';
          return null;
        },
      });

      if (!name) return;

      try {
        const content = await vscode.workspace.fs.readFile(file[0]);
        dbService.createDataset(name, Buffer.from(content));
        vscode.window.showInformationMessage(`Dataset "${name}" imported`);
        providers.datasets.refresh();
      } catch (error) {
        vscode.window.showErrorMessage(`Failed to import dataset: ${(error as Error).message}`);
      }
    })
  );

  // Preview dataset (upgraded to webview)
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.dataset.preview', async (item?: { datasetId: string; name: string }) => {
      if (!dbService.isConnected) return;

      let datasetId = item?.datasetId;
      if (!datasetId) {
        const datasets = dbService.listDatasets();
        const selected = await vscode.window.showQuickPick(
          datasets.map((d) => ({ label: d.name, datasetId: d.id })),
          { placeHolder: 'Select dataset' }
        );
        if (!selected) return;
        datasetId = (selected as any).datasetId;
      }

      DatasetViewerPanel.createOrShow(context.extensionUri, dbService, datasetId);
    })
  );

  // Delete dataset
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.dataset.delete', async (item?: { datasetId: string; name: string }) => {
      if (!item?.datasetId) return;
      const confirm = await vscode.window.showWarningMessage(
        `Delete dataset "${item.name}"?`,
        { modal: true },
        'Delete'
      );
      if (confirm === 'Delete') {
        dbService.deleteDataset(item.datasetId);
        providers.datasets.refresh();
      }
    })
  );

  // Run evaluation
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.eval.run', async (item?: { specId: string; name: string }) => {
      if (!dbService.isConnected) return;

      // Get spec name
      let specName = item?.name;
      if (!specName) {
        const specs = dbService.listEvalSpecs();
        if (specs.length === 0) {
          vscode.window.showInformationMessage('No evaluation specs found. Create one first.');
          return;
        }

        const selected = await vscode.window.showQuickPick(
          specs.map(s => ({ label: s.name, specId: s.id })),
          { placeHolder: 'Select evaluation spec to run' }
        );
        if (!selected) return;
        specName = selected.label;
      }

      // Detect required capabilities from prompt type and dataset
      const spec = dbService.getEvalSpec(specName);
      let requiredCapabilities = detectRequiredCapabilities('text', false, false); // Default to text-only

      if (spec?.specYaml) {
        try {
          // Extract prompt name and dataset name from spec YAML using regex
          const promptNameMatch = spec.specYaml.match(/prompt:\s*\n\s*name:\s*(\S+)/);
          const datasetNameMatch = spec.specYaml.match(/dataset:\s*(\S+)/);

          // Get prompt type
          if (promptNameMatch) {
            const promptName = promptNameMatch[1];
            const prompt = dbService.getPrompt(promptName);
            const promptType = prompt?.type || 'text';

            // Check dataset for multimedia
            let hasImageRefs = false;
            let hasAudioRefs = false;

            if (datasetNameMatch) {
              const datasetName = datasetNameMatch[1];
              const dataset = dbService.getDataset(datasetName);
              if (dataset?.blob) {
                const jsonlContent = dataset.blob.toString('utf8');
                const parseResult = parseDatasetJsonl(jsonlContent);
                // Check if any row has images or audio
                for (const parsed of parseResult.lines) {
                  if (parsed.row) {
                    if (parsed.row.images && parsed.row.images.length > 0) hasImageRefs = true;
                    if (parsed.row.audio && parsed.row.audio.length > 0) hasAudioRefs = true;
                  }
                  if (hasImageRefs && hasAudioRefs) break; // Early exit
                }
              }
            }

            requiredCapabilities = detectRequiredCapabilities(promptType, hasImageRefs, hasAudioRefs);
          }
        } catch (e) {
          console.error('Failed to detect capabilities:', e);
          // Fall back to showing all models
        }
      }

      // Model selection with capability filtering
      const capabilityDesc = describeRequiredCapabilities(requiredCapabilities);
      const modelOptions = getFilteredEvalModelQuickPickItems(requiredCapabilities);

      const model = await vscode.window.showQuickPick(modelOptions, {
        placeHolder: `Select model for evaluation (requires: ${capabilityDesc})`
      });
      if (!model) return;

      // Warn if user selected incompatible model
      if (!model.compatible) {
        const proceed = await vscode.window.showWarningMessage(
          `The selected model may not support all required capabilities (${capabilityDesc}). Proceed anyway?`,
          'Proceed',
          'Cancel'
        );
        if (proceed !== 'Proceed') return;
      }

      const terminalName = `Eval: ${specName}`;
      let terminal = vscode.window.terminals.find(t => t.name === terminalName);
      if (terminal) {
        terminal.dispose(); // Kill existing to start fresh
      }

      const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

      terminal = vscode.window.createTerminal({
        name: terminalName,
        cwd: workspaceRoot
      });

      terminal.show();

      // Build command with database path to ensure CLI uses the same DB as the extension
      const dbPath = dbService.path;
      const dbFlag = dbPath ? `--db "${dbPath}"` : '';

      // Find the CLI command - search multiple locations
      let cliCommand: string | null = null;

      if (workspaceRoot) {
        // 1. Check node_modules/.bin/promptops (if installed as dependency)
        const localBin = join(workspaceRoot, 'node_modules', '.bin', 'promptops');
        if (fs.existsSync(localBin)) {
          cliCommand = `"${localBin}"`;
        }

        // 2. Check for monorepo CLI (relative to workspace)
        if (!cliCommand) {
          // Try common monorepo layouts
          const monorepoCliPaths = [
            join(workspaceRoot, '..', '..', 'packages', 'cli', 'dist', 'index.js'),  // from examples/py-demo
            join(workspaceRoot, '..', 'cli', 'dist', 'index.js'),                     // from packages/extension
            join(workspaceRoot, 'packages', 'cli', 'dist', 'index.js'),               // from repo root
          ];

          for (const cliPath of monorepoCliPaths) {
            if (fs.existsSync(cliPath)) {
              cliCommand = `node "${cliPath}"`;
              break;
            }
          }
        }
      }

      if (!cliCommand) {
        vscode.window.showErrorMessage(
          'CLI not found. Please install @local-promptops/cli as a dependency or run from within the monorepo.'
        );
        return;
      }

      terminal.sendText(`${cliCommand} eval run "${specName}" ${model.value} ${dbFlag}`.trim());

      // Watch for completion to refresh views
      const disposable = vscode.window.onDidCloseTerminal(t => {
        if (t.name === terminalName) {
          providers.evals.refresh();
          providers.runs.refresh(); // Also refresh runs
          disposable.dispose();

          // Check if we should open dashboard or show results
          // For now, just a message
          vscode.window.showInformationMessage(`Evaluation "${specName}" finished. View results in the tree view.`);
          vscode.window.showInformationMessage(`Evaluation "${specName}" finished. View results in the tree view.`);
        }
      });
    })
  );

  // View eval results
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.eval.viewResults', async (item?: { runId: string }) => {
      if (!dbService.isConnected || !item) return;

      const run = dbService.getEvalRun(item.runId);
      if (!run) {
        vscode.window.showErrorMessage(`Run ${item.runId} not found`);
        return;
      }

      EvalResultsPanel.createOrShow(
        context.extensionUri,
        dbService,
        item.runId
      );
    })
  );

  // Delete eval run
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.eval.deleteRun', async (item?: { runId: string }) => {
      if (!dbService.isConnected || !item?.runId) return;

      const run = dbService.getEvalRun(item.runId);
      if (!run) {
        vscode.window.showErrorMessage(`Run ${item.runId} not found`);
        return;
      }

      const confirm = await vscode.window.showWarningMessage(
        `Delete this eval run? This cannot be undone.`,
        { modal: true },
        'Delete'
      );

      if (confirm === 'Delete') {
        dbService.deleteEvalRun(item.runId);
        providers.evals.refresh();
        vscode.window.showInformationMessage('Eval run deleted.');
      }
    })
  );

  // Compare eval runs
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.eval.compareRuns', async (item?: { specId?: string; runId?: string }) => {
      if (!dbService.isConnected) return;

      let specId: string | undefined;
      let preselectedRunIds: string[] = [];

      // Use structural checks instead of instanceof
      if (item?.runId) {
        // Called from an eval run context
        const run = dbService.getEvalRun(item.runId);
        if (run) {
          specId = run.evalSpecId;
          preselectedRunIds = [item.runId];
        }
      } else if (item?.specId) {
        // Called from an eval spec context
        specId = item.specId;
      }

      // If no context, show spec picker first
      if (!specId) {
        const specs = dbService.listEvalSpecs();
        if (specs.length === 0) {
          vscode.window.showInformationMessage('No evaluation specs found.');
          return;
        }
        const selected = await vscode.window.showQuickPick(
          specs.map(s => ({ label: s.name, specId: s.id })),
          { placeHolder: 'Select evaluation spec' }
        );
        if (!selected) return;
        specId = (selected as { label: string; specId: string }).specId;
      }

      // Get runs for this spec
      const runs = dbService.listEvalRuns(specId);
      if (runs.length < 2) {
        vscode.window.showInformationMessage('Need at least 2 runs to compare.');
        return;
      }

      // Format run labels for QuickPick
      const formatRunLabel = (run: typeof runs[0]) => {
        const prefix = run.promptRefType === 'version'
          ? `v${run.promptRefValue}`
          : run.promptRefValue || '';
        if (run.startedAt) {
          const d = new Date(run.startedAt);
          const shortDate = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
          const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
          return prefix ? `${prefix} · ${shortDate}, ${time}` : `${shortDate}, ${time}`;
        }
        return prefix || run.id.slice(0, 8);
      };

      const formatRunDescription = (run: typeof runs[0]) => {
        if (run.summaryJson) {
          try {
            const summary = JSON.parse(run.summaryJson);
            if (summary.scores) {
              const scoreNames = Object.keys(summary.scores);
              if (scoreNames.length > 0) {
                const firstScore = summary.scores[scoreNames[0]];
                if (firstScore && typeof firstScore.passRate === 'number') {
                  return `${(firstScore.passRate * 100).toFixed(0)}% pass`;
                }
              }
            }
          } catch { /* ignore */ }
        }
        return run.status;
      };

      // Pre-select 2 most recent runs if no preselection
      const defaultSelection = preselectedRunIds.length > 0
        ? preselectedRunIds
        : runs.slice(0, 2).map(r => r.id);

      const runItems = runs.map(r => ({
        label: formatRunLabel(r),
        description: formatRunDescription(r),
        runId: r.id,
        picked: defaultSelection.includes(r.id),
      }));

      const selected = await vscode.window.showQuickPick(runItems, {
        canPickMany: true,
        placeHolder: 'Select 2-4 runs to compare',
      });

      if (!selected || selected.length < 2) {
        if (selected && selected.length === 1) {
          vscode.window.showInformationMessage('Select at least 2 runs to compare.');
        }
        return;
      }

      if (selected.length > 4) {
        vscode.window.showWarningMessage('Maximum 4 runs can be compared. Using the first 4.');
        selected.splice(4);
      }

      // Import and open comparison panel (lazy import to avoid circular deps)
      const { EvalComparisonPanel } = await import('../webviews/evalComparisonPanel.js');
      EvalComparisonPanel.createOrShow(
        context.extensionUri,
        dbService,
        selected.map(s => s.runId)
      );
    })
  );

  // View run
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.run.view', async (item?: { run: { id: string } }) => {
      if (!dbService.isConnected || !item) return;

      const run = dbService.getRun(item.run.id);
      if (!run) return;

      const channel = vscode.window.createOutputChannel(`Run: ${run.id.slice(0, 8)}`);

      channel.appendLine(`Run ID: ${run.id}`);
      channel.appendLine(`Prompt: ${run.promptName}`);
      channel.appendLine(`Time: ${new Date(run.startedAt).toLocaleString()}`);

      if (run.latencyMs !== null) {
        channel.appendLine(`Latency: ${run.latencyMs}ms`);
      }

      const tokenCount = (run.tokensIn ?? 0) + (run.tokensOut ?? 0);
      if (tokenCount > 0) {
        channel.appendLine(`Tokens: ${tokenCount}`);
      }

      channel.appendLine('\nInput:');
      try {
        channel.appendLine(JSON.stringify(JSON.parse(run.inputJson), null, 2));
      } catch {
        channel.appendLine(run.inputJson);
      }

      channel.appendLine('\nOutput:');
      if (run.outputJson) {
        try {
          channel.appendLine(JSON.stringify(JSON.parse(run.outputJson), null, 2));
        } catch {
          channel.appendLine(run.outputJson);
        }
      } else {
        channel.appendLine('(no output)');
      }

      if (run.errorText) {
        channel.appendLine(`\nError: ${run.errorText}`);
      }

      if (run.metadataJson) {
        channel.appendLine('\nMetadata:');
        try {
          channel.appendLine(JSON.stringify(JSON.parse(run.metadataJson), null, 2));
        } catch {
          channel.appendLine(run.metadataJson);
        }
      }

      channel.show();
    })
  );

  // Quick switch prompt
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.quickSwitch', async () => {
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized');
        return;
      }

      const prompts = dbService.listPrompts();

      interface PromptQuickPickItem extends vscode.QuickPickItem {
        promptName: string;
      }

      const items: PromptQuickPickItem[] = [];

      for (const prompt of prompts) {
        const labels = dbService.getPromptLabels(prompt.id);
        const versions = dbService.getPromptVersions(prompt.id);

        // Add labeled versions first
        for (const label of labels) {
          items.push({
            label: `${prompt.name}@${label.label}`,
            description: `v${label.versionInt}`,
            detail: prompt.description || undefined,
            promptName: prompt.name,
          });
        }

        // Add latest
        items.push({
          label: prompt.name,
          description: `v${versions[0]?.versionInt || 1} (latest)`,
          detail: prompt.description || undefined,
          promptName: prompt.name,
        });
      }

      const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Search prompts...',
        matchOnDescription: true,
        matchOnDetail: true,
      });

      if (selected) {
        const ref = selected.label.includes('@')
          ? selected.label.split('@')[1]
          : 'latest';
        const uri = createPromptUri(selected.promptName, ref);
        await vscode.window.showTextDocument(uri);
      }
    })
  );

  // Create new eval spec (opens editor)
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.eval.create', async () => {
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized');
        return;
      }
      EvalSpecEditorPanel.createOrShow(context.extensionUri, dbService);
    })
  );

  // Edit existing eval spec
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.eval.edit', async (item?: { specId: string }) => {
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized');
        return;
      }

      let specId = item?.specId;
      if (!specId) {
        // If not from tree view, show picker
        const specs = dbService.listEvalSpecs();
        if (specs.length === 0) {
          vscode.window.showInformationMessage('No evaluation specs found. Create one first.');
          return;
        }

        const selected = await vscode.window.showQuickPick(
          specs.map(s => ({ label: s.name, specId: s.id })),
          { placeHolder: 'Select eval spec to edit' }
        );
        if (!selected) return;
        specId = selected.specId;
      }

      EvalSpecEditorPanel.createOrShow(context.extensionUri, dbService, specId);
    })
  );

  // Import eval spec from YAML file
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.eval.import', async () => {
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized');
        return;
      }

      const uris = await vscode.window.showOpenDialog({
        canSelectMany: true,
        filters: {
          'Eval Specs': ['yaml', 'yml'],
        },
        title: 'Select Evaluation Spec File(s)',
      });

      if (!uris || uris.length === 0) return;

      let imported = 0;
      let skipped = 0;
      let errors = 0;

      for (const uri of uris) {
        try {
          const content = await vscode.workspace.fs.readFile(uri);
          const yamlContent = Buffer.from(content).toString('utf8');

          // Parse YAML to get the name
          const nameMatch = yamlContent.match(/^name:\s*(.+)$/m);
          if (!nameMatch) {
            vscode.window.showWarningMessage(`No "name" field found in ${uri.fsPath}`);
            errors++;
            continue;
          }

          const name = nameMatch[1].trim();

          // Check if spec already exists
          const existing = dbService.getEvalSpec(name);
          if (existing) {
            const action = await vscode.window.showQuickPick(
              ['Skip', 'Overwrite'],
              { placeHolder: `Eval spec "${name}" already exists. What would you like to do?` }
            );

            if (action === 'Skip' || !action) {
              skipped++;
              continue;
            }

            // Update existing spec
            dbService.updateEvalSpec(existing.id, yamlContent);
            imported++;
          } else {
            // Create new spec
            dbService.createEvalSpec(name, yamlContent);
            imported++;
          }
        } catch (error) {
          vscode.window.showErrorMessage(`Failed to import ${uri.fsPath}: ${(error as Error).message}`);
          errors++;
        }
      }

      providers.evals.refresh();

      const messages = [];
      if (imported > 0) messages.push(`${imported} imported`);
      if (skipped > 0) messages.push(`${skipped} skipped`);
      if (errors > 0) messages.push(`${errors} failed`);

      vscode.window.showInformationMessage(`Eval import: ${messages.join(', ')}`);
    })
  );

  // Dataset export
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.dataset.export', async (item?: { name: string }) => {
      if (!dbService.isConnected) return;

      let name = item?.name;
      if (!name) {
        const datasets = dbService.listDatasets();
        const selected = await vscode.window.showQuickPick(
          datasets.map((d) => ({ label: d.name })),
          { placeHolder: 'Select dataset' }
        );
        if (!selected) return;
        name = selected.label;
      }

      const dataset = dbService.getDataset(name);
      if (!dataset || !dataset.blob) {
        vscode.window.showErrorMessage('Dataset not found or empty');
        return;
      }

      const uri = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.file(`${name}.jsonl`),
        filters: { 'JSONL Files': ['jsonl'] },
      });

      if (uri) {
        await vscode.workspace.fs.writeFile(uri, dataset.blob);
        vscode.window.showInformationMessage(`Exported to ${uri.fsPath}`);
      }
    })
  );

  // Run replay (stub)
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.run.replay', async () => {
      vscode.window.showInformationMessage('Run replay is not yet implemented');
    })
  );

  // Prompt preview (stub)
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.prompt.preview', async () => {
      vscode.window.showInformationMessage('Prompt preview is not yet implemented');
    })
  );

  // ==============================================
  // Run Import Commands
  // ==============================================

  // Import runs from file - opens file picker and loads into tree view
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.runs.importFromFile', async () => {
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized');
        return;
      }

      const files = await vscode.window.showOpenDialog({
        canSelectMany: false,
        filters: { 'JSONL Files': ['jsonl', 'json'] },
        title: 'Select runs file to import',
      });

      if (!files || files.length === 0) return;

      const filePath = files[0].fsPath;
      const content = await vscode.workspace.fs.readFile(files[0]);
      const text = Buffer.from(content).toString('utf8');

      // Parse JSONL
      const parsed = parseRunsJsonl(text);

      // Resolve prompts using RunQueries
      const db = dbService.getDatabase();
      if (!db) {
        vscode.window.showErrorMessage('Database connection not available');
        return;
      }

      const queries = new RunQueries(db);
      queries.resolveRunRecords(parsed);

      // Load into tree view
      providers.runImport.loadRecords(filePath, parsed);

      // Show the Run Import view
      vscode.commands.executeCommand('setContext', 'promptops.runImportActive', true);
      vscode.commands.executeCommand('promptops.runImport.focus');

      // Show summary
      const summary = providers.runImport.getSummary();
      vscode.window.showInformationMessage(
        `Loaded ${summary.total} runs: ${summary.ready} ready, ${summary.warnings} warnings, ${summary.parseErrors} errors`
      );
    })
  );

  // Toggle item selection
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.runImport.toggleItem', (item: RunImportItem) => {
      providers.runImport.toggleItem(item);
    })
  );

  // Select all ready items
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.runImport.selectAll', () => {
      providers.runImport.selectAllReady();
    })
  );

  // Deselect all items
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.runImport.deselectAll', () => {
      providers.runImport.deselectAll();
    })
  );

  // Import selected runs
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.runImport.importSelected', async () => {
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized');
        return;
      }

      const selected = providers.runImport.getSelectedLineNumbers();

      if (selected.size === 0) {
        vscode.window.showWarningMessage('No runs selected for import');
        return;
      }

      const confirm = await vscode.window.showInformationMessage(
        `Import ${selected.size} runs?`,
        'Import',
        'Cancel'
      );

      if (confirm !== 'Import') return;

      const db = dbService.getDatabase();
      if (!db) {
        vscode.window.showErrorMessage('Database connection not available');
        return;
      }

      try {
        const queries = new RunQueries(db);
        const records = providers.runImport.getRecords();
        const result = queries.importRuns(records, selected, { skipDuplicates: true });

        vscode.window.showInformationMessage(
          `Imported ${result.created} runs (${result.skipped} skipped, ${result.errors} errors)`
        );

        // Refresh runs view
        providers.runs.refresh();

        // Clear import view
        providers.runImport.clear();
        vscode.commands.executeCommand('setContext', 'promptops.runImportActive', false);
      } catch (e) {
        vscode.window.showErrorMessage(`Import failed: ${(e as Error).message}`);
      }
    })
  );

  // Clear run import view
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.runImport.clear', () => {
      providers.runImport.clear();
      vscode.commands.executeCommand('setContext', 'promptops.runImportActive', false);
    })
  );

  // Create dataset from selected runs in import view
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.runImport.createDataset', async () => {
      const selected = providers.runImport.getSelectedLineNumbers();

      if (selected.size === 0) {
        vscode.window.showWarningMessage('No runs selected. Select runs first.');
        return;
      }

      // Ask for dataset name
      const datasetName = await vscode.window.showInputBox({
        prompt: 'Enter dataset name',
        placeHolder: 'my-dataset',
        validateInput: (value) => {
          if (!value || !value.trim()) {
            return 'Dataset name is required';
          }
          if (!/^[a-zA-Z0-9_-]+$/.test(value)) {
            return 'Dataset name can only contain letters, numbers, hyphens, and underscores';
          }
          // Check if dataset already exists
          const existing = dbService.getDataset(value);
          if (existing) {
            return `Dataset "${value}" already exists`;
          }
          return null;
        },
      });

      if (!datasetName) return;

      const db = dbService.getDatabase();
      if (!db) {
        vscode.window.showErrorMessage('Database not initialized');
        return;
      }

      try {
        const queries = new RunQueries(db);
        const records = providers.runImport.getRecords();

        // First, import the selected runs to get their IDs
        const importResult = queries.importRuns(records, selected, { skipDuplicates: true });

        if (importResult.created === 0) {
          vscode.window.showWarningMessage('No runs were imported. Cannot create dataset.');
          return;
        }

        // Collect the created run IDs
        const createdRunIds = importResult.results
          .filter(r => r.status === 'created')
          .map(r => r.id);

        // Convert runs to dataset rows
        const datasetRows = queries.runsToDatasetRows(createdRunIds);

        // Create JSONL content
        const jsonlContent = datasetRows
          .map(row => JSON.stringify(row))
          .join('\n');

        // Create the dataset
        dbService.createDataset(datasetName, Buffer.from(jsonlContent, 'utf8'));

        vscode.window.showInformationMessage(
          `Created dataset "${datasetName}" with ${datasetRows.length} rows from ${importResult.created} runs`
        );

        // Refresh views
        providers.runs.refresh();
        providers.datasets.refresh();

        // Clear import view
        providers.runImport.clear();
        vscode.commands.executeCommand('setContext', 'promptops.runImportActive', false);
      } catch (e) {
        vscode.window.showErrorMessage(`Failed to create dataset: ${(e as Error).message}`);
      }
    })
  );

  // Artifact cleanup command
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.artifact.prune', async () => {
      const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
      if (!workspaceFolder) {
        vscode.window.showErrorMessage('No workspace folder open');
        return;
      }

      const artifactsDir = join(workspaceFolder.uri.fsPath, '.promptops', 'artifacts', 'evals');
      
      // Check if artifacts directory exists
      if (!fs.existsSync(artifactsDir)) {
        vscode.window.showInformationMessage('No artifacts found to clean up.');
        return;
      }

      // Get list of artifact directories
      const runDirs = fs.readdirSync(artifactsDir, { withFileTypes: true })
        .filter(d => d.isDirectory())
        .map(d => d.name);

      if (runDirs.length === 0) {
        vscode.window.showInformationMessage('No artifacts found to clean up.');
        return;
      }

      // Ask user how many to keep
      const keepLastInput = await vscode.window.showInputBox({
        prompt: `Found ${runDirs.length} artifact directories. How many recent runs to keep?`,
        value: '5',
        validateInput: (value) => {
          const num = parseInt(value, 10);
          if (isNaN(num) || num < 0) {
            return 'Please enter a valid non-negative number';
          }
          return null;
        }
      });

      if (keepLastInput === undefined) return;

      const keepLast = parseInt(keepLastInput, 10);

      // Get runs from database to determine which are recent
      if (!dbService.isConnected) {
        vscode.window.showErrorMessage('Database not initialized');
        return;
      }

      const allRuns = dbService.listEvalRuns();
      const recentRunIds = new Set(allRuns.slice(0, keepLast).map(r => r.id));

      // Find directories to delete
      const toDelete = runDirs.filter(id => !recentRunIds.has(id));

      if (toDelete.length === 0) {
        vscode.window.showInformationMessage('No artifacts to prune.');
        return;
      }

      // Confirm deletion
      const confirm = await vscode.window.showWarningMessage(
        `Delete ${toDelete.length} artifact directories?`,
        { modal: true },
        'Delete'
      );

      if (confirm !== 'Delete') return;

      // Delete directories
      let deletedCount = 0;
      let bytesFreed = 0;

      for (const runId of toDelete) {
        const dirPath = join(artifactsDir, runId);
        try {
          const size = getDirectorySize(dirPath);
          fs.rmSync(dirPath, { recursive: true, force: true });
          deletedCount++;
          bytesFreed += size;
        } catch (e) {
          console.error(`Failed to delete ${dirPath}: ${(e as Error).message}`);
        }
      }

      vscode.window.showInformationMessage(
        `Pruned ${deletedCount} artifact directories, freed ${formatBytes(bytesFreed)}.`
      );
    })
  );
}

function getDirectorySize(dirPath: string): number {
  let size = 0;
  if (!fs.existsSync(dirPath)) return 0;
  
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      size += getDirectorySize(fullPath);
    } else {
      try {
        size += fs.statSync(fullPath).size;
      } catch { }
    }
  }
  return size;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

function refreshAll(providers: TreeProviders): void {
  providers.prompts.refresh();
  providers.datasets.refresh();
  providers.evals.refresh();
  providers.runs.refresh();
}
