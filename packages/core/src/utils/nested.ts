/**
 * Shared utility for traversing nested object paths.
 * Used by both prompt compiler and eval scorers.
 */

/**
 * Gets a nested value from an object using dot notation and array indexing.
 *
 * Supports:
 * - Dot notation: "user.name", "output.summary"
 * - Array indices: "items[0]", "audio[2]"
 * - Mixed paths: "users[0].name", "audio[0].transcript"
 * - @ prefixed paths: "@index", "@first", "@last" (for loop contexts)
 *
 * @param obj - The object to traverse
 * @param path - Dot-separated path with optional array indices
 * @returns The value at the path, or undefined if not found
 *
 * @example
 * getNestedValue({ a: { b: 1 } }, 'a.b') // => 1
 * getNestedValue({ items: [1, 2, 3] }, 'items[1]') // => 2
 * getNestedValue({ users: [{ name: 'Alice' }] }, 'users[0].name') // => 'Alice'
 * getNestedValue({ '@index': 5 }, '@index') // => 5
 */
export function getNestedValue(obj: unknown, path: string): unknown {
  if (obj === null || obj === undefined) {
    return undefined;
  }

  // Handle @ prefixed paths (like @index, @first, @last) as direct keys
  if (path.startsWith('@')) {
    return typeof obj === 'object' ? (obj as Record<string, unknown>)[path] : undefined;
  }

  // Split by dots, but preserve array indices
  // e.g., "audio[0].transcript" -> ["audio[0]", "transcript"]
  const parts = path.split('.');
  let current: unknown = obj;

  for (const part of parts) {
    if (current === null || current === undefined) {
      return undefined;
    }
    if (typeof current !== 'object') {
      return undefined;
    }

    // Check for array index syntax: name[index]
    const arrayMatch = part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\[(\d+)\]$/);
    if (arrayMatch) {
      const [, arrayName, indexStr] = arrayMatch;
      const index = parseInt(indexStr, 10);
      const arr = (current as Record<string, unknown>)[arrayName];
      if (Array.isArray(arr) && index >= 0 && index < arr.length) {
        current = arr[index];
      } else {
        return undefined;
      }
    } else {
      // Regular property access
      current = (current as Record<string, unknown>)[part];
    }
  }

  return current;
}
