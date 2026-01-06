// Types for the Eval Spec Editor

export interface PromptRef {
  name: string;
  refType: 'label' | 'version';
  refValue: string;
}

export type RunnerType = 'sync' | 'realtime' | 'image';

export interface RealtimeRunnerConfig {
  model?: string;
  voice?: 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer';
  input_format?: 'pcm16' | 'g711_ulaw' | 'g711_alaw';
  output_format?: 'pcm16' | 'g711_ulaw' | 'g711_alaw';
}

export interface ImageRunnerConfig {
  model?: string;
  size?: '256x256' | '512x512' | '1024x1024' | '1792x1024' | '1024x1792';
  quality?: 'standard' | 'hd';
  style?: 'vivid' | 'natural';
  n?: number;
}

export interface RunnerConfig {
  type?: RunnerType;
  concurrency: number;
  retries: number;
  timeout?: number;
  realtime?: RealtimeRunnerConfig;
  image?: ImageRunnerConfig;
}

// Scorer types matching core/src/eval/types.ts
export interface ExactMatchScorer {
  type: 'exact_match';
  field: string;
  expected_field: string;
  case_sensitive?: boolean;
}

export interface ContainsScorer {
  type: 'contains';
  field: string;
  value: string;
  case_sensitive?: boolean;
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

export type ScorerConfig =
  | ExactMatchScorer
  | ContainsScorer
  | RegexScorer
  | LlmJudgeScorer
  | CustomScorer;

export interface EditableEvalSpec {
  name: string;
  description?: string;
  dataset: string;
  prompt: PromptRef;
  runner: RunnerConfig;
  scorers: ScorerConfig[];
}

// Metadata from extension
export interface PromptLabel {
  label: string;
  promptVersionId: string;
  versionInt: number;
}

export interface PromptMetadata {
  id: string;
  name: string;
  labels: PromptLabel[];
  latestVersion: number;
}

export interface DatasetMetadata {
  id: string;
  name: string;
}

export interface EditorMetadata {
  datasets: DatasetMetadata[];
  prompts: PromptMetadata[];
}

// Message types
export type ExtensionMessage =
  | { command: 'specData'; data: { id: string; name: string; specYaml: string } | null; mode: 'new' | 'edit' }
  | { command: 'metadata'; data: EditorMetadata }
  | { command: 'promptLabels'; promptId: string; labels: PromptLabel[] }
  | { command: 'saveSuccess'; specId: string }
  | { command: 'saveError'; error: string }
  | { command: 'deleted' };

export type WebviewMessage =
  | { command: 'ready' }
  | { command: 'getPromptLabels'; promptId: string }
  | { command: 'save'; name: string; specYaml: string }
  | { command: 'delete' }
  | { command: 'runEval' };
