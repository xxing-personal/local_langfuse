import type { RunRecord, ParsedRunRecord, ParseSummary } from '../db/types.js';

/**
 * Validates that a parsed object conforms to RunRecord schema.
 */
function validateRunRecord(obj: unknown): { valid: boolean; error?: string } {
  if (typeof obj !== 'object' || obj === null) {
    return { valid: false, error: 'Not an object' };
  }

  const record = obj as Record<string, unknown>;

  // Required: prompt.name
  if (!record.prompt || typeof record.prompt !== 'object') {
    return { valid: false, error: 'Missing required field: prompt' };
  }
  const prompt = record.prompt as Record<string, unknown>;
  if (typeof prompt.name !== 'string' || !prompt.name) {
    return { valid: false, error: 'Missing required field: prompt.name' };
  }

  // Required: input
  if (record.input === undefined) {
    return { valid: false, error: 'Missing required field: input' };
  }
  if (typeof record.input !== 'object' || record.input === null) {
    return { valid: false, error: 'Field "input" must be an object' };
  }

  // Required: started_at
  if (typeof record.started_at !== 'string' || !record.started_at) {
    return { valid: false, error: 'Missing required field: started_at' };
  }

  // Optional field validation
  if (
    record.kind !== undefined &&
    !['app', 'eval', 'notebook'].includes(record.kind as string)
  ) {
    return {
      valid: false,
      error: `Invalid kind: ${record.kind}. Must be 'app', 'eval', or 'notebook'`,
    };
  }

  if (
    record.status !== undefined &&
    !['ok', 'error'].includes(record.status as string)
  ) {
    return {
      valid: false,
      error: `Invalid status: ${record.status}. Must be 'ok' or 'error'`,
    };
  }

  if (record.id !== undefined && typeof record.id !== 'string') {
    return { valid: false, error: 'Field "id" must be a string' };
  }

  return { valid: true };
}

/**
 * Parse JSONL content into run records.
 * Does NOT resolve prompts - use RunQueries.resolveRunRecords for that.
 */
export function parseRunsJsonl(content: string): ParsedRunRecord[] {
  const lines = content.split('\n');
  const results: ParsedRunRecord[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue; // Skip empty lines

    const lineNumber = i + 1;
    const result: ParsedRunRecord = { lineNumber, rawLine: line };

    try {
      const parsed = JSON.parse(line);
      const validation = validateRunRecord(parsed);

      if (!validation.valid) {
        result.parseError = validation.error;
      } else {
        result.record = parsed as RunRecord;
      }
    } catch (e) {
      result.parseError = `JSON parse error: ${(e as Error).message}`;
    }

    results.push(result);
  }

  return results;
}

/**
 * Calculate summary statistics from parsed records.
 */
export function summarizeParsedRecords(records: ParsedRunRecord[]): ParseSummary {
  let parseErrors = 0;
  let ready = 0;
  let warnings = 0;

  for (const r of records) {
    if (r.parseError) {
      parseErrors++;
    } else if (r.resolution) {
      if (r.resolution.status === 'ready') ready++;
      else if (r.resolution.status === 'warning') warnings++;
    }
  }

  return {
    total: records.length,
    valid: records.filter((r) => r.record).length,
    parseErrors,
    ready,
    warnings,
  };
}

/**
 * Streaming JSONL parser for large files.
 * Yields parsed records one at a time without loading entire file into memory.
 */
export async function* parseRunsJsonlStream(
  stream: AsyncIterable<string>
): AsyncGenerator<ParsedRunRecord> {
  let lineNumber = 0;
  let buffer = '';

  for await (const chunk of stream) {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? ''; // Keep incomplete line in buffer

    for (const line of lines) {
      lineNumber++;
      const trimmed = line.trim();
      if (!trimmed) continue;

      const result: ParsedRunRecord = { lineNumber, rawLine: trimmed };

      try {
        const parsed = JSON.parse(trimmed);
        const validation = validateRunRecord(parsed);

        if (!validation.valid) {
          result.parseError = validation.error;
        } else {
          result.record = parsed as RunRecord;
        }
      } catch (e) {
        result.parseError = `JSON parse error: ${(e as Error).message}`;
      }

      yield result;
    }
  }

  // Handle final line without newline
  if (buffer.trim()) {
    lineNumber++;
    const result: ParsedRunRecord = { lineNumber, rawLine: buffer.trim() };
    try {
      const parsed = JSON.parse(buffer.trim());
      const validation = validateRunRecord(parsed);
      if (!validation.valid) {
        result.parseError = validation.error;
      } else {
        result.record = parsed as RunRecord;
      }
    } catch (e) {
      result.parseError = `JSON parse error: ${(e as Error).message}`;
    }
    yield result;
  }
}
