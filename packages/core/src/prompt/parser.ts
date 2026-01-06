import * as yaml from 'yaml';
import { createHash } from 'crypto';
import type { PromptConfig, ParsedPrompt } from './types.js';

/**
 * Regex to match YAML frontmatter (--- at start and end)
 */
const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/;

/**
 * Parses a prompt file with YAML frontmatter.
 *
 * Expected format:
 * ```
 * ---
 * type: text
 * name: my-prompt
 * ...
 * ---
 *
 * Prompt content here with {{variables}}
 * ```
 */
export function parsePromptFile(fileContent: string): ParsedPrompt {
  const match = fileContent.match(FRONTMATTER_REGEX);

  if (!match) {
    throw new Error('Invalid prompt file: missing YAML frontmatter. Expected format:\n---\ntype: text\nname: my-prompt\n---\n\nYour prompt here');
  }

  const [, frontmatter, body] = match;
  let config: PromptConfig;

  try {
    config = yaml.parse(frontmatter) as PromptConfig;
  } catch (e) {
    throw new Error(`Invalid YAML frontmatter: ${(e as Error).message}`);
  }

  // Validate required fields
  const validTypes = ['text', 'chat', 'image', 'realtime'];
  if (!config.type || !validTypes.includes(config.type)) {
    throw new Error(`Invalid prompt: "type" must be one of: ${validTypes.join(', ')}`);
  }

  if (!config.name || typeof config.name !== 'string') {
    throw new Error('Invalid prompt: "name" is required and must be a string');
  }

  // Validate name format (alphanumeric, hyphens, underscores)
  if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(config.name)) {
    throw new Error('Invalid prompt name: must start with a letter and contain only alphanumeric characters, hyphens, and underscores');
  }

  const content = body.trim();

  // For chat prompts, validate JSON content
  if (config.type === 'chat') {
    try {
      const messages = JSON.parse(content);
      if (!Array.isArray(messages)) {
        throw new Error('Chat prompt content must be a JSON array of messages');
      }
      for (const msg of messages) {
        if (!msg.role || !msg.content) {
          throw new Error('Each message must have "role" and "content" fields');
        }
        if (!['system', 'user', 'assistant'].includes(msg.role)) {
          throw new Error(`Invalid role "${msg.role}": must be "system", "user", or "assistant"`);
        }
      }
    } catch (e) {
      if (e instanceof SyntaxError) {
        throw new Error(`Chat prompt content is not valid JSON: ${e.message}`);
      }
      throw e;
    }
  }

  // Generate content hash (includes config for full dedupe)
  const contentHash = createHash('sha256')
    .update(JSON.stringify(config) + content)
    .digest('hex')
    .slice(0, 16);

  return { config, content, contentHash };
}

/**
 * Serializes a prompt config and content back to file format.
 */
export function serializePromptFile(config: PromptConfig, content: string): string {
  const frontmatter = yaml.stringify(config, {
    lineWidth: 0, // Disable line wrapping
  });
  return `---\n${frontmatter}---\n\n${content}\n`;
}

/**
 * Validates a prompt name
 */
export function isValidPromptName(name: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(name);
}
