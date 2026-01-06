/**
 * Shared error parsing utilities for LLM providers.
 */

import { LLMError } from './types.js';

/**
 * Parses error details from an API response.
 * Attempts JSON parsing first, falls back to text, then status code.
 *
 * Supports common error formats:
 * - OpenAI/Anthropic: { error: { message: "..." } }
 * - Google: { error: { message: "...", status: "..." } }
 *
 * @param response - The fetch Response object
 * @returns Error message string
 */
export async function parseErrorMessage(response: Response): Promise<string> {
  // Try JSON parsing first
  try {
    const clone = response.clone();
    const data = await clone.json() as {
      error?: {
        message?: string;
        status?: string;
      };
    };

    // OpenAI/Anthropic format
    if (data?.error?.message) {
      return data.error.message;
    }

    // Google format (may have status code in error)
    if (data?.error?.status) {
      return `${data.error.status}: ${data.error.message || 'Unknown error'}`;
    }

    // Fallback: stringify the error object if present
    if (data?.error) {
      return JSON.stringify(data.error);
    }
  } catch {
    // JSON parse failed, try text
  }

  // Try text response (for non-JSON error pages)
  try {
    const text = await response.text();
    if (text && text.length < 500) {
      return text;
    }
  } catch {
    // Text read failed
  }

  // Fallback to status code
  return `HTTP ${response.status} ${response.statusText || 'Error'}`;
}

/**
 * Determines if an error is retryable based on HTTP status code.
 *
 * Retryable errors:
 * - 429: Rate limit exceeded
 * - 5xx: Server errors
 *
 * @param status - HTTP status code
 * @returns true if the request should be retried
 */
export function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * Creates an LLMError from a failed API response.
 * Combines error message parsing and retry determination.
 *
 * @param response - The fetch Response object
 * @param provider - Provider name for error context
 * @returns LLMError instance
 */
export async function createLLMErrorFromResponse(
  response: Response,
  provider: string
): Promise<LLMError> {
  const message = await parseErrorMessage(response);
  const retryable = isRetryableStatus(response.status);
  return new LLMError(message, provider, response.status, retryable);
}
