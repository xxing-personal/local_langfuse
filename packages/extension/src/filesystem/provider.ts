import * as vscode from 'vscode';
import * as fs from 'fs';
import { DatabaseService } from '../services/database.js';
import { serializePromptFile, parsePromptFile } from '../utils/index.js';

/**
 * Virtual file system provider for promptdb: URIs.
 *
 * URI format:
 * - promptdb:/prompts/{name}/v{version}.prompt.md - specific version
 * - promptdb:/prompts/{name}/latest.prompt.md - latest version
 * - promptdb:/prompts/{name}/{label}.prompt.md - labeled version
 * - promptdb:/datasets/{name}.jsonl - dataset content
 * - promptdb:/evals/{name}.eval.yaml - eval spec
 */
export class PromptFileSystemProvider implements vscode.FileSystemProvider {
  private readonly _onDidChangeFile = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
  readonly onDidChangeFile = this._onDidChangeFile.event;

  constructor(private readonly dbService: DatabaseService) {
    // Listen for database changes
    dbService.onDidChange(() => {
      // Emit change events for all open documents with promptdb: scheme
      this._onDidChangeFile.fire([]);
    });
  }

  watch(): vscode.Disposable {
    // We don't need to watch since changes come from the database
    return new vscode.Disposable(() => { });
  }

  stat(uri: vscode.Uri): vscode.FileStat {
    const parsed = this.parseUri(uri);

    if (!parsed) {
      throw vscode.FileSystemError.FileNotFound(uri);
    }

    if (parsed.type === 'prompt') {
      if (!parsed.ref) {
        throw vscode.FileSystemError.FileNotFound(uri);
      }
      const version = this.resolvePromptVersion(parsed.name, parsed.ref);
      if (!version) {
        throw vscode.FileSystemError.FileNotFound(uri);
      }

      return {
        type: vscode.FileType.File,
        ctime: new Date(version.createdAt).getTime(),
        mtime: new Date(version.createdAt).getTime(),
        size: Buffer.byteLength(version.content, 'utf8'),
      };
    }

    if (parsed.type === 'dataset') {
      const dataset = this.dbService.getDataset(parsed.name);
      if (!dataset) {
        throw vscode.FileSystemError.FileNotFound(uri);
      }

      const size = dataset.blob ? dataset.blob.length : 0;
      return {
        type: vscode.FileType.File,
        ctime: new Date(dataset.createdAt).getTime(),
        mtime: new Date(dataset.updatedAt).getTime(),
        size,
      };
    }

    if (parsed.type === 'eval') {
      const spec = this.dbService.getEvalSpec(parsed.name);
      if (!spec) {
        throw vscode.FileSystemError.FileNotFound(uri);
      }

      return {
        type: vscode.FileType.File,
        ctime: new Date(spec.createdAt).getTime(),
        mtime: new Date(spec.updatedAt).getTime(),
        size: Buffer.byteLength(spec.specYaml, 'utf8'),
      };
    }

    throw vscode.FileSystemError.FileNotFound(uri);
  }

  readDirectory(): [string, vscode.FileType][] {
    // Not supporting directory listing for now
    return [];
  }

  createDirectory(): void {
    throw vscode.FileSystemError.NoPermissions('Cannot create directories');
  }

  readFile(uri: vscode.Uri): Uint8Array {
    const parsed = this.parseUri(uri);

    if (!parsed) {
      throw vscode.FileSystemError.FileNotFound(uri);
    }

    if (parsed.type === 'prompt') {
      if (!parsed.ref) {
        throw vscode.FileSystemError.FileNotFound(uri);
      }
      const prompt = this.dbService.getPrompt(parsed.name);
      const version = this.resolvePromptVersion(parsed.name, parsed.ref);

      if (!prompt || !version) {
        throw vscode.FileSystemError.FileNotFound(uri);
      }

      // Serialize to .prompt.md format
      const content = serializePromptFile(
        {
          name: prompt.name,
          type: prompt.type,
          description: prompt.description ?? undefined,
        },
        version.content
      );

      return Buffer.from(content, 'utf8');
    }

    if (parsed.type === 'dataset') {
      const dataset = this.dbService.getDataset(parsed.name);
      if (!dataset) {
        throw vscode.FileSystemError.FileNotFound(uri);
      }

      if (dataset.blob) {
        return dataset.blob;
      }

      if (dataset.path && fs.existsSync(dataset.path)) {
        return fs.readFileSync(dataset.path);
      }

      throw vscode.FileSystemError.FileNotFound(uri);
    }

    if (parsed.type === 'eval') {
      const spec = this.dbService.getEvalSpec(parsed.name);
      if (!spec) {
        throw vscode.FileSystemError.FileNotFound(uri);
      }

      return Buffer.from(spec.specYaml, 'utf8');
    }

    throw vscode.FileSystemError.FileNotFound(uri);
  }

