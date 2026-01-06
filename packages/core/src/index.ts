// Database
export {
  createConnection,
  runMigrations,
  generateId,
  PromptQueries,
  DatasetQueries,
  EvalQueries,
  RunQueries,
} from './db/index.js';
export type {
  Prompt,
  PromptVersion,
  PromptLabel,
  PromptWithVersion,
  Dataset,
  CreateDatasetParams,
  EvalSpec,
  EvalRun,
  EvalItemResult,
  CreateEvalSpecParams,
  CreateEvalRunParams,
  CreateEvalItemResultParams,
  RunRecord,
  ParsedRunRecord,
  ParseSummary,
  ImportRunResult,
  ImportSummary,
  CreateRunParams,
  Run,
} from './db/index.js';

// JSONL parsing (canonical DatasetRow type lives here)
export {
  parseDatasetJsonl,
  parseDatasetJsonlStrict,
  serializeDatasetJsonl,
  validateDatasetRow,
  validateMediaRef,
  countDatasetRows,
} from './jsonl/index.js';
export type {
  DatasetRow,
  MediaRef,
  ParsedLine,
  ParseResult,
} from './jsonl/index.js';

// Ingestion (JSONL parsing)
export {
  parseRunsJsonl,
  parseRunsJsonlStream,
  summarizeParsedRecords,
} from './ingestion/index.js';

// Prompt parsing and compilation
export {
  parsePromptFile,
  serializePromptFile,
  isValidPromptName,
  compile,
  compileChat,
  extractVariables,
  extractChatVariables,
  validateVariables,
} from './prompt/index.js';
export type {
  PromptConfig,
  ParsedPrompt,
  Message,
  CompileOptions,
} from './prompt/index.js';

// Eval parsing and scoring
export {
  parseEvalSpec,
  serializeEvalSpec,
  runScorer,
  runScorers,
  runScorerAsync,
  runScorersAsync,
  runLlmJudge,
  aggregateScores,
  getNestedValue,
  RUNNER_TYPES,
} from './eval/index.js';
export type {
  ParsedEvalSpec,
  RunnerType,
  RealtimeRunnerConfig,
  ImageRunnerConfig,
  ImageEditConfig,
  ArtifactRef,
  ScorerConfig,
  ExactMatchScorer,
  ContainsScorer,
  RegexScorer,
  LlmJudgeScorer,
  CustomScorer,
  ScorerResult,
  EvalRowResult,
  EvalSummary,
} from './eval/index.js';

// LLM providers
export {
  MockProvider,
  OpenAIProvider,
  AnthropicProvider,
  GoogleProvider,
  createProvider,
  inferProviderFromModel,
  LLMError,
} from './llm/index.js';
export type {
  LLMMessage,
  LLMRequest,
  LLMResponse,
  LLMProvider,
  LLMProviderConfig,
} from './llm/index.js';

// Media utilities
export {
  generateSafeMediaFilename,
  getMediaSubdir,
  sanitizeRelativePath,
} from './utils/media.js';
