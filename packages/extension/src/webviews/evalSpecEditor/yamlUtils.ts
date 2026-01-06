import type { EditableEvalSpec, ScorerConfig, RunnerConfig, PromptRef } from './types';

// Simple YAML parser/serializer for eval specs
// Using basic string manipulation to avoid adding yaml dependency to webview bundle

function parseYamlValue(value: string): string | number | boolean | undefined {
  if (value === '' || value === 'null' || value === '~') return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  const num = Number(value);
  if (!isNaN(num) && value.trim() !== '') return num;
  // Remove quotes if present
  if ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}

function getIndent(line: string): number {
  return line.length - line.trimStart().length;
}

/**
 * Collects a block scalar value starting from the line after the `|` indicator.
 * Returns the collected string and the index of the last consumed line.
 */
function collectBlockScalar(lines: string[], startIndex: number, baseIndent: number): { value: string; endIndex: number } {
  const blockLines: string[] = [];
  let i = startIndex;
  let blockIndent: number | null = null;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Empty lines are preserved in block scalars
    if (!trimmed) {
      blockLines.push('');
      i++;
      continue;
    }

    const lineIndent = getIndent(line);

    // First non-empty line sets the block indent (must be greater than base)
    if (blockIndent === null) {
      if (lineIndent <= baseIndent) {
        // No block content, just the indicator
        break;
      }
      blockIndent = lineIndent;
    }

    // Line must be at or deeper than block indent to be part of the block
    if (lineIndent < blockIndent) {
      break;
    }

    // Remove the block indent prefix and add to result
    blockLines.push(line.slice(blockIndent));
    i++;
  }

  // Trim trailing empty lines but preserve internal ones
  while (blockLines.length > 0 && blockLines[blockLines.length - 1] === '') {
    blockLines.pop();
  }

  return {
    value: blockLines.join('\n'),
    endIndex: i - 1,
  };
}

