/**
 * Shared JSONL parsing, serialization, and validation utilities for datasets.
 * Used by both CLI and extension to ensure consistent behavior.
 */

/**
 * Reference to a media file (audio or image).
 * Used for multimedia dataset support.
 */
export interface MediaRef {
  /** Relative path to the media file */
  path: string;
  /** MIME type (e.g., "audio/wav", "image/png") */
  mimeType?: string;
  /** For audio: optional transcript text */
  transcript?: string;
  /** For images: optional description/alt text */
  description?: string;
}

/**
 * Canonical dataset row structure.
 * This is the single source of truth for dataset row shape across the codebase.
 */
export interface DatasetRow {
  input: Record<string, unknown>;
  expected?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  /** Top-level audio files for this row (can be a conversation) */
  audio?: MediaRef[];
  /** Top-level image files for this row */
  images?: MediaRef[];
}

/**
 * Result of parsing a single JSONL line.
 */
export interface ParsedLine {
  /** 0-based line index */
  index: number;
  /** Parsed row data (null if parse error) */
  row: DatasetRow | null;
  /** Original raw line content (preserved for safe round-tripping) */
  raw: string;
  /** Parse error message if any */
  error?: string;
}

/**
 * Result of parsing JSONL content.
 */
export interface ParseResult {
  lines: ParsedLine[];
  validCount: number;
  errorCount: number;
  errorIndices: number[];
}

/**
 * Parses JSONL content with error tolerance.
 * Returns both parsed rows and raw lines for safe round-tripping.
 * Invalid lines are preserved (with error flag) rather than discarded.
 */
export function parseDatasetJsonl(content: string): ParseResult {
  const rawLines = content.split('\n').filter(line => line.trim());
  const lines: ParsedLine[] = rawLines.map((raw, index) => {
    try {
      const obj = JSON.parse(raw);
      if (!obj.input || typeof obj.input !== 'object' || Array.isArray(obj.input)) {
        return { index, row: null, raw, error: 'Missing or invalid "input" field' };
      }
      return {
        index,
        row: {
          input: obj.input,
          expected: obj.expected,
          metadata: obj.metadata,
          audio: obj.audio,
          images: obj.images,
        },
        raw,
      };
    } catch (e) {
      return { index, row: null, raw, error: (e as Error).message };
    }
  });

  const errorIndices = lines.filter(l => l.error).map(l => l.index);
  return {
    lines,
    validCount: lines.length - errorIndices.length,
    errorCount: errorIndices.length,
    errorIndices,
  };
}

/**
 * Strict parsing for CLI eval (throws on any error).
 * Use this when you need to fail fast on invalid data.
 */
export function parseDatasetJsonlStrict(content: string): DatasetRow[] {
  const result = parseDatasetJsonl(content);
  if (result.errorCount > 0) {
    const firstError = result.lines.find(l => l.error)!;
    throw new Error(`Row ${firstError.index + 1}: ${firstError.error}`);
  }
  return result.lines.map(l => l.row!);
}

/**
 * Serializes parsed lines back to JSONL format.
 * Preserves raw lines for error rows to avoid data loss.
 */
export function serializeDatasetJsonl(lines: ParsedLine[]): string {
  return lines.map(line => {
    if (line.error || !line.row) {
      // Preserve original malformed line exactly as-is
      return line.raw;
    }
    return JSON.stringify(line.row);
  }).join('\n');
}

/**
 * Validates a single row object.
 * Used by RowEditor for individual row validation.
 */
export function validateDatasetRow(obj: unknown): { valid: boolean; error?: string } {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
    return { valid: false, error: 'Must be a JSON object' };
  }
  const record = obj as Record<string, unknown>;
  if (!record.input || typeof record.input !== 'object' || Array.isArray(record.input)) {
    return { valid: false, error: 'Missing or invalid "input" field (must be object)' };
  }
  if (record.expected !== undefined) {
    if (typeof record.expected !== 'object' || record.expected === null || Array.isArray(record.expected)) {
      return { valid: false, error: '"expected" must be an object if provided' };
    }
  }
  if (record.metadata !== undefined) {
    if (typeof record.metadata !== 'object' || record.metadata === null || Array.isArray(record.metadata)) {
      return { valid: false, error: '"metadata" must be an object if provided' };
    }
  }
  // Validate audio field if present
  if (record.audio !== undefined) {
    const audioValidation = validateMediaRefArray(record.audio, 'audio');
    if (!audioValidation.valid) return audioValidation;
  }
  // Validate images field if present
  if (record.images !== undefined) {
    const imagesValidation = validateMediaRefArray(record.images, 'images');
    if (!imagesValidation.valid) return imagesValidation;
  }
  return { valid: true };
}

/**
 * Validates an array of MediaRef objects.
 */
function validateMediaRefArray(arr: unknown, fieldName: string): { valid: boolean; error?: string } {
  if (!Array.isArray(arr)) {
    return { valid: false, error: `"${fieldName}" must be an array if provided` };
  }
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      return { valid: false, error: `"${fieldName}[${i}]" must be an object` };
    }
    if (typeof (item as Record<string, unknown>).path !== 'string') {
      return { valid: false, error: `"${fieldName}[${i}].path" must be a string` };
    }
  }
  return { valid: true };
}

/**
 * Validates a MediaRef object structure.
 * Exported for use in extension RowEditor.
 */
export function validateMediaRef(obj: unknown): { valid: boolean; error?: string } {
  if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
    return { valid: false, error: 'MediaRef must be an object' };
  }
  const record = obj as Record<string, unknown>;
  if (typeof record.path !== 'string' || !record.path.trim()) {
    return { valid: false, error: 'MediaRef.path must be a non-empty string' };
  }
  if (record.mimeType !== undefined && typeof record.mimeType !== 'string') {
    return { valid: false, error: 'MediaRef.mimeType must be a string if provided' };
  }
  if (record.transcript !== undefined && typeof record.transcript !== 'string') {
    return { valid: false, error: 'MediaRef.transcript must be a string if provided' };
  }
  if (record.description !== undefined && typeof record.description !== 'string') {
    return { valid: false, error: 'MediaRef.description must be a string if provided' };
  }
  return { valid: true };
}

/**
 * Counts rows in JSONL content without full parsing.
 * Useful for UI display when you just need the count.
 */
export function countDatasetRows(content: string): number {
  return content.split('\n').filter(line => line.trim()).length;
}
