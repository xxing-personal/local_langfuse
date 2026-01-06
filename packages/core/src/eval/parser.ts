import { parse as parseYaml } from 'yaml';
import type { ParsedEvalSpec, ScorerConfig, RunnerType, RealtimeRunnerConfig, ImageRunnerConfig, ImageEditConfig } from './types.js';

/**
 * Parses an eval spec YAML string into a typed object.
 *
 * @param yamlContent - The YAML content to parse
 * @returns Parsed eval spec
 * @throws Error if the spec is invalid
 */
export function parseEvalSpec(yamlContent: string): ParsedEvalSpec {
  const raw = parseYaml(yamlContent);

  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid eval spec: must be a YAML object');
  }

  // Validate required fields
  if (!raw.name || typeof raw.name !== 'string') {
    throw new Error('Invalid eval spec: missing or invalid "name"');
  }

  if (!raw.dataset || typeof raw.dataset !== 'string') {
    throw new Error('Invalid eval spec: missing or invalid "dataset"');
  }

  if (!raw.prompt || typeof raw.prompt !== 'object') {
    throw new Error('Invalid eval spec: missing or invalid "prompt"');
  }

  if (!raw.prompt.name || typeof raw.prompt.name !== 'string') {
    throw new Error('Invalid eval spec: missing or invalid "prompt.name"');
  }

  if (!raw.prompt.ref || typeof raw.prompt.ref !== 'string') {
    throw new Error('Invalid eval spec: missing or invalid "prompt.ref"');
  }

  // Validate prompt ref format
  const refMatch = raw.prompt.ref.match(/^(label|version):(.+)$/);
  if (!refMatch) {
    throw new Error(
      'Invalid eval spec: "prompt.ref" must be in format "label:<name>" or "version:<number>"'
    );
  }

  // Parse runner config with defaults
  const rawRunner = raw.runner || {};
  const runnerType = parseRunnerType(rawRunner.type);
  
  const runner: ParsedEvalSpec['runner'] = {
    type: runnerType,
    concurrency: rawRunner.concurrency ?? 1,
    retries: rawRunner.retries ?? 0,
    timeout: rawRunner.timeout,
  };

  if (typeof runner.concurrency !== 'number' || runner.concurrency < 1) {
    throw new Error('Invalid eval spec: "runner.concurrency" must be a positive number');
  }

  if (typeof runner.retries !== 'number' || runner.retries < 0) {
    throw new Error('Invalid eval spec: "runner.retries" must be a non-negative number');
  }

  // Parse realtime config if runner type is realtime
  if (runnerType === 'realtime') {
    runner.realtime = parseRealtimeConfig(rawRunner.realtime);
  }

  // Parse image config if runner type is image
  if (runnerType === 'image') {
    runner.image = parseImageConfig(rawRunner.image);
  }

  // Parse scorers
  const scorers = parseScorers(raw.scorers);

  return {
    name: raw.name,
    dataset: raw.dataset,
    prompt: {
      name: raw.prompt.name,
      ref: raw.prompt.ref,
    },
    runner,
    scorers,
  };
}

/**
 * Parses and validates runner type.
 */
function parseRunnerType(type: unknown): RunnerType {
  if (type === undefined || type === null) {
    return 'sync'; // default
  }
  if (type === 'sync' || type === 'realtime' || type === 'image') {
    return type;
  }
  throw new Error(`Invalid eval spec: "runner.type" must be one of: sync, realtime, image`);
}

/**
 * Parses and validates realtime runner configuration.
 */
