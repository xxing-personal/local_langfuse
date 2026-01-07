/**
 * Prompt parsing and serialization utilities.
 * Supports both .prompt.md (Markdown with YAML frontmatter) and .yaml formats.
 */

import * as yaml from 'js-yaml';

export interface PromptConfig {
  name: string;
  type: 'text' | 'chat';
  description?: string;
}

export interface ParsedPromptFile {
  config: PromptConfig;
  content: string;
}

export interface YamlPrompt {
  name: string;
  type: 'text' | 'chat';
  description?: string;
  system?: string;
  user?: string;
  assistant?: string;
  content: string;
}

export interface ParsedYamlFile {
  prompts: YamlPrompt[];
}

/**
 * Check if a file is a YAML prompt file.
 */
export function isYamlPromptFile(filePath: string): boolean {
  return filePath.endsWith('.yaml') || filePath.endsWith('.yml');
}

/**
 * Check if a file is a Markdown prompt file.
 */
export function isMarkdownPromptFile(filePath: string): boolean {
  return filePath.endsWith('.prompt.md');
}

/**
 * Check if a file is a prompt file (MD or YAML).
 */
export function isPromptFile(filePath: string): boolean {
  return isYamlPromptFile(filePath) || isMarkdownPromptFile(filePath);
}

/**
 * Parse a .prompt.md file content into config and body.
 */
export function parsePromptFile(text: string): ParsedPromptFile {
  const frontmatterMatch = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);

  if (!frontmatterMatch) {
    // No frontmatter, try to extract name from content or use default
    const nameMatch = text.match(/^#\s+(.+)$/m);
    return {
      config: {
        name: nameMatch?.[1]?.trim() || 'untitled',
        type: 'text',
      },
      content: text,
    };
  }

  const [, frontmatter, body] = frontmatterMatch;
  const config: PromptConfig = {
    name: 'untitled',
    type: 'text',
  };

  // Parse YAML-like frontmatter (simple key: value parsing)
  for (const line of frontmatter.split('\n')) {
    const match = line.match(/^(\w+):\s*(.+)$/);
    if (match) {
      const [, key, value] = match;
      if (key === 'name') config.name = value.trim();
      if (key === 'type') config.type = value.trim() as 'text' | 'chat';
      if (key === 'description') config.description = value.trim();
    }
  }

  return {
    config,
    content: body.trim(),
  };
}

/**
 * Parse a YAML file containing multiple prompts.
 * 
 * Format:
 * prompt_name:
 *   system: |
 *     You are a helpful assistant.
 *   user: |
 *     Hello {{name}}!
 *   description: Optional description
 */
export function parseYamlPromptFile(text: string): ParsedYamlFile {
  const data = yaml.load(text) as Record<string, unknown>;
  
  if (!data || typeof data !== 'object') {
    throw new Error('YAML file must contain a dictionary of prompts');
  }

  const prompts: YamlPrompt[] = [];
  
  for (const [name, promptData] of Object.entries(data)) {
    if (!promptData || typeof promptData !== 'object') {
      throw new Error(`Prompt '${name}' must be a dictionary`);
    }

    const pd = promptData as Record<string, unknown>;
    const system = (pd.system as string || '').trim();
    const user = (pd.user as string || '').trim();
    const assistant = (pd.assistant as string || '').trim();
    const description = (pd.description as string || '').trim();
    const type: 'text' | 'chat' = (pd.type as string || (system || user ? 'chat' : 'text')) as 'text' | 'chat';
    
    // Build content string (for storage)
    let content: string;
    if (type === 'chat') {
      const contentParts: string[] = [];
      if (system) contentParts.push(`## system\n${system}`);
      if (user) contentParts.push(`## user\n${user}`);
      if (assistant) contentParts.push(`## assistant\n${assistant}`);
      content = contentParts.join('\n\n');
    } else {
      content = user || system;
    }

    prompts.push({
      name,
      type,
      description,
      system,
      user,
      assistant,
      content,
    });
  }

  return { prompts };
}

/**
 * List prompt names in a YAML file.
 */
export function listYamlPrompts(text: string): string[] {
  const data = yaml.load(text) as Record<string, unknown>;
  if (!data || typeof data !== 'object') {
    return [];
  }
  return Object.keys(data);
}

/**
 * Get a specific prompt from a YAML file.
 */
export function getYamlPrompt(text: string, promptName: string): YamlPrompt | null {
  const { prompts } = parseYamlPromptFile(text);
  return prompts.find(p => p.name === promptName) || null;
}

/**
 * Serialize a prompt config and content back to .prompt.md format.
 */
export function serializePromptFile(config: PromptConfig, content: string): string {
  const lines: string[] = ['---'];
  lines.push(`name: ${config.name}`);
  lines.push(`type: ${config.type}`);
  if (config.description) {
    lines.push(`description: ${config.description}`);
  }
  lines.push('---');
  lines.push('');
  lines.push(content);

  return lines.join('\n');
}

/**
 * Serialize a prompt to YAML format.
 */
export function serializeYamlPrompt(prompt: YamlPrompt): string {
  const obj: Record<string, unknown> = {};
  
  if (prompt.system) obj.system = prompt.system;
  if (prompt.user) obj.user = prompt.user;
  if (prompt.assistant) obj.assistant = prompt.assistant;
  if (prompt.description) obj.description = prompt.description;
  if (prompt.type !== 'chat') obj.type = prompt.type;

  return yaml.dump({ [prompt.name]: obj }, { lineWidth: -1 });
}

/**
 * Extract template variables from prompt content.
 * Matches {{variable}}, {{variable.path}}, etc.
 * Ignores block helpers like {{#if}}, {{/if}}, {{#each}}, etc.
 */
export function extractVariables(content: string): string[] {
  const variables = new Set<string>();

  // Match simple variables: {{variable}} or {{variable.path}}
  // But not block helpers like {{#if}}, {{/if}}, {{else}}, {{this}}
  const variableRegex = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_.]*)\s*\}\}/g;
  let match;

  while ((match = variableRegex.exec(content)) !== null) {
    const varName = match[1].trim();
    // Skip special keywords
    if (!['this', 'else'].includes(varName) && !varName.startsWith('@')) {
      // Get root variable name (before any dots)
      const rootVar = varName.split('.')[0];
      variables.add(rootVar);
    }
  }

  // Also extract from conditionals: {{#if variable}}
  const conditionalRegex = /\{\{\s*#(?:if|unless)\s+([a-zA-Z_][a-zA-Z0-9_.]*)\s*\}\}/g;
  while ((match = conditionalRegex.exec(content)) !== null) {
    const rootVar = match[1].split('.')[0];
    variables.add(rootVar);
  }

  // Also extract from loops: {{#each variable}}
  const loopRegex = /\{\{\s*#each\s+([a-zA-Z_][a-zA-Z0-9_.]*)/g;
  while ((match = loopRegex.exec(content)) !== null) {
    const rootVar = match[1].split('.')[0];
    variables.add(rootVar);
  }

  return Array.from(variables).sort();
}