export function parseEvalYaml(yaml: string): EditableEvalSpec {
  const lines = yaml.split('\n');

  const result: Partial<EditableEvalSpec> = {
    runner: { concurrency: 1, retries: 0 },
    scorers: [],
  };

  let currentSection = '';
  let currentScorer: Partial<ScorerConfig> | null = null;
  let currentScorerModel: Record<string, unknown> | null = null;
  let inScorers = false;
  let scorerIndent = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) continue;

    const indent = getIndent(line);

    // Check for list item (scorer)
    if (trimmed.startsWith('- ')) {
      if (inScorers) {
        // Save previous scorer
        if (currentScorer && currentScorer.type) {
          if (currentScorerModel) {
            (currentScorer as any).model = currentScorerModel;
          }
          result.scorers!.push(currentScorer as ScorerConfig);
        }
        currentScorer = {};
        currentScorerModel = null;
        scorerIndent = indent;

        // Parse inline properties: "- type: exact_match"
        const inlineContent = trimmed.slice(2);
        if (inlineContent.includes(':')) {
          const [key, ...valueParts] = inlineContent.split(':');
          const value = valueParts.join(':').trim();
          (currentScorer as any)[key.trim()] = parseYamlValue(value);
        }
      }
      continue;
    }

    // Parse key: value
    const colonIndex = trimmed.indexOf(':');
    if (colonIndex === -1) continue;

    const key = trimmed.slice(0, colonIndex).trim();
    const value = trimmed.slice(colonIndex + 1).trim();

    // Check for block scalar indicator (|)
    if (value === '|' || value === '|-' || value === '|+') {
      // Collect the block scalar value
      const { value: blockValue, endIndex } = collectBlockScalar(lines, i + 1, indent);

      // Assign to appropriate field based on context
      if (inScorers && currentScorer && key === 'rubric') {
        (currentScorer as any).rubric = blockValue;
      }
      // Skip to end of block
      i = endIndex;
      continue;
    }

    // Top-level keys
    if (indent === 0) {
      inScorers = false;
      if (key === 'name') result.name = parseYamlValue(value) as string;
      else if (key === 'description') result.description = parseYamlValue(value) as string;
      else if (key === 'dataset') result.dataset = parseYamlValue(value) as string;
      else if (key === 'prompt') currentSection = 'prompt';
      else if (key === 'runner') currentSection = 'runner';
      else if (key === 'scorers') {
        currentSection = 'scorers';
        inScorers = true;
      }
      continue;
    }

    // Nested under prompt
    if (currentSection === 'prompt' && indent === 2) {
      if (!result.prompt) {
        result.prompt = { name: '', refType: 'label', refValue: '' };
      }
      if (key === 'name') {
        result.prompt.name = parseYamlValue(value) as string;
      } else if (key === 'ref') {
        const refStr = parseYamlValue(value) as string;
        const [refType, refValue] = refStr.split(':');
        result.prompt.refType = refType as 'label' | 'version';
        result.prompt.refValue = refValue || '';
      }
      continue;
    }

    // Nested under runner
    if (currentSection === 'runner' && indent === 2) {
      if (key === 'type') result.runner!.type = parseYamlValue(value) as 'sync' | 'realtime' | 'image';
      else if (key === 'concurrency') result.runner!.concurrency = parseYamlValue(value) as number;
      else if (key === 'retries') result.runner!.retries = parseYamlValue(value) as number;
      else if (key === 'timeout') result.runner!.timeout = parseYamlValue(value) as number | undefined;
      else if (key === 'realtime' && !value) {
        result.runner!.realtime = {};
        currentSection = 'runner.realtime';
      }
      else if (key === 'image' && !value) {
        result.runner!.image = {};
        currentSection = 'runner.image';
      }
      continue;
    }

    // Nested under runner.realtime
    if (currentSection === 'runner.realtime' && indent === 4) {
      if (!result.runner!.realtime) result.runner!.realtime = {};
      (result.runner!.realtime as any)[key] = parseYamlValue(value);
      continue;
    }

    // Nested under runner.image
    if (currentSection === 'runner.image' && indent === 4) {
      if (!result.runner!.image) result.runner!.image = {};
      (result.runner!.image as any)[key] = parseYamlValue(value);
      continue;
    }

    // Nested under current scorer
    if (inScorers && currentScorer) {
      // Check if this is inside model block
      if (currentScorerModel !== null && indent > scorerIndent + 4) {
        currentScorerModel[key] = parseYamlValue(value);
        continue;
      }

      if (key === 'model' && !value) {
        currentScorerModel = {};
        continue;
      }

      (currentScorer as any)[key] = parseYamlValue(value);
    }
  }

  // Don't forget the last scorer
  if (currentScorer && currentScorer.type) {
    if (currentScorerModel) {
      (currentScorer as any).model = currentScorerModel;
    }
    result.scorers!.push(currentScorer as ScorerConfig);
  }

  // Set defaults if missing
  if (!result.prompt) {
    result.prompt = { name: '', refType: 'label', refValue: 'latest' };
  }

  return result as EditableEvalSpec;
}

