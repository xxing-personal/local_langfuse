import type { Message, CompileOptions } from './types.js';
import { getNestedValue } from '../utils/nested.js';

/**
 * Checks if a value is truthy for conditional evaluation.
 * - Empty arrays are falsy
 * - Empty strings are falsy
 * - null/undefined are falsy
 * - 0 is falsy
 * - Everything else follows JavaScript truthiness
 */
function isTruthy(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return Boolean(value);
}

/**
 * Find the matching closing tag for an if block, handling nested blocks and else.
 * Returns { closeStart, elseStart } where elseStart is -1 if no else block.
 */
function findIfClose(
  template: string,
  startIndex: number
): { closeStart: number; elseStart: number } {
  let depth = 1;
  let i = startIndex;
  let elseStart = -1;

  while (i < template.length && depth > 0) {
    const remainingText = template.slice(i);

    // Check for nested opening if tag
    const openMatch = remainingText.match(/^\{\{\s*#if\s+/);
    if (openMatch) {
      depth++;
      i += openMatch[0].length;
      continue;
    }

    // Check for else (only at depth 1)
    const elseMatch = remainingText.match(/^\{\{\s*else\s*\}\}/);
    if (elseMatch && depth === 1) {
      elseStart = i;
      i += elseMatch[0].length;
      continue;
    }

    // Check for closing if tag
    const closeMatch = remainingText.match(/^\{\{\s*\/if\s*\}\}/);
    if (closeMatch) {
      depth--;
      if (depth === 0) {
        return { closeStart: i, elseStart };
      }
      i += closeMatch[0].length;
      continue;
    }

    i++;
  }

  return { closeStart: -1, elseStart: -1 };
}

/**
 * Find the matching closing tag for an unless block, handling nested blocks.
 */
function findUnlessClose(
  template: string,
  startIndex: number
): number {
  let depth = 1;
  let i = startIndex;

  while (i < template.length && depth > 0) {
    const remainingText = template.slice(i);

    // Check for nested opening unless tag
    const openMatch = remainingText.match(/^\{\{\s*#unless\s+/);
    if (openMatch) {
      depth++;
      i += openMatch[0].length;
      continue;
    }

    // Check for closing unless tag
    const closeMatch = remainingText.match(/^\{\{\s*\/unless\s*\}\}/);
    if (closeMatch) {
      depth--;
      if (depth === 0) {
        return i;
      }
      i += closeMatch[0].length;
      continue;
    }

    i++;
  }

  return -1;
}

/**
 * Process {{#if condition}}...{{else}}...{{/if}} blocks.
 * Undefined variables are treated as falsy.
 */
function processConditionals(
  template: string,
  vars: Record<string, unknown>
): string {
  let result = template;
  let madeChange = true;
  let iterations = 0;
  const maxIterations = 100;

  // Process #if blocks - keep looping until no more changes
  while (madeChange && iterations < maxIterations) {
    madeChange = false;
    const ifOpenPattern = /\{\{\s*#if\s+(@?[a-zA-Z_][a-zA-Z0-9_.]*)\s*\}\}/g;
    const match = ifOpenPattern.exec(result);

    if (!match) break;

    const [fullOpenTag, conditionPath] = match;
    const openEnd = match.index + fullOpenTag.length;

    // Find matching close and potential else
    const { closeStart, elseStart } = findIfClose(result, openEnd);
    if (closeStart === -1) {
      iterations++;
      continue;
    }

    // Find the full close tag
    const closeMatch = result.slice(closeStart).match(/^\{\{\s*\/if\s*\}\}/);
    if (!closeMatch) {
      iterations++;
      continue;
    }

    const closeEnd = closeStart + closeMatch[0].length;

    // Get the condition value (undefined is treated as falsy)
    const value = getNestedValue(vars, conditionPath);

    let replacement: string;
    if (elseStart !== -1) {
      // Has else block
      const elseTag = result.slice(elseStart).match(/^\{\{\s*else\s*\}\}/);
      const elseTagEnd = elseStart + (elseTag?.[0].length ?? 0);

      const ifContent = result.slice(openEnd, elseStart);
      const elseContent = result.slice(elseTagEnd, closeStart);
      replacement = isTruthy(value) ? ifContent : elseContent;
    } else {
      // No else block
      const ifContent = result.slice(openEnd, closeStart);
      replacement = isTruthy(value) ? ifContent : '';
    }

    result = result.slice(0, match.index) + replacement + result.slice(closeEnd);
    madeChange = true;
    iterations++;
  }

  // Process #unless blocks
  madeChange = true;
  iterations = 0;

  while (madeChange && iterations < maxIterations) {
    madeChange = false;
    const unlessOpenPattern = /\{\{\s*#unless\s+(@?[a-zA-Z_][a-zA-Z0-9_.]*)\s*\}\}/g;
    const match = unlessOpenPattern.exec(result);

    if (!match) break;

    const [fullOpenTag, conditionPath] = match;
    const openEnd = match.index + fullOpenTag.length;

    // Find matching close
    const closeStart = findUnlessClose(result, openEnd);
    if (closeStart === -1) {
      iterations++;
      continue;
    }

    // Find the full close tag
    const closeMatch = result.slice(closeStart).match(/^\{\{\s*\/unless\s*\}\}/);
    if (!closeMatch) {
      iterations++;
      continue;
    }

    const closeEnd = closeStart + closeMatch[0].length;

    // Get the condition value (undefined is treated as falsy)
    const value = getNestedValue(vars, conditionPath);
    const content = result.slice(openEnd, closeStart);
    const replacement = isTruthy(value) ? '' : content;

    result = result.slice(0, match.index) + replacement + result.slice(closeEnd);
    madeChange = true;
    iterations++;
  }

  return result;
}

/**
 * Find the matching closing tag for a block, handling nested blocks.
 */
function findMatchingClose(
  template: string,
  startIndex: number,
  openTag: string,
  closeTag: string
): number {
  let depth = 1;
  let i = startIndex;

  while (i < template.length && depth > 0) {
    const remainingText = template.slice(i);

    // Check for opening tag
    const openMatch = remainingText.match(new RegExp(`^\\{\\{\\s*#${openTag}\\s+`));
    if (openMatch) {
      depth++;
      i += openMatch[0].length;
      continue;
    }

    // Check for closing tag
    const closeMatch = remainingText.match(new RegExp(`^\\{\\{\\s*\\/${closeTag}\\s*\\}\\}`));
    if (closeMatch) {
      depth--;
      if (depth === 0) {
        return i;
      }
      i += closeMatch[0].length;
      continue;
    }

    i++;
  }

  return -1; // No matching close found
}

/**
 * Process {{#each array}}...{{/each}} blocks.
 * Supports:
 * - {{this}} for current item (if item is primitive)
 * - {{@index}} for current index
 * - {{@first}} for first item check
 * - {{@last}} for last item check
 * - {{property}} for object properties
 */
function processLoops(
  template: string,
  vars: Record<string, unknown>
): string {
  let result = template;
  let iterations = 0;
  const maxIterations = 100;

  // Pattern to find opening each tag
  const openPattern = /\{\{\s*#each\s+([a-zA-Z_][a-zA-Z0-9_.]*)(?:\s+as\s+\|([a-zA-Z_][a-zA-Z0-9_]*)\|)?\s*\}\}/g;

  while (iterations < maxIterations) {
    openPattern.lastIndex = 0;
    const openMatch = openPattern.exec(result);

    if (!openMatch) break;

    const [fullOpenTag, arrayPath, itemName = 'this'] = openMatch;
    const openEnd = openMatch.index + fullOpenTag.length;

    // Find matching close tag
    const closeStart = findMatchingClose(result, openEnd, 'each', 'each');
    if (closeStart === -1) {
      // No matching close found, skip this one
      iterations++;
      continue;
    }

    // Find the full close tag
    const closeMatch = result.slice(closeStart).match(/^\{\{\s*\/each\s*\}\}/);
    if (!closeMatch) {
      iterations++;
      continue;
    }

    const closeEnd = closeStart + closeMatch[0].length;
    const content = result.slice(openEnd, closeStart);

    // Get the array items
    const items = getNestedValue(vars, arrayPath);
    let replacement = '';

    if (Array.isArray(items) && items.length > 0) {
      const parts: string[] = [];

      for (let i = 0; i < items.length; i++) {
        const item = items[i];

        // Create context with item and loop metadata
        const itemVars: Record<string, unknown> = {
          ...vars,
          '@index': i,
          '@first': i === 0,
          '@last': i === items.length - 1,
        };

        // Handle the item binding
        if (typeof item === 'object' && item !== null) {
          // Spread object properties into context
          Object.assign(itemVars, item as Record<string, unknown>);
          itemVars[itemName] = item;
        } else {
          // Primitive value - bind to itemName and 'this'
          itemVars[itemName] = item;
          itemVars['this'] = item;
        }

        // Process the content for this item (recursively handle nested loops/conditionals)
        let itemContent = content;
        itemContent = processConditionals(itemContent, itemVars);
        itemContent = processLoops(itemContent, itemVars);
        itemContent = processVariables(itemContent, itemVars, false);

        parts.push(itemContent);
      }

      replacement = parts.join('');
    }

    result = result.slice(0, openMatch.index) + replacement + result.slice(closeEnd);
    iterations++;
  }

  return result;
}

/**
 * Process simple variable substitutions.
 * - {{var}} replaces with String(value)
 * - {{{var}}} replaces with raw value (JSON.stringify for objects)
 */
function processVariables(
  template: string,
  vars: Record<string, unknown>,
  strict: boolean
): string {
  // Triple braces first (more specific pattern)
  // Supports: {{{var}}}, {{{var.nested}}}, {{{array[0]}}}, {{{array[0].prop}}}
  const triplePattern = /\{\{\{([a-zA-Z_@][a-zA-Z0-9_.\[\]]*)\}\}\}/g;

  let result = template.replace(triplePattern, (match, varPath) => {
    const value = getNestedValue(vars, varPath);

    if (value === undefined) {
      if (strict) {
        throw new Error(`Missing variable: ${varPath}`);
      }
      return match;
    }

    // Triple braces: raw JSON injection
    if (typeof value === 'string') {
      return value;
    }
    return JSON.stringify(value);
  });

  // Double braces
  // Supports: {{var}}, {{var.nested}}, {{array[0]}}, {{array[0].prop}}
  const doublePattern = /\{\{\s*([a-zA-Z_@][a-zA-Z0-9_.\[\]]*)\s*\}\}/g;

  result = result.replace(doublePattern, (match, varPath) => {
    const value = getNestedValue(vars, varPath);

    if (value === undefined) {
      if (strict) {
        throw new Error(`Missing variable: ${varPath}`);
      }
      return match;
    }

    // Double braces: string substitution
    return String(value);
  });

  return result;
}

/**
 * Compiles a template string by substituting variables and processing blocks.
 *
 * Supports:
 * - {{var}} replaces with String(value)
 * - {{{var}}} replaces with raw value (JSON.stringify for objects)
 * - {{var.nested.path}} for nested property access
 * - {{#if condition}}...{{else}}...{{/if}} for conditionals
 * - {{#unless condition}}...{{/unless}} for negative conditionals
 * - {{#each array}}...{{/each}} for loops
 *
 * @param template - Template string with placeholders
 * @param vars - Variable values to substitute
 * @param options - Compilation options
 * @returns Compiled string with variables substituted
 */
export function compile(
  template: string,
  vars: Record<string, unknown>,
  options: CompileOptions = {}
): string {
  const strict = options.strict ?? false;

  // Process in order: loops first (they recursively handle their content),
  // then conditionals at top level, then variables
  let result = template;
  result = processLoops(result, vars);
  result = processConditionals(result, vars);
  result = processVariables(result, vars, strict);

  return result;
}

/**
 * Compiles chat messages by substituting variables in each message's content.
 *
 * @param messages - Array of chat messages
 * @param vars - Variable values to substitute
 * @param options - Compilation options
 * @returns New array of messages with variables substituted
 */
export function compileChat(
  messages: Message[],
  vars: Record<string, unknown>,
  options: CompileOptions = {}
): Message[] {
  return messages.map(msg => ({
    ...msg,
    content: compile(msg.content, vars, options),
  }));
}

/**
 * Extracts all variable names from a template string.
 *
 * @param template - Template string with placeholders
 * @returns Array of unique variable names found in the template
 */
export function extractVariables(template: string): string[] {
  const vars = new Set<string>();

  // Match simple variables: {{variable}} or {{{variable}}} including array indices
  const varPattern = /\{\{\{?([a-zA-Z_][a-zA-Z0-9_.\[\]]*)\}?\}\}/g;
  let match;
  while ((match = varPattern.exec(template)) !== null) {
    // Get root variable name (before any dots or array indices)
    // e.g., "audio[0].transcript" -> "audio", "input.audio[0]" -> "input"
    const rootVar = match[1].split('.')[0].replace(/\[\d+\]$/, '');
    vars.add(rootVar);
  }

  // Match conditionals: {{#if variable}} or {{#unless variable}}
  const condPattern = /\{\{\s*#(?:if|unless)\s+([a-zA-Z_][a-zA-Z0-9_.]*)\s*\}\}/g;
  while ((match = condPattern.exec(template)) !== null) {
    const rootVar = match[1].split('.')[0];
    vars.add(rootVar);
  }

  // Match loops: {{#each variable}}
  const eachPattern = /\{\{\s*#each\s+([a-zA-Z_][a-zA-Z0-9_.]*)/g;
  while ((match = eachPattern.exec(template)) !== null) {
    const rootVar = match[1].split('.')[0];
    vars.add(rootVar);
  }

  return Array.from(vars);
}

/**
 * Extracts variables from chat messages.
 *
 * @param messages - Array of chat messages
 * @returns Array of unique variable names found across all messages
 */
export function extractChatVariables(messages: Message[]): string[] {
  const vars = new Set<string>();

  for (const msg of messages) {
    for (const v of extractVariables(msg.content)) {
      vars.add(v);
    }
  }

  return Array.from(vars);
}

/**
 * Validates that all required variables are provided.
 *
 * @param template - Template string to check
 * @param vars - Variables that will be provided
 * @returns Object with missing variables and a valid flag
 */
export function validateVariables(
  template: string,
  vars: Record<string, unknown>
): { valid: boolean; missing: string[] } {
  const required = extractVariables(template);
  const missing = required.filter(v => vars[v] === undefined);

  return {
    valid: missing.length === 0,
    missing,
  };
}