function parseRealtimeConfig(config: unknown): RealtimeRunnerConfig {
  const result: RealtimeRunnerConfig = {};
  
  if (!config || typeof config !== 'object') {
    return result;
  }
  
  const raw = config as Record<string, unknown>;
  
  if (raw.model !== undefined) {
    if (typeof raw.model !== 'string') {
      throw new Error('Invalid eval spec: "runner.realtime.model" must be a string');
    }
    result.model = raw.model;
  }
  
  if (raw.voice !== undefined) {
    const validVoices = ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'];
    if (!validVoices.includes(raw.voice as string)) {
      throw new Error(`Invalid eval spec: "runner.realtime.voice" must be one of: ${validVoices.join(', ')}`);
    }
    result.voice = raw.voice as RealtimeRunnerConfig['voice'];
  }
  
  if (raw.inputFormat !== undefined || raw.input_format !== undefined) {
    const format = raw.inputFormat ?? raw.input_format;
    const validFormats = ['pcm16', 'g711_ulaw', 'g711_alaw'];
    if (!validFormats.includes(format as string)) {
      throw new Error(`Invalid eval spec: "runner.realtime.inputFormat" must be one of: ${validFormats.join(', ')}`);
    }
    result.inputFormat = format as RealtimeRunnerConfig['inputFormat'];
  }
  
  if (raw.outputFormat !== undefined || raw.output_format !== undefined) {
    const format = raw.outputFormat ?? raw.output_format;
    const validFormats = ['pcm16', 'g711_ulaw', 'g711_alaw'];
    if (!validFormats.includes(format as string)) {
      throw new Error(`Invalid eval spec: "runner.realtime.outputFormat" must be one of: ${validFormats.join(', ')}`);
    }
    result.outputFormat = format as RealtimeRunnerConfig['outputFormat'];
  }
  
  return result;
}

/**
 * Parses and validates image edit configuration.
 */
function parseImageEditConfig(config: unknown): ImageEditConfig {
  const result: ImageEditConfig = {};

  if (!config || typeof config !== 'object') {
    return result;
  }

  const raw = config as Record<string, unknown>;

  if (raw.imageSource !== undefined || raw.image_source !== undefined) {
    const source = raw.imageSource ?? raw.image_source;
    if (typeof source !== 'string') {
      throw new Error('Invalid eval spec: "runner.image.edit.imageSource" must be a string');
    }
    result.imageSource = source;
  }

  if (raw.maskSource !== undefined || raw.mask_source !== undefined) {
    const source = raw.maskSource ?? raw.mask_source;
    if (typeof source !== 'string') {
      throw new Error('Invalid eval spec: "runner.image.edit.maskSource" must be a string');
    }
    result.maskSource = source;
  }

  if (raw.allowMissingMask !== undefined || raw.allow_missing_mask !== undefined) {
    const allow = raw.allowMissingMask ?? raw.allow_missing_mask;
    if (typeof allow !== 'boolean') {
      throw new Error('Invalid eval spec: "runner.image.edit.allowMissingMask" must be a boolean');
    }
    result.allowMissingMask = allow;
  }

  return result;
}

/**
 * Parses and validates image runner configuration.
 */
function parseImageConfig(config: unknown): ImageRunnerConfig {
  const result: ImageRunnerConfig = {};

  if (!config || typeof config !== 'object') {
    return result;
  }

  const raw = config as Record<string, unknown>;

  // Parse mode (generate or edit)
  if (raw.mode !== undefined) {
    const validModes = ['generate', 'edit'];
    if (!validModes.includes(raw.mode as string)) {
      throw new Error(`Invalid eval spec: "runner.image.mode" must be one of: ${validModes.join(', ')}`);
    }
    result.mode = raw.mode as ImageRunnerConfig['mode'];
  }

  if (raw.model !== undefined) {
    if (typeof raw.model !== 'string') {
      throw new Error('Invalid eval spec: "runner.image.model" must be a string');
    }
    result.model = raw.model;
  }

  if (raw.size !== undefined) {
    const validSizes = ['256x256', '512x512', '1024x1024', '1792x1024', '1024x1792', 'auto'];
    if (!validSizes.includes(raw.size as string)) {
      throw new Error(`Invalid eval spec: "runner.image.size" must be one of: ${validSizes.join(', ')}`);
    }
    result.size = raw.size as ImageRunnerConfig['size'];
  }

  if (raw.quality !== undefined) {
    const validQualities = ['standard', 'hd', 'low', 'medium', 'high', 'auto'];
    if (!validQualities.includes(raw.quality as string)) {
      throw new Error(`Invalid eval spec: "runner.image.quality" must be one of: ${validQualities.join(', ')}`);
    }
    result.quality = raw.quality as ImageRunnerConfig['quality'];
  }

  if (raw.style !== undefined) {
    const validStyles = ['vivid', 'natural'];
    if (!validStyles.includes(raw.style as string)) {
      throw new Error(`Invalid eval spec: "runner.image.style" must be one of: ${validStyles.join(', ')}`);
    }
    result.style = raw.style as ImageRunnerConfig['style'];
  }

  if (raw.n !== undefined) {
    if (typeof raw.n !== 'number' || raw.n < 1 || raw.n > 10) {
      throw new Error('Invalid eval spec: "runner.image.n" must be a number between 1 and 10');
    }
    result.n = raw.n;
  }

  // Parse response format
  if (raw.responseFormat !== undefined || raw.response_format !== undefined) {
    const format = raw.responseFormat ?? raw.response_format;
    const validFormats = ['b64_json', 'url'];
    if (!validFormats.includes(format as string)) {
      throw new Error(`Invalid eval spec: "runner.image.responseFormat" must be one of: ${validFormats.join(', ')}`);
    }
    result.responseFormat = format as ImageRunnerConfig['responseFormat'];
  }

  // Parse background
  if (raw.background !== undefined) {
    const validBackgrounds = ['transparent', 'opaque', 'auto'];
    if (!validBackgrounds.includes(raw.background as string)) {
      throw new Error(`Invalid eval spec: "runner.image.background" must be one of: ${validBackgrounds.join(', ')}`);
    }
    result.background = raw.background as ImageRunnerConfig['background'];
  }

  // Parse output format
  if (raw.outputFormat !== undefined || raw.output_format !== undefined) {
    const format = raw.outputFormat ?? raw.output_format;
    const validFormats = ['png', 'jpeg', 'webp'];
    if (!validFormats.includes(format as string)) {
      throw new Error(`Invalid eval spec: "runner.image.outputFormat" must be one of: ${validFormats.join(', ')}`);
    }
    result.outputFormat = format as ImageRunnerConfig['outputFormat'];
  }

  // Parse edit configuration
  if (raw.edit !== undefined) {
    result.edit = parseImageEditConfig(raw.edit);
  }

  return result;
}

