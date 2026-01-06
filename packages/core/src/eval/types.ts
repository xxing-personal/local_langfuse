// Import and re-export runner type from constants for backwards compatibility
import { type RunnerType, RUNNER_TYPES } from './constants.js';
export { type RunnerType, RUNNER_TYPES };

/**
 * Configuration for realtime audio runner
 */
export interface RealtimeRunnerConfig {
  /** Model to use for realtime API (default: gpt-4o-realtime-preview) */
  model?: string;
  /** Voice for text-to-speech output (default: alloy) */
  voice?: 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer';
  /** Input audio format (default: pcm16) */
  inputFormat?: 'pcm16' | 'g711_ulaw' | 'g711_alaw';
  /** Output audio format (default: pcm16) */
  outputFormat?: 'pcm16' | 'g711_ulaw' | 'g711_alaw';
}

/**
 * Image edit configuration for inpainting/editing mode
 */
export interface ImageEditConfig {
  /** Source for base image: 'images[0]' (default), 'images[N]', or a path */
  imageSource?: string;
  /** Source for mask image: 'images[1]' (default if present), 'images[N]', or a path */
  maskSource?: string;
  /** Allow editing without a mask (full-image edit) */
  allowMissingMask?: boolean;
}

/**
 * Configuration for image generation runner
 */
export interface ImageRunnerConfig {
  /** Mode: 'generate' for new images, 'edit' for inpainting/editing (default: generate) */
  mode?: 'generate' | 'edit';
  /** Model to use for image generation (default: gpt-image-1) */
  model?: string;
  /** Image size (default: 1024x1024) */
  size?: '256x256' | '512x512' | '1024x1024' | '1792x1024' | '1024x1792' | '2048x2048' | '4096x4096' | 'auto';
  /** Image quality (default: auto) */
  quality?: 'standard' | 'hd' | 'low' | 'medium' | 'high' | 'auto';
  /** Image style - only for DALL-E models (default: vivid) */
  style?: 'vivid' | 'natural';
  /** Number of images to generate (default: 1) */
  n?: number;
  /** Response format: 'b64_json' or 'url' (default: b64_json) */
  responseFormat?: 'b64_json' | 'url';
  /** Background transparency - for supported models (default: opaque) */
  background?: 'transparent' | 'opaque' | 'auto';
  /** Output format - for supported models (default: png) */
  outputFormat?: 'png' | 'jpeg' | 'webp';
  /** Aspect ratio - for Gemini models (e.g., "1:1", "16:9", "9:16") */
  aspectRatio?: string;
  /** Edit configuration (only when mode: edit) */
  edit?: ImageEditConfig;
}

/**
 * Parsed evaluation specification
 */
export interface ParsedEvalSpec {
  name: string;
  dataset: string;
  prompt: {
    name: string;
    ref: string; // "label:production" or "version:3"
  };
  runner: {
    /** Runner type: sync (default), realtime, or image */
    type?: RunnerType;
    concurrency: number;
    retries: number;
    timeout?: number;
    /** Configuration for realtime runner (only when type: realtime) */
    realtime?: RealtimeRunnerConfig;
    /** Configuration for image runner (only when type: image) */
    image?: ImageRunnerConfig;
  };
  scorers: ScorerConfig[];
}

/**
 * Scorer configuration
 */
export type ScorerConfig =
  | ExactMatchScorer
  | ContainsScorer
  | RegexScorer
  | LlmJudgeScorer
  | CustomScorer;

export interface ExactMatchScorer {
  type: 'exact_match';
  field: string;
  expectedField: string;
  caseSensitive?: boolean;
}

export interface ContainsScorer {
  type: 'contains';
  field: string;
  value: string;
  caseSensitive?: boolean;
}

export interface RegexScorer {
  type: 'regex';
  field: string;
  pattern: string;
  flags?: string;
}

export interface LlmJudgeScorer {
  type: 'llm_judge';
  rubric: string;
  model?: {
    provider: string;
    model: string;
    temperature?: number;
  };
}

export interface CustomScorer {
  type: 'custom';
  name: string;
  config?: Record<string, unknown>;
}

/**
 * Result of scoring a single item
 */
export interface ScorerResult {
  name: string;
  score: number; // 0-1 normalized
  passed: boolean;
  details?: Record<string, unknown>;
  error?: string;
}

/**
 * Artifact reference for multimedia outputs
 */
export interface ArtifactRef {
  /** Relative path to the artifact file */
  path: string;
  /** MIME type of the artifact */
  mimeType: string;
  /** File size in bytes */
  sizeBytes?: number;
  /** Output format (png, jpeg, webp, wav, etc.) */
  format?: string;
  /** Image width in pixels */
  width?: number;
  /** Image height in pixels */
  height?: number;
  /** SHA256 hash of the file content */
  sha256?: string;
  /** Original URL if downloaded from API (for url response format) */
  sourceUrl?: string;
}

/**
 * Result of evaluating a single dataset row
 */
export interface EvalRowResult {
  rowIndex: number;
  input: Record<string, unknown>;
  output: unknown;
  expected?: Record<string, unknown>;
  scores: ScorerResult[];
  error?: string;
  latencyMs?: number;
  /** Output artifacts for realtime/image runners */
  artifacts?: {
    /** Output audio files (for realtime runner) */
    audio?: ArtifactRef[];
    /** Output image files (for image runner) */
    images?: ArtifactRef[];
  };
}

/**
 * Summary statistics for an evaluation run
 */
export interface EvalSummary {
  totalRows: number;
  successRows: number;
  errorRows: number;
  scores: {
    [scorerName: string]: {
      mean: number;
      passRate: number;
      count: number;
    };
  };
  totalLatencyMs: number;
  avgLatencyMs: number;
}
