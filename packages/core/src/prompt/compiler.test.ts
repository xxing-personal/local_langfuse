import { describe, it, expect } from 'vitest';
import {
  compile,
  compileChat,
  extractVariables,
  extractChatVariables,
  validateVariables,
} from './compiler.js';

describe('compile', () => {
  it('should substitute simple variables', () => {
    const result = compile('Hello {{name}}!', { name: 'World' });
    expect(result).toBe('Hello World!');
  });

  it('should substitute multiple variables', () => {
    const result = compile('{{greeting}} {{name}}!', {
      greeting: 'Hello',
      name: 'World',
    });
    expect(result).toBe('Hello World!');
  });

  it('should convert numbers to strings', () => {
    const result = compile('Count: {{count}}', { count: 42 });
    expect(result).toBe('Count: 42');
  });

  it('should handle boolean values', () => {
    const result = compile('Active: {{active}}', { active: true });
    expect(result).toBe('Active: true');
  });

  it('should leave undefined variables intact in non-strict mode', () => {
    const result = compile('Hello {{name}}!', {});
    expect(result).toBe('Hello {{name}}!');
  });

  it('should throw for missing variables in strict mode', () => {
    expect(() => {
      compile('Hello {{name}}!', {}, { strict: true });
    }).toThrow('Missing variable: name');
  });

  describe('triple braces (raw injection)', () => {
    it('should inject string values as-is', () => {
      const result = compile('Data: {{{json}}}', { json: '{"key": "value"}' });
      expect(result).toBe('Data: {"key": "value"}');
    });

    it('should JSON.stringify objects', () => {
      const result = compile('Data: {{{data}}}', { data: { key: 'value' } });
      expect(result).toBe('Data: {"key":"value"}');
    });

    it('should JSON.stringify arrays', () => {
      const result = compile('Items: {{{items}}}', { items: [1, 2, 3] });
      expect(result).toBe('Items: [1,2,3]');
    });

    it('should handle nested objects', () => {
      const result = compile('Config: {{{config}}}', {
        config: { nested: { deep: true } },
      });
      expect(result).toBe('Config: {"nested":{"deep":true}}');
    });
  });

  it('should handle mixed double and triple braces', () => {
    const result = compile('Name: {{name}}, Data: {{{data}}}', {
      name: 'test',
      data: { value: 123 },
    });
    expect(result).toBe('Name: test, Data: {"value":123}');
  });

  it('should handle empty template', () => {
    const result = compile('', { name: 'test' });
    expect(result).toBe('');
  });

  it('should handle template with no variables', () => {
    const result = compile('Hello World!', {});
    expect(result).toBe('Hello World!');
  });

  describe('nested property access', () => {
    it('should access nested object properties', () => {
      const result = compile('Hello {{user.name}}!', {
        user: { name: 'Alice' },
      });
      expect(result).toBe('Hello Alice!');
    });

    it('should access deeply nested properties', () => {
      const result = compile('Value: {{a.b.c.d}}', {
        a: { b: { c: { d: 'deep' } } },
      });
      expect(result).toBe('Value: deep');
    });

    it('should leave missing nested paths intact in non-strict mode', () => {
      const result = compile('Value: {{user.email}}', {
        user: { name: 'Alice' },
      });
      expect(result).toBe('Value: {{user.email}}');
    });
  });

  describe('conditionals ({{#if}})', () => {
    it('should render if block when condition is truthy', () => {
      const result = compile('{{#if show}}Shown{{/if}}', { show: true });
      expect(result).toBe('Shown');
    });

    it('should not render if block when condition is falsy', () => {
      const result = compile('{{#if show}}Shown{{/if}}', { show: false });
      expect(result).toBe('');
    });

    it('should render else block when condition is falsy', () => {
      const result = compile('{{#if show}}Shown{{else}}Hidden{{/if}}', { show: false });
      expect(result).toBe('Hidden');
    });

    it('should render if block when condition is truthy (with else)', () => {
      const result = compile('{{#if show}}Shown{{else}}Hidden{{/if}}', { show: true });
      expect(result).toBe('Shown');
    });

    it('should treat empty string as falsy', () => {
      const result = compile('{{#if name}}Has name{{else}}No name{{/if}}', { name: '' });
      expect(result).toBe('No name');
    });

    it('should treat non-empty string as truthy', () => {
      const result = compile('{{#if name}}Has name{{else}}No name{{/if}}', { name: 'Alice' });
      expect(result).toBe('Has name');
    });

    it('should treat empty array as falsy', () => {
      const result = compile('{{#if items}}Has items{{else}}Empty{{/if}}', { items: [] });
      expect(result).toBe('Empty');
    });

    it('should treat non-empty array as truthy', () => {
      const result = compile('{{#if items}}Has items{{else}}Empty{{/if}}', { items: [1] });
      expect(result).toBe('Has items');
    });

    it('should handle nested property conditions', () => {
      const result = compile('{{#if user.active}}Active{{else}}Inactive{{/if}}', {
        user: { active: true },
      });
      expect(result).toBe('Active');
    });

    it('should handle multiline content in if blocks', () => {
      const result = compile(
        '{{#if show}}\nLine 1\nLine 2\n{{/if}}',
        { show: true }
      );
      expect(result).toBe('\nLine 1\nLine 2\n');
    });

    it('should handle variables inside if blocks', () => {
      const result = compile('{{#if show}}Hello {{name}}!{{/if}}', {
        show: true,
        name: 'World',
      });
      expect(result).toBe('Hello World!');
    });
  });

  describe('unless blocks ({{#unless}})', () => {
    it('should render when condition is falsy', () => {
      const result = compile('{{#unless hidden}}Visible{{/unless}}', { hidden: false });
      expect(result).toBe('Visible');
    });

    it('should not render when condition is truthy', () => {
      const result = compile('{{#unless hidden}}Visible{{/unless}}', { hidden: true });
      expect(result).toBe('');
    });

    it('should handle undefined as falsy', () => {
      const result = compile('{{#unless missing}}Default{{/unless}}', {});
      expect(result).toBe('Default');
    });
  });

  describe('loops ({{#each}})', () => {
    it('should iterate over array of primitives', () => {
      const result = compile('{{#each items}}{{this}},{{/each}}', {
        items: ['a', 'b', 'c'],
      });
      expect(result).toBe('a,b,c,');
    });

    it('should iterate over array of objects', () => {
      const result = compile('{{#each users}}{{name}};{{/each}}', {
        users: [{ name: 'Alice' }, { name: 'Bob' }],
      });
      expect(result).toBe('Alice;Bob;');
    });

    it('should provide @index', () => {
      const result = compile('{{#each items}}{{@index}}:{{this}},{{/each}}', {
        items: ['a', 'b', 'c'],
      });
      expect(result).toBe('0:a,1:b,2:c,');
    });

    it('should provide @first', () => {
      const result = compile(
        '{{#each items}}{{#if @first}}[{{/if}}{{this}}{{/each}}',
        { items: ['a', 'b', 'c'] }
      );
      expect(result).toBe('[abc');
    });

    it('should provide @last', () => {
      const result = compile(
        '{{#each items}}{{this}}{{#unless @last}},{{/unless}}{{/each}}',
        { items: ['a', 'b', 'c'] }
      );
      expect(result).toBe('a,b,c');
    });

    it('should handle empty array', () => {
      const result = compile('{{#each items}}{{this}}{{/each}}', { items: [] });
      expect(result).toBe('');
    });

    it('should handle named item binding', () => {
      const result = compile('{{#each items as |item|}}{{item}},{{/each}}', {
        items: ['x', 'y', 'z'],
      });
      expect(result).toBe('x,y,z,');
    });

    it('should handle nested loops', () => {
      const result = compile(
        '{{#each rows}}{{#each cols}}({{row}},{{col}}){{/each}}{{/each}}',
        {
          rows: [{ row: 1, cols: [{ col: 'a' }, { col: 'b' }] }],
        }
      );
      expect(result).toBe('(1,a)(1,b)');
    });

    it('should preserve outer variables in loop', () => {
      const result = compile(
        '{{#each items}}{{prefix}}{{this}},{{/each}}',
        { items: ['a', 'b'], prefix: '>' }
      );
      expect(result).toBe('>a,>b,');
    });

    it('should handle multiline content in loops', () => {
      const result = compile(
        '{{#each items}}\n- {{this}}\n{{/each}}',
        { items: ['one', 'two'] }
      );
      expect(result).toBe('\n- one\n\n- two\n');
    });
  });

  describe('complex templates', () => {
    it('should handle realistic greeting template', () => {
      const template = `Hello {{name}}!
{{#if company}}
Great to see someone from {{company}}!
{{/if}}
{{#if interests}}
I see you're interested in:
{{#each interests}}
- {{this}}
{{/each}}
{{/if}}`;

      const result = compile(template, {
        name: 'Alice',
        company: 'TechCorp',
        interests: ['AI', 'Python'],
      });

      expect(result).toContain('Hello Alice!');
      expect(result).toContain('Great to see someone from TechCorp!');
      expect(result).toContain('- AI');
      expect(result).toContain('- Python');
    });

    it('should handle nested conditionals', () => {
      const result = compile(
        '{{#if a}}{{#if b}}Both{{else}}Only A{{/if}}{{else}}Neither{{/if}}',
        { a: true, b: true }
      );
      expect(result).toBe('Both');
    });

    it('should handle conditional inside loop', () => {
      const result = compile(
        '{{#each items}}{{#if active}}*{{/if}}{{name}};{{/each}}',
        {
          items: [
            { name: 'A', active: true },
            { name: 'B', active: false },
            { name: 'C', active: true },
          ],
        }
      );
      expect(result).toBe('*A;B;*C;');
    });
  });
});