/**
 * Parses and validates scorer configurations.
 */
function parseScorers(rawScorers: unknown): ScorerConfig[] {
  if (!rawScorers) {
    return [];
  }

  if (!Array.isArray(rawScorers)) {
    throw new Error('Invalid eval spec: "scorers" must be an array');
  }

  return rawScorers.map((scorer, index) => {
    if (!scorer || typeof scorer !== 'object') {
      throw new Error(`Invalid scorer at index ${index}: must be an object`);
    }

    if (!scorer.type || typeof scorer.type !== 'string') {
      throw new Error(`Invalid scorer at index ${index}: missing or invalid "type"`);
    }

    switch (scorer.type) {
      case 'exact_match':
        if (!scorer.field || typeof scorer.field !== 'string') {
          throw new Error(`Invalid exact_match scorer at index ${index}: missing "field"`);
        }
        if (!scorer.expected_field && !scorer.expectedField) {
          throw new Error(`Invalid exact_match scorer at index ${index}: missing "expected_field"`);
        }
        return {
          type: 'exact_match' as const,
          field: scorer.field,
          expectedField: scorer.expected_field || scorer.expectedField,
          caseSensitive: scorer.case_sensitive ?? scorer.caseSensitive ?? true,
        };

      case 'contains':
        if (!scorer.field || typeof scorer.field !== 'string') {
          throw new Error(`Invalid contains scorer at index ${index}: missing "field"`);
        }
        if (!scorer.value || typeof scorer.value !== 'string') {
          throw new Error(`Invalid contains scorer at index ${index}: missing "value"`);
        }
        return {
          type: 'contains' as const,
          field: scorer.field,
          value: scorer.value,
          caseSensitive: scorer.case_sensitive ?? scorer.caseSensitive ?? true,
        };

      case 'regex':
        if (!scorer.field || typeof scorer.field !== 'string') {
          throw new Error(`Invalid regex scorer at index ${index}: missing "field"`);
        }
        if (!scorer.pattern || typeof scorer.pattern !== 'string') {
          throw new Error(`Invalid regex scorer at index ${index}: missing "pattern"`);
        }
        return {
          type: 'regex' as const,
          field: scorer.field,
          pattern: scorer.pattern,
          flags: scorer.flags,
        };

      case 'llm_judge':
        if (!scorer.rubric || typeof scorer.rubric !== 'string') {
          throw new Error(`Invalid llm_judge scorer at index ${index}: missing "rubric"`);
        }
        return {
          type: 'llm_judge' as const,
          rubric: scorer.rubric,
          model: scorer.model,
        };

      case 'custom':
        if (!scorer.name || typeof scorer.name !== 'string') {
          throw new Error(`Invalid custom scorer at index ${index}: missing "name"`);
        }
        return {
          type: 'custom' as const,
          name: scorer.name,
          config: scorer.config,
        };

      default:
        throw new Error(`Unknown scorer type at index ${index}: ${scorer.type}`);
    }
  });
}

