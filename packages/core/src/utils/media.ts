import { createHash } from 'crypto';
import * as path from 'path';

/**
 * Generate a unique, safe filename for imported media.
 * Format: {hash8}_{sanitized_original}.{ext}
 *
 * Examples:
 *   - "a1b2c3d4_audio_output.wav"
 *   - "e5f6g7h8_generated_image.png"
 *
 * @param sourcePath - Original file path
 * @param sourceId - Unique identifier (e.g., run ID)
 * @param index - Index within the artifact array
 */
export function generateSafeMediaFilename(
  sourcePath: string,
  sourceId: string,
  index: number
): string {
  // Create hash from source ID + index for uniqueness
  const hash = createHash('sha256')
    .update(`${sourceId}-${index}`)
    .digest('hex')
    .slice(0, 8);

  // Sanitize original filename (remove unsafe chars, limit length)
  const originalName = path.basename(sourcePath, path.extname(sourcePath));
  const sanitized = originalName
    .replace(/[^a-zA-Z0-9_-]/g, '_')  // Replace unsafe chars
    .replace(/_+/g, '_')              // Collapse multiple underscores
    .slice(0, 32);                    // Limit length

  const ext = path.extname(sourcePath).toLowerCase();

  return `${hash}_${sanitized}${ext}`;
}

/**
 * Standard directory structure for imported media:
 *   {datasetDir}/
 *     assets/
 *       audio/
 *       images/
 *
 * @param mimeType - MIME type of the file
 */
export function getMediaSubdir(mimeType: string): string {
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('image/')) return 'images';
  return 'other';
}

/**
 * Sanitize a relative path to prevent path traversal attacks.
 * Returns null if the path is invalid/dangerous.
 *
 * @param relativePath - Path to sanitize
 */
export function sanitizeRelativePath(relativePath: string): string | null {
  // Normalize separators
  const normalized = relativePath.replace(/\\/g, '/');

  // Check for path traversal attempts
  if (normalized.includes('..') || normalized.startsWith('/')) {
    return null;
  }

  // Remove any leading ./
  return normalized.replace(/^\.\//, '');
}
