import { describe, it, expect } from 'vitest';
import { parsePromptFile, serializePromptFile, isValidPromptName } from './parser.js';

describe('parsePromptFile', () => {
  it('should parse a valid text prompt', () => {
    const content = `---
type: text
name: movie-critic
model:
  provider: openai
  model: gpt-4
---

You are a {{criticlevel}} movie critic.
Review "{{movie}}" in 3 bullet points.`;

    const result = parsePromptFile(content);

    expect(result.config.type).toBe('text');
    expect(result.config.name).toBe('movie-critic');
    expect(result.config.model?.provider).toBe('openai');
    expect(result.content).toBe('You are a {{criticlevel}} movie critic.\nReview "{{movie}}" in 3 bullet points.');
    expect(result.contentHash).toHaveLength(16);
  });

  it('should parse a valid chat prompt', () => {
    const content = `---
type: chat
name: support-agent
---

[
  {"role": "system", "content": "You are a helpful assistant."},
  {"role": "user", "content": "Help with {{issue}}"}
]`;

    const result = parsePromptFile(content);

    expect(result.config.type).toBe('chat');
    expect(result.config.name).toBe('support-agent');
    expect(result.content).toContain('"role": "system"');
  });

  it('should throw for missing frontmatter', () => {
    const content = 'Just some content without frontmatter';

    expect(() => parsePromptFile(content)).toThrow('missing YAML frontmatter');
  });

  it('should throw for invalid YAML', () => {
    const content = `---
type: text
name: [invalid yaml
---

Content`;

    expect(() => parsePromptFile(content)).toThrow('Invalid YAML frontmatter');
  });

  it('should throw for missing type', () => {
    const content = `---
name: my-prompt
---

Content`;

    expect(() => parsePromptFile(content)).toThrow('"type" must be');
  });

  it('should throw for invalid type', () => {
    const content = `---
type: invalid
name: my-prompt
---

Content`;

    expect(() => parsePromptFile(content)).toThrow('"type" must be one of: text, chat, image, realtime');
  });

  it('should throw for missing name', () => {
    const content = `---
type: text
---

Content`;

    expect(() => parsePromptFile(content)).toThrow('"name" is required');
  });

  it('should throw for invalid prompt name format', () => {
    const content = `---
type: text
name: "123-invalid"
---

Content`;

    expect(() => parsePromptFile(content)).toThrow('must start with a letter');
  });

  it('should throw for invalid chat prompt JSON', () => {
    const content = `---
type: chat
name: my-chat
---

not valid json`;

    expect(() => parsePromptFile(content)).toThrow('not valid JSON');
  });

  it('should throw for chat prompt with invalid message structure', () => {
    const content = `---
type: chat
name: my-chat
---

[{"role": "invalid", "content": "test"}]`;

    expect(() => parsePromptFile(content)).toThrow('Invalid role');
  });

  it('should generate consistent content hash', () => {
    const content = `---
type: text
name: test
---

Hello`;

    const result1 = parsePromptFile(content);
    const result2 = parsePromptFile(content);

    expect(result1.contentHash).toBe(result2.contentHash);
  });

  it('should generate different hash for different content', () => {
    const content1 = `---
type: text
name: test
---

Hello`;

    const content2 = `---
type: text
name: test
---

World`;

    const result1 = parsePromptFile(content1);
    const result2 = parsePromptFile(content2);

    expect(result1.contentHash).not.toBe(result2.contentHash);
  });

  it('should parse prompt with vars defined', () => {
    const content = `---
type: text
name: my-prompt
vars:
  - name: movie
    type: string
  - name: year
    type: number
---

Review {{movie}} ({{year}})`;

    const result = parsePromptFile(content);

    expect(result.config.vars).toHaveLength(2);
    expect(result.config.vars![0].name).toBe('movie');
    expect(result.config.vars![1].type).toBe('number');
  });
});

describe('serializePromptFile', () => {
  it('should serialize config and content to file format', () => {
    const config = {
      type: 'text' as const,
      name: 'my-prompt',
      model: { provider: 'openai', model: 'gpt-4' },
    };
    const content = 'Hello {{name}}';

    const result = serializePromptFile(config, content);

    expect(result).toContain('---');
    expect(result).toContain('type: text');
    expect(result).toContain('name: my-prompt');
    expect(result).toContain('Hello {{name}}');
  });

  it('should roundtrip parse and serialize', () => {
    const original = `---
type: text
name: test-prompt
---

Hello {{world}}`;

    const parsed = parsePromptFile(original);
    const serialized = serializePromptFile(parsed.config, parsed.content);
    const reparsed = parsePromptFile(serialized);

    expect(reparsed.config.type).toBe(parsed.config.type);
    expect(reparsed.config.name).toBe(parsed.config.name);
    expect(reparsed.content).toBe(parsed.content);
  });
});

describe('isValidPromptName', () => {
  it('should accept valid names', () => {
    expect(isValidPromptName('my-prompt')).toBe(true);
    expect(isValidPromptName('myPrompt')).toBe(true);
    expect(isValidPromptName('my_prompt_123')).toBe(true);
    expect(isValidPromptName('A')).toBe(true);
  });

  it('should reject invalid names', () => {
    expect(isValidPromptName('123-prompt')).toBe(false);
    expect(isValidPromptName('-prompt')).toBe(false);
    expect(isValidPromptName('my prompt')).toBe(false);
    expect(isValidPromptName('my.prompt')).toBe(false);
    expect(isValidPromptName('')).toBe(false);
  });
});