export function serializeEvalYaml(spec: EditableEvalSpec): string {
  const lines: string[] = [];

  lines.push(`name: ${spec.name}`);
  if (spec.description) {
    lines.push(`description: ${spec.description}`);
  }
  lines.push(`dataset: ${spec.dataset}`);
  lines.push('prompt:');
  lines.push(`  name: ${spec.prompt.name}`);
  lines.push(`  ref: ${spec.prompt.refType}:${spec.prompt.refValue}`);

  lines.push('runner:');
  if (spec.runner.type && spec.runner.type !== 'sync') {
    lines.push(`  type: ${spec.runner.type}`);
  }
  lines.push(`  concurrency: ${spec.runner.concurrency}`);
  lines.push(`  retries: ${spec.runner.retries}`);
  if (spec.runner.timeout !== undefined) {
    lines.push(`  timeout: ${spec.runner.timeout}`);
  }
  if (spec.runner.realtime && Object.keys(spec.runner.realtime).length > 0) {
    lines.push('  realtime:');
    if (spec.runner.realtime.model) lines.push(`    model: ${spec.runner.realtime.model}`);
    if (spec.runner.realtime.voice) lines.push(`    voice: ${spec.runner.realtime.voice}`);
    if (spec.runner.realtime.input_format) lines.push(`    input_format: ${spec.runner.realtime.input_format}`);
    if (spec.runner.realtime.output_format) lines.push(`    output_format: ${spec.runner.realtime.output_format}`);
  }
  if (spec.runner.image && Object.keys(spec.runner.image).length > 0) {
    lines.push('  image:');
    if (spec.runner.image.model) lines.push(`    model: ${spec.runner.image.model}`);
    if (spec.runner.image.size) lines.push(`    size: ${spec.runner.image.size}`);
    if (spec.runner.image.quality) lines.push(`    quality: ${spec.runner.image.quality}`);
    if (spec.runner.image.style) lines.push(`    style: ${spec.runner.image.style}`);
    if (spec.runner.image.n) lines.push(`    n: ${spec.runner.image.n}`);
  }

  lines.push('scorers:');
  for (const scorer of spec.scorers) {
    lines.push(`  - type: ${scorer.type}`);

    switch (scorer.type) {
      case 'exact_match':
        lines.push(`    field: ${scorer.field}`);
        lines.push(`    expected_field: ${scorer.expected_field}`);
        if (scorer.case_sensitive !== undefined) {
          lines.push(`    case_sensitive: ${scorer.case_sensitive}`);
        }
        break;
      case 'contains':
        lines.push(`    field: ${scorer.field}`);
        lines.push(`    value: ${scorer.value}`);
        if (scorer.case_sensitive !== undefined) {
          lines.push(`    case_sensitive: ${scorer.case_sensitive}`);
        }
        break;
      case 'regex':
        lines.push(`    field: ${scorer.field}`);
        lines.push(`    pattern: ${scorer.pattern}`);
        if (scorer.flags) {
          lines.push(`    flags: ${scorer.flags}`);
        }
        break;
      case 'llm_judge':
        // Use block scalar format for multi-line rubrics
        if (scorer.rubric && scorer.rubric.includes('\n')) {
          lines.push('    rubric: |');
          const rubricLines = scorer.rubric.split('\n');
          for (const rubricLine of rubricLines) {
            lines.push(`      ${rubricLine}`);
          }
        } else {
          lines.push(`    rubric: ${scorer.rubric || ''}`);
        }
        if (scorer.model) {
          lines.push('    model:');
          lines.push(`      provider: ${scorer.model.provider}`);
          lines.push(`      model: ${scorer.model.model}`);
          if (scorer.model.temperature !== undefined) {
            lines.push(`      temperature: ${scorer.model.temperature}`);
          }
        }
        break;
      case 'custom':
        lines.push(`    name: ${scorer.name}`);
        if (scorer.config) {
          lines.push(`    config: ${JSON.stringify(scorer.config)}`);
        }
        break;
    }
  }

  return lines.join('\n');
}

export function createDefaultSpec(): EditableEvalSpec {
  return {
    name: '',
    description: '',
    dataset: '',
    prompt: {
      name: '',
      refType: 'label',
      refValue: 'latest',
    },
    runner: {
      concurrency: 1,
      retries: 0,
    },
    scorers: [],
  };
}

export function createDefaultScorer(type: ScorerConfig['type']): ScorerConfig {
  switch (type) {
    case 'exact_match':
      return { type: 'exact_match', field: 'output', expected_field: 'expected' };
    case 'contains':
      return { type: 'contains', field: 'output', value: '' };
    case 'regex':
      return { type: 'regex', field: 'output', pattern: '' };
    case 'llm_judge':
      return { type: 'llm_judge', rubric: '' };
    case 'custom':
      return { type: 'custom', name: '' };
  }
}