describe('compileChat', () => {
  it('should compile variables in all messages', () => {
    const messages = [
      { role: 'system' as const, content: 'You are {{role}}.' },
      { role: 'user' as const, content: 'Help with {{issue}}' },
    ];

    const result = compileChat(messages, {
      role: 'a helpful assistant',
      issue: 'my problem',
    });

    expect(result[0].content).toBe('You are a helpful assistant.');
    expect(result[1].content).toBe('Help with my problem');
  });

  it('should preserve message roles', () => {
    const messages = [
      { role: 'system' as const, content: 'System' },
      { role: 'user' as const, content: 'User' },
      { role: 'assistant' as const, content: 'Assistant' },
    ];

    const result = compileChat(messages, {});

    expect(result[0].role).toBe('system');
    expect(result[1].role).toBe('user');
    expect(result[2].role).toBe('assistant');
  });

  it('should throw in strict mode for missing variables', () => {
    const messages = [{ role: 'user' as const, content: '{{missing}}' }];

    expect(() => {
      compileChat(messages, {}, { strict: true });
    }).toThrow('Missing variable: missing');
  });

  it('should not mutate original messages', () => {
    const messages = [{ role: 'user' as const, content: '{{name}}' }];
    const originalContent = messages[0].content;

    compileChat(messages, { name: 'test' });

    expect(messages[0].content).toBe(originalContent);
  });

  it('should handle conditionals in chat messages', () => {
    const messages = [
      {
        role: 'system' as const,
        content: 'You are {{#if formal}}a professional{{else}}a friendly{{/if}} assistant.',
      },
    ];

    const result = compileChat(messages, { formal: true });
    expect(result[0].content).toBe('You are a professional assistant.');
  });
});

