/**
 * @local-promptops/sdk - TypeScript SDK for local prompt management
 *
 * @example
 * ```typescript
 * import { PromptManager } from '@local-promptops/sdk';
 *
 * const manager = new PromptManager('./prompts.db');
 *
 * // Get a prompt by name (uses 'production' label by default)
 * const prompt = manager.getPrompt('greeting');
 *
 * // Compile with variables
 * const result = manager.compile(prompt, { name: 'World' });
 *
 * // Log a run for observability
 * manager.logRun({
 *   promptVersionId: prompt.versionId,
 *   input: { name: 'World' },
 *   output: result,
 *   labelUsed: 'production',
 * });
 *
 * manager.close();
 * ```
 */

export { PromptManager } from './manager.js';
export type {
  PromptRef,
  GetPromptOptions,
  RunParams,
  Message,
} from './types.js';