  writeFile(uri: vscode.Uri, content: Uint8Array, options: { create: boolean; overwrite: boolean }): void {
    const parsed = this.parseUri(uri);

    if (!parsed) {
      throw vscode.FileSystemError.FileNotFound(uri);
    }

    if (parsed.type === 'prompt') {
      const prompt = this.dbService.getPrompt(parsed.name);

      if (!prompt && !options.create) {
        throw vscode.FileSystemError.FileNotFound(uri);
      }

      const contentStr = Buffer.from(content).toString('utf8');
      const parsed2 = parsePromptFile(contentStr);

      if (prompt) {
        // Create new version
        this.dbService.createPromptVersion(prompt.id, parsed2.content);
      } else {
        // Create new prompt with first version
        const id = this.dbService.createPrompt(
          parsed2.config.name,
          parsed2.config.type,
          parsed2.config.description
        );
        this.dbService.createPromptVersion(id, parsed2.content);
      }

      this._onDidChangeFile.fire([{ type: vscode.FileChangeType.Changed, uri }]);
    } else if (parsed.type === 'dataset') {
      const dataset = this.dbService.getDataset(parsed.name);

      if (!dataset && !options.create) {
        throw vscode.FileSystemError.FileNotFound(uri);
      }

      if (!dataset) {
        this.dbService.createDataset(parsed.name, Buffer.from(content));
      } else {
        // Datasets are immutable for now
        throw vscode.FileSystemError.NoPermissions('Datasets are immutable');
      }
    } else if (parsed.type === 'eval') {
      const spec = this.dbService.getEvalSpec(parsed.name);

      if (!spec && !options.create) {
        throw vscode.FileSystemError.FileNotFound(uri);
      }

      const contentStr = Buffer.from(content).toString('utf8');

      if (!spec) {
        this.dbService.createEvalSpec(parsed.name, contentStr);
      } else {
        // Eval specs are immutable for now
        throw vscode.FileSystemError.NoPermissions('Eval specs are immutable');
      }
    } else {
      throw vscode.FileSystemError.NoPermissions('Cannot write this file type');
    }
  }

  delete(): void {
    throw vscode.FileSystemError.NoPermissions('Delete not supported');
  }

  rename(): void {
    throw vscode.FileSystemError.NoPermissions('Rename not supported');
  }

  private parseUri(uri: vscode.Uri): {
    type: 'prompt' | 'dataset' | 'eval';
    name: string;
    ref?: string;
  } | null {
    const path = uri.path;

    // Prompt: /prompts/{name}/v{version}.prompt.md or /prompts/{name}/latest.prompt.md
    const promptMatch = path.match(/^\/prompts\/([^/]+)\/(v(\d+)|latest|([^/]+))\.prompt\.md$/);
    if (promptMatch) {
      const name = promptMatch[1];
      const ref = promptMatch[2];
      return { type: 'prompt', name, ref };
    }

    // Dataset: /datasets/{name}.jsonl
    const datasetMatch = path.match(/^\/datasets\/([^/]+)\.jsonl$/);
    if (datasetMatch) {
      return { type: 'dataset', name: datasetMatch[1] };
    }

    // Eval: /evals/{name}.eval.yaml
    const evalMatch = path.match(/^\/evals\/([^/]+)\.eval\.yaml$/);
    if (evalMatch) {
      return { type: 'eval', name: evalMatch[1] };
    }

    return null;
  }

  private resolvePromptVersion(name: string, ref: string): { content: string; createdAt: string } | undefined {
    let result;
    if (ref === 'latest') {
      result = this.dbService.getLatestPrompt(name);
    } else {
      const versionMatch = ref.match(/^v(\d+)$/);
      if (versionMatch) {
        result = this.dbService.getPromptVersion(name, parseInt(versionMatch[1], 10));
      } else {
        // Assume it's a label
        result = this.dbService.getPromptByLabel(name, ref);
      }
    }

    if (!result) return undefined;

    return {
      content: result.content,
      createdAt: result.versionCreatedAt || result.createdAt || new Date().toISOString(),
    };
  }
}

/**
 * Creates a promptdb: URI for a prompt.
 */
export function createPromptUri(name: string, ref: string = 'latest'): vscode.Uri {
  return vscode.Uri.parse(`promptdb:/prompts/${name}/${ref}.prompt.md`);
}

/**
 * Creates a promptdb: URI for a dataset.
 */
export function createDatasetUri(name: string): vscode.Uri {
  return vscode.Uri.parse(`promptdb:/datasets/${name}.jsonl`);
}

/**
 * Creates a promptdb: URI for an eval spec.
 */
export function createEvalUri(name: string): vscode.Uri {
  return vscode.Uri.parse(`promptdb:/evals/${name}.eval.yaml`);
}