/**
 * Serializes an eval spec back to YAML.
 *
 * @param spec - The eval spec to serialize
 * @returns YAML string
 */
export function serializeEvalSpec(spec: ParsedEvalSpec): string {
  const runnerObj: Record<string, unknown> = {
    concurrency: spec.runner.concurrency,
    retries: spec.runner.retries,
  };

  // Only include type if not default 'sync'
  if (spec.runner.type && spec.runner.type !== 'sync') {
    runnerObj.type = spec.runner.type;
  }

  if (spec.runner.timeout !== undefined) {
    runnerObj.timeout = spec.runner.timeout;
  }

  // Include realtime config if present
  if (spec.runner.realtime && Object.keys(spec.runner.realtime).length > 0) {
    const realtimeObj: Record<string, unknown> = {};
    if (spec.runner.realtime.model) realtimeObj.model = spec.runner.realtime.model;
    if (spec.runner.realtime.voice) realtimeObj.voice = spec.runner.realtime.voice;
    if (spec.runner.realtime.inputFormat) realtimeObj.input_format = spec.runner.realtime.inputFormat;
    if (spec.runner.realtime.outputFormat) realtimeObj.output_format = spec.runner.realtime.outputFormat;
    runnerObj.realtime = realtimeObj;
  }

  // Include image config if present
  if (spec.runner.image && Object.keys(spec.runner.image).length > 0) {
    const imageObj: Record<string, unknown> = {};
    if (spec.runner.image.mode) imageObj.mode = spec.runner.image.mode;
    if (spec.runner.image.model) imageObj.model = spec.runner.image.model;
    if (spec.runner.image.size) imageObj.size = spec.runner.image.size;
    if (spec.runner.image.quality) imageObj.quality = spec.runner.image.quality;
    if (spec.runner.image.style) imageObj.style = spec.runner.image.style;
    if (spec.runner.image.n) imageObj.n = spec.runner.image.n;
    if (spec.runner.image.responseFormat) imageObj.response_format = spec.runner.image.responseFormat;
    if (spec.runner.image.background) imageObj.background = spec.runner.image.background;
    if (spec.runner.image.outputFormat) imageObj.output_format = spec.runner.image.outputFormat;
    // Include edit config if present
    if (spec.runner.image.edit && Object.keys(spec.runner.image.edit).length > 0) {
      const editObj: Record<string, unknown> = {};
      if (spec.runner.image.edit.imageSource) editObj.image_source = spec.runner.image.edit.imageSource;
      if (spec.runner.image.edit.maskSource) editObj.mask_source = spec.runner.image.edit.maskSource;
      if (spec.runner.image.edit.allowMissingMask !== undefined) editObj.allow_missing_mask = spec.runner.image.edit.allowMissingMask;
      imageObj.edit = editObj;
    }
    runnerObj.image = imageObj;
  }

  const obj: Record<string, unknown> = {
    name: spec.name,
    dataset: spec.dataset,
    prompt: {
      name: spec.prompt.name,
      ref: spec.prompt.ref,
    },
    runner: runnerObj,
  };

  if (spec.scorers.length > 0) {
    obj.scorers = spec.scorers.map(scorer => {
      switch (scorer.type) {
        case 'exact_match':
          return {
            type: 'exact_match',
            field: scorer.field,
            expected_field: scorer.expectedField,
            ...(scorer.caseSensitive === false ? { case_sensitive: false } : {}),
          };
        case 'contains':
          return {
            type: 'contains',
            field: scorer.field,
            value: scorer.value,
            ...(scorer.caseSensitive === false ? { case_sensitive: false } : {}),
          };
        case 'regex':
          return {
            type: 'regex',
            field: scorer.field,
            pattern: scorer.pattern,
            ...(scorer.flags ? { flags: scorer.flags } : {}),
          };
        case 'llm_judge':
          return {
            type: 'llm_judge',
            rubric: scorer.rubric,
            ...(scorer.model ? { model: scorer.model } : {}),
          };
        case 'custom':
          return {
            type: 'custom',
            name: scorer.name,
            ...(scorer.config ? { config: scorer.config } : {}),
          };
      }
    });
  }

  // Use yaml stringify
  const { stringify } = require('yaml');
  return stringify(obj);
}
