/**
 * JSONL parsing and serialization utilities.
 * These were previously imported from @local-promptops/core.
 */

export interface MediaRef {
  path?: string;
  url?: string;
  mimeType?: string;
}

export interface DatasetRow {
  input: Record<string, unknown>;
  expected?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  audio?: MediaRef[];
  images?: MediaRef[];
}

export interface ParsedLine {
  index: number;
  row?: DatasetRow;
  raw: string;
  error?: string;
}

export interface ParseResult {
  lines: ParsedLine[];
  validCount: number;
  errorCount: number;
  errorIndices: number[];
}

/**
 * Parse JSONL content into structured dataset rows.
 */
export function parseDatasetJsonl(content: string): ParseResult {
  const lines: ParsedLine[] = [];
  const errorIndices: number[] = [];
  let validCount = 0;
  let errorCount = 0;

  const rawLines = content.split('\n');

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i].trim();
    if (!raw) continue; // Skip empty lines

    try {
      const parsed = JSON.parse(raw);

      // Validate basic structure
      if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('Row must be an object');
      }

      if (!parsed.input || typeof parsed.input !== 'object') {
        throw new Error('Row must have an "input" object');
      }

      const row: DatasetRow = {
        input: parsed.input,
        expected: parsed.expected,
        metadata: parsed.metadata,
        audio: parsed.audio,
        images: parsed.images,
      };

      lines.push({ index: lines.length, row, raw });
      validCount++;
    } catch (e) {
      lines.push({
        index: lines.length,
        raw,
        error: (e as Error).message,
      });
      errorIndices.push(lines.length - 1);
      errorCount++;
    }
  }

  return { lines, validCount, errorCount, errorIndices };
}

/**
 * Serialize parsed lines back to JSONL format.
 */
export function serializeDatasetJsonl(lines: ParsedLine[]): string {
  return lines
    .map((line) => {
      if (line.row) {
        // Serialize the row object
        const obj: Record<string, unknown> = { input: line.row.input };
        if (line.row.expected) obj.expected = line.row.expected;
        if (line.row.metadata) obj.metadata = line.row.metadata;
        if (line.row.audio) obj.audio = line.row.audio;
        if (line.row.images) obj.images = line.row.images;
        return JSON.stringify(obj);
      }
      // Preserve raw line for parse errors
      return line.raw;
    })
    .join('\n');
}

/**
 * Validate a dataset row structure.
 */
export function validateDatasetRow(row: unknown): { valid: boolean; error?: string } {
  if (typeof row !== 'object' || row === null) {
    return { valid: false, error: 'Row must be an object' };
  }

  const obj = row as Record<string, unknown>;

  if (!obj.input || typeof obj.input !== 'object') {
    return { valid: false, error: 'Row must have an "input" object' };
  }

  if (obj.expected !== undefined && typeof obj.expected !== 'object') {
    return { valid: false, error: '"expected" must be an object if present' };
  }

  if (obj.metadata !== undefined && typeof obj.metadata !== 'object') {
    return { valid: false, error: '"metadata" must be an object if present' };
  }

  return { valid: true };
}

/**
 * Parse a runs JSONL file.
 */
export interface ParsedRunRecord {
  lineNumber: number;
  raw: string;
  parseError?: string;
  data?: {
    promptName?: string;
    promptVersionId?: string;
    labelUsed?: string;
    input: Record<string, unknown>;
    output?: unknown;
    latencyMs?: number;
    tokensIn?: number;
    tokensOut?: number;
    costUsd?: number;
    status?: string;
    errorText?: string;
    metadata?: Record<string, unknown>;
  };
  // Resolution state (filled by RunQueries)
  resolution?: {
    promptId?: string;
    versionId?: string;
    status: 'ready' | 'warning' | 'error';
    message?: string;
  };
}

export function parseRunsJsonl(content: string): ParsedRunRecord[] {
  const records: ParsedRunRecord[] = [];
  const lines = content.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;

    const record: ParsedRunRecord = {
      lineNumber: i + 1,
      raw,
    };

    try {
      const parsed = JSON.parse(raw);

      if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('Run must be an object');
      }

      if (!parsed.input || typeof parsed.input !== 'object') {
        throw new Error('Run must have an "input" object');
      }

      record.data = {
        promptName: parsed.promptName || parsed.prompt_name,
        promptVersionId: parsed.promptVersionId || parsed.prompt_version_id,
        labelUsed: parsed.labelUsed || parsed.label_used,
        input: parsed.input,
        output: parsed.output,
        latencyMs: parsed.latencyMs || parsed.latency_ms,
        tokensIn: parsed.tokensIn || parsed.tokens_in,
        tokensOut: parsed.tokensOut || parsed.tokens_out,
        costUsd: parsed.costUsd || parsed.cost_usd,
        status: parsed.status || 'ok',
        errorText: parsed.errorText || parsed.error_text,
        metadata: parsed.metadata,
      };
    } catch (e) {
      record.parseError = (e as Error).message;
    }

    records.push(record);
  }

  return records;
}