describe('extractVariables', () => {
  it('should extract double-brace variables', () => {
    const result = extractVariables('Hello {{name}}, you are {{age}} years old');
    expect(result).toContain('name');
    expect(result).toContain('age');
    expect(result).toHaveLength(2);
  });

  it('should extract triple-brace variables', () => {
    const result = extractVariables('Data: {{{json}}}');
    expect(result).toContain('json');
  });

  it('should deduplicate variables', () => {
    const result = extractVariables('{{name}} and {{name}} again');
    expect(result).toHaveLength(1);
    expect(result[0]).toBe('name');
  });

  it('should return empty array for no variables', () => {
    const result = extractVariables('No variables here');
    expect(result).toHaveLength(0);
  });

  it('should handle mixed brace types', () => {
    const result = extractVariables('{{text}} and {{{raw}}}');
    expect(result).toHaveLength(2);
    expect(result).toContain('text');
    expect(result).toContain('raw');
  });

  it('should extract variables from conditionals', () => {
    const result = extractVariables('{{#if show}}Content{{/if}}');
    expect(result).toContain('show');
  });

  it('should extract variables from unless blocks', () => {
    const result = extractVariables('{{#unless hidden}}Content{{/unless}}');
    expect(result).toContain('hidden');
  });

  it('should extract variables from each blocks', () => {
    const result = extractVariables('{{#each items}}{{this}}{{/each}}');
    expect(result).toContain('items');
  });

  it('should extract root variable from nested paths', () => {
    const result = extractVariables('{{user.name}} and {{user.email}}');
    expect(result).toContain('user');
    expect(result).toHaveLength(1); // Should deduplicate
  });
});

describe('extractChatVariables', () => {
  it('should extract variables from all messages', () => {
    const messages = [
      { role: 'system' as const, content: 'You are {{role}}' },
      { role: 'user' as const, content: '{{question}}' },
    ];

    const result = extractChatVariables(messages);

    expect(result).toContain('role');
    expect(result).toContain('question');
    expect(result).toHaveLength(2);
  });

  it('should deduplicate across messages', () => {
    const messages = [
      { role: 'system' as const, content: '{{name}}' },
      { role: 'user' as const, content: '{{name}} again' },
    ];

    const result = extractChatVariables(messages);

    expect(result).toHaveLength(1);
    expect(result[0]).toBe('name');
  });
});

describe('validateVariables', () => {
  it('should return valid for all variables present', () => {
    const result = validateVariables('{{a}} {{b}}', { a: 1, b: 2 });
    expect(result.valid).toBe(true);
    expect(result.missing).toHaveLength(0);
  });

  it('should return missing variables', () => {
    const result = validateVariables('{{a}} {{b}} {{c}}', { a: 1 });
    expect(result.valid).toBe(false);
    expect(result.missing).toContain('b');
    expect(result.missing).toContain('c');
    expect(result.missing).toHaveLength(2);
  });

  it('should handle template with no variables', () => {
    const result = validateVariables('No variables', {});
    expect(result.valid).toBe(true);
    expect(result.missing).toHaveLength(0);
  });

  it('should validate variables in conditionals', () => {
    const result = validateVariables('{{#if flag}}Content{{/if}}', {});
    expect(result.valid).toBe(false);
    expect(result.missing).toContain('flag');
  });

  it('should validate variables in loops', () => {
    const result = validateVariables('{{#each items}}{{this}}{{/each}}', {});
    expect(result.valid).toBe(false);
    expect(result.missing).toContain('items');
  });
});
