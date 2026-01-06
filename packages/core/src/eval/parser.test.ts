import { describe, it, expect } from 'vitest';
import { parseEvalSpec, serializeEvalSpec } from './parser.js';

describe('parseEvalSpec', () => {
  it('should parse a valid minimal spec', () => {
    const yaml = `
name: test_eval
dataset: test_data
prompt:
  name: my_prompt
  ref: label:production
`;
    const spec = parseEvalSpec(yaml);

    expect(spec.name).toBe('test_eval');
    expect(spec.dataset).toBe('test_data');
    expect(spec.prompt.name).toBe('my_prompt');
    expect(spec.prompt.ref).toBe('label:production');
    expect(spec.runner.concurrency).toBe(1);
    expect(spec.runner.retries).toBe(0);
    expect(spec.scorers).toHaveLength(0);
  });

  it('should parse a full spec with all options', () => {
    const yaml = `
name: summarization_quality
dataset: support_tickets
prompt:
  name: support_agent
  ref: label:staging
runner:
  concurrency: 8
  retries: 2
  timeout: 30000
scorers:
  - type: exact_match
    field: output.summary
    expected_field: expected.summary
  - type: contains
    field: output.text
    value: "thank you"
    case_sensitive: false
  - type: regex
    field: output.code
    pattern: ^[A-Z]{2}[0-9]{4}$
  - type: llm_judge
    rubric: |
      Rate 1-5 for: correctness, completeness, tone.
`;
    const spec = parseEvalSpec(yaml);

    expect(spec.name).toBe('summarization_quality');
    expect(spec.dataset).toBe('support_tickets');
    expect(spec.prompt.name).toBe('support_agent');
    expect(spec.prompt.ref).toBe('label:staging');
    expect(spec.runner.concurrency).toBe(8);
    expect(spec.runner.retries).toBe(2);
    expect(spec.runner.timeout).toBe(30000);

    expect(spec.scorers).toHaveLength(4);

    const exactMatch = spec.scorers[0];
    expect(exactMatch.type).toBe('exact_match');
    if (exactMatch.type === 'exact_match') {
      expect(exactMatch.field).toBe('output.summary');
      expect(exactMatch.expectedField).toBe('expected.summary');
    }

    const contains = spec.scorers[1];
    expect(contains.type).toBe('contains');
    if (contains.type === 'contains') {
      expect(contains.field).toBe('output.text');
      expect(contains.value).toBe('thank you');
      expect(contains.caseSensitive).toBe(false);
    }

    const regex = spec.scorers[2];
    expect(regex.type).toBe('regex');
    if (regex.type === 'regex') {
      expect(regex.field).toBe('output.code');
      expect(regex.pattern).toBe('^[A-Z]{2}[0-9]{4}$');
    }

    const llmJudge = spec.scorers[3];
    expect(llmJudge.type).toBe('llm_judge');
    if (llmJudge.type === 'llm_judge') {
      expect(llmJudge.rubric).toContain('Rate 1-5');
    }
  });

  it('should parse version ref', () => {
    const yaml = `
name: test
dataset: data
prompt:
  name: prompt
  ref: version:3
`;
    const spec = parseEvalSpec(yaml);
    expect(spec.prompt.ref).toBe('version:3');
  });

  it('should throw for missing name', () => {
    const yaml = `
dataset: test
prompt:
  name: p
  ref: label:production
`;
    expect(() => parseEvalSpec(yaml)).toThrow('missing or invalid "name"');
  });

  it('should throw for missing dataset', () => {
    const yaml = `
name: test
prompt:
  name: p
  ref: label:production
`;
    expect(() => parseEvalSpec(yaml)).toThrow('missing or invalid "dataset"');
  });

  it('should throw for missing prompt', () => {
    const yaml = `
name: test
dataset: data
`;
    expect(() => parseEvalSpec(yaml)).toThrow('missing or invalid "prompt"');
  });

  it('should throw for invalid prompt ref format', () => {
    const yaml = `
name: test
dataset: data
prompt:
  name: p
  ref: invalid
`;
    expect(() => parseEvalSpec(yaml)).toThrow('"prompt.ref" must be in format');
  });

  it('should throw for invalid concurrency', () => {
    const yaml = `
name: test
dataset: data
prompt:
  name: p
  ref: label:prod
runner:
  concurrency: 0
`;
    expect(() => parseEvalSpec(yaml)).toThrow('positive number');
  });

  it('should throw for negative retries', () => {
    const yaml = `
name: test
dataset: data
prompt:
  name: p
  ref: label:prod
runner:
  retries: -1
`;
    expect(() => parseEvalSpec(yaml)).toThrow('non-negative number');
  });

  it('should throw for unknown scorer type', () => {
    const yaml = `
name: test
dataset: data
prompt:
  name: p
  ref: label:prod
scorers:
  - type: unknown_type
`;
    expect(() => parseEvalSpec(yaml)).toThrow('Unknown scorer type');
  });

  it('should parse custom scorer', () => {
    const yaml = `
name: test
dataset: data
prompt:
  name: p
  ref: label:prod
scorers:
  - type: custom
    name: my_scorer
    config:
      threshold: 0.5
`;
    const spec = parseEvalSpec(yaml);
    expect(spec.scorers[0].type).toBe('custom');
    if (spec.scorers[0].type === 'custom') {
      expect(spec.scorers[0].name).toBe('my_scorer');
      expect(spec.scorers[0].config).toEqual({ threshold: 0.5 });
    }
  });
});

describe('serializeEvalSpec', () => {
  it('should serialize a spec back to YAML', () => {
    const spec = {
      name: 'test_eval',
      dataset: 'test_data',
      prompt: {
        name: 'my_prompt',
        ref: 'label:production',
      },
      runner: {
        concurrency: 4,
        retries: 1,
        timeout: undefined,
      },
      scorers: [
        {
          type: 'exact_match' as const,
          field: 'output',
          expectedField: 'expected',
        },
      ],
    };

    const yaml = serializeEvalSpec(spec);

    expect(yaml).toContain('name: test_eval');
    expect(yaml).toContain('dataset: test_data');
    expect(yaml).toContain('ref: label:production');
    expect(yaml).toContain('concurrency: 4');
    expect(yaml).toContain('exact_match');
  });

  it('should round-trip a spec', () => {
    const original = `
name: roundtrip_test
dataset: my_dataset
prompt:
  name: my_prompt
  ref: version:5
runner:
  concurrency: 2
  retries: 3
scorers:
  - type: contains
    field: output
    value: hello
`;
    const parsed = parseEvalSpec(original);
    const serialized = serializeEvalSpec(parsed);
    const reparsed = parseEvalSpec(serialized);

    expect(reparsed.name).toBe(parsed.name);
    expect(reparsed.dataset).toBe(parsed.dataset);
    expect(reparsed.prompt.ref).toBe(parsed.prompt.ref);
    expect(reparsed.runner.concurrency).toBe(parsed.runner.concurrency);
    expect(reparsed.scorers.length).toBe(parsed.scorers.length);
  });
});
