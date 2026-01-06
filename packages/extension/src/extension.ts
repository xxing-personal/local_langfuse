import * as vscode from 'vscode';
import { DatabaseService } from './services/database.js';
import { PromptsTreeProvider } from './views/prompts.js';
import { DatasetsTreeProvider } from './views/datasets.js';
import { EvalsTreeProvider } from './views/evals.js';
import { RunsTreeProvider } from './views/runs.js';
import { RunImportTreeProvider } from './views/runImport.js';
import { PromptFileSystemProvider } from './filesystem/provider.js';
import { registerCommands } from './commands/index.js';
import { StatusBarManager } from './statusbar/manager.js';
import { VariableDecorationProvider } from './editor/decorations.js';
import { PromptCodeLensProvider } from './editor/codelens.js';
import { PromptPlaygroundProvider } from './editor/playground.js';
import { DashboardPanel } from './webviews/dashboardPanel.js';
import { StatsService } from './services/stats.js';
import { PromptHoverProvider } from './editor/hovers.js';
import { GutterDecorationProvider } from './editor/gutterDecorations.js';
import { DatasetDiscoveryService } from './services/discovery.js';

let dbService: DatabaseService | undefined;

async function ensureConnected(
  db: DatabaseService,
  workspaceFolder: vscode.WorkspaceFolder | undefined
): Promise<void> {
  if (!workspaceFolder) return;

  const config = vscode.workspace.getConfiguration('promptops');
  const dbPath = config.get<string>('databasePath', '.promptops/prompts.db');
  const fullPath = vscode.Uri.joinPath(workspaceFolder.uri, dbPath).fsPath;

  if (db.isConnected && db.path === fullPath) return;

  try {
    await db.connect(fullPath);
    vscode.commands.executeCommand('setContext', 'promptops.initialized', true);
  } catch {
    // swallow; may be called before DB exists
  }
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  console.log('PromptOps extension activating...');

  // Initialize database service
  dbService = new DatabaseService();

  // Try to connect to existing database
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  await ensureConnected(dbService, workspaceFolder);

  // Register file system provider
  const fsProvider = new PromptFileSystemProvider(dbService);
  context.subscriptions.push(
    vscode.workspace.registerFileSystemProvider('promptdb', fsProvider, {
      isCaseSensitive: true,
      isReadonly: false,
    })
  );

  // Register tree view providers
  const promptsProvider = new PromptsTreeProvider(dbService);
  const datasetsProvider = new DatasetsTreeProvider(dbService);
  const evalsProvider = new EvalsTreeProvider(dbService);
  const runsProvider = new RunsTreeProvider(dbService);
  const runImportProvider = new RunImportTreeProvider();

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('promptops.prompts', promptsProvider),
    vscode.window.registerTreeDataProvider('promptops.datasets', datasetsProvider),
    vscode.window.registerTreeDataProvider('promptops.evals', evalsProvider),
    vscode.window.registerTreeDataProvider('promptops.runs', runsProvider),
    vscode.window.registerTreeDataProvider('promptops.runImport', runImportProvider)
  );

  // Register commands
  registerCommands(context, dbService, {
    prompts: promptsProvider,
    datasets: datasetsProvider,
    evals: evalsProvider,
    runs: runsProvider,
    runImport: runImportProvider,
  });

  // Register status bar
  const statusBar = new StatusBarManager(dbService);
  context.subscriptions.push(statusBar);

  // Initialize Stats Service
  const statsService = new StatsService(dbService);
  // Trigger initial refresh
  statsService.refresh();

  // Register editor features
  const config = vscode.workspace.getConfiguration('promptops');

  // Register variable decoration provider
  if (config.get<boolean>('showVariableDecorations', true)) {
    context.subscriptions.push(new VariableDecorationProvider(statsService));
  }

  if (config.get<boolean>('enableCodeLens', true)) {
    context.subscriptions.push(
      vscode.languages.registerCodeLensProvider(
        { language: 'promptmd' },
        new PromptCodeLensProvider(dbService)
      )
    );
  }

  // Register playground provider
  context.subscriptions.push(PromptPlaygroundProvider.register(context));

  // Register dashboard command
  context.subscriptions.push(
    vscode.commands.registerCommand('promptops.openDashboard', () => {
      DashboardPanel.createOrShow(context.extensionUri, dbService!);
    })
  );



  // Register Hover Provider
  context.subscriptions.push(
    vscode.languages.registerHoverProvider(
      { language: 'promptmd' },
      new PromptHoverProvider(statsService)
    )
  );

  // Register Gutter Decorations
  context.subscriptions.push(new GutterDecorationProvider(statsService));

  // Watch for database changes
  if (config.get<boolean>('autoRefresh', true)) {
    const watcher = vscode.workspace.createFileSystemWatcher('**/.promptops/prompts.db');
    const refreshAll = () => {
      promptsProvider.refresh();
      datasetsProvider.refresh();
      evalsProvider.refresh();
      runsProvider.refresh();
    };

    watcher.onDidChange(async () => {
      await ensureConnected(dbService!, workspaceFolder);
      refreshAll();
    });
    watcher.onDidCreate(async () => {
      await ensureConnected(dbService!, workspaceFolder);
      refreshAll();
    });
    watcher.onDidDelete(() => {
      refreshAll();
    });
    context.subscriptions.push(watcher);
  }

  // Listen for configuration changes
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('promptops')) {
        promptsProvider.refresh();
        datasetsProvider.refresh();
        evalsProvider.refresh();
        runsProvider.refresh();
      }
    })
  );

  // Initialize dataset discovery service (for auto-importing .jsonl files)
  const discoveryChannel = vscode.window.createOutputChannel('PromptOps: Dataset Discovery');
  const discoveryService = new DatasetDiscoveryService(dbService, discoveryChannel);
  discoveryService.activate();
  context.subscriptions.push(discoveryService, discoveryChannel);

  console.log('PromptOps extension activated');
}

export function deactivate(): void {
  if (dbService) {
    dbService.disconnect();
  }
  console.log('PromptOps extension deactivated');
}

export function getDatabaseService(): DatabaseService | undefined {
  return dbService;
}
