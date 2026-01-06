import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PromptManager } from './manager.js';
import {
  createConnection,
  runMigrations,
  PromptQueries,
} from '@local-promptops/core';
import { mkdirSync, rmSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import Database from 'better-sqlite3';

describe('PromptManager', () => {
  let manager: PromptManager;
  let setupDb: Database.Database;
  let testDir: string;
  let dbPath: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `promptops-sdk-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(testDir, { recursive: true });
    dbPath = join(testDir, 'test.db');

    // Set up database with migrations
    setupDb = createConnection({ dbPath });
    const migrationsDir = join(__dirname, '../../migrations');
    runMigrations(setupDb, migrationsDir);

    // Create test prompts
    const queries = new PromptQueries(setupDb);
    const { promptId, versionId } = queries.createPrompt({
      name: 'test-prompt',
      type: 'text',
      content: 'Hello {{name}}!',
      contentHash: 'hash1',
      configJson: JSON.stringify({ model: { provider: 'openai', model: 'gpt-4' } }),
    });

    // Set production label
    queries.setLabel(promptId, 'production', versionId);

    // Create a second version
    const v2 = queries.createVersion({
      promptId,
      content: 'Goodbye {{name}}!',
      contentHash: 'hash2',
    });

    // Set staging label to v2
    queries.setLabel(promptId, 'staging', v2);

    // Create a chat prompt
    const { promptId: chatId, versionId: chatVersionId } = queries.createPrompt({
      name: 'chat-prompt',
      type: 'chat',
      content: JSON.stringify([
        { role: 'system', content: 'You are {{role}}.' },
        { role: 'user', content: '{{question}}' },
      ]),
      contentHash: 'chat-hash1',
    });
    queries.setLabel(chatId, 'production', chatVersionId);

    setupDb.close();

    // Create manager for tests
    manager = new PromptManager(dbPath);
  });

  afterEach(() => {
    try {
      manager.close();
    } catch {
      // Ignore
    }
    try {
      if (existsSync(testDir)) {
        rmSync(testDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup errors
    }
  });

  describe('getPrompt', () => {
    it('should get prompt by production label by default', () => {
      const prompt = manager.getPrompt('test-prompt');

      expect(prompt.name).toBe('test-prompt');
      expect(prompt.type).toBe('text');
      expect(prompt.content).toBe('Hello {{name}}!');
      expect(prompt.versionInt).toBe(1);
    });

    it('should get prompt by specific label', () => {
      const prompt = manager.getPrompt('test-prompt', { label: 'staging' });

      expect(prompt.content).toBe('Goodbye {{name}}!');
      expect(prompt.versionInt).toBe(2);
    });

    it('should get prompt by latest label', () => {
      const prompt = manager.getPrompt('test-prompt', { label: 'latest' });

      expect(prompt.versionInt).toBe(2);
    });

    it('should get prompt by specific version', () => {
      const prompt = manager.getPrompt('test-prompt', { version: 1 });

      expect(prompt.content).toBe('Hello {{name}}!');
      expect(prompt.versionInt).toBe(1);
    });

    it('should include config from frontmatter', () => {
      const prompt = manager.getPrompt('test-prompt');

      expect(prompt.config).toEqual({
        model: { provider: 'openai', model: 'gpt-4' },
      });
    });

    it('should throw for non-existent prompt', () => {
      expect(() => {
        manager.getPrompt('non-existent');
      }).toThrow('not found');
    });

    it('should throw for non-existent version', () => {
      expect(() => {
        manager.getPrompt('test-prompt', { version: 99 });
      }).toThrow('version 99 not found');
    });

    it('should throw for non-existent label', () => {
      expect(() => {
        manager.getPrompt('test-prompt', { label: 'nonexistent' });
      }).toThrow('label "nonexistent" not found');
    });
  });

  describe('compile', () => {
    it('should compile text prompt with variables', () => {
      const prompt = manager.getPrompt('test-prompt');
      const result = manager.compile(prompt, { name: 'World' });

      expect(result).toBe('Hello World!');
    });

    it('should compile chat prompt with variables', () => {
      const prompt = manager.getPrompt('chat-prompt');
      const result = manager.compile(prompt, {
        role: 'a helpful assistant',
        question: 'How are you?',
      });

      expect(Array.isArray(result)).toBe(true);
      expect((result as any[])[0].content).toBe('You are a helpful assistant.');
      expect((result as any[])[1].content).toBe('How are you?');
    });

    it('should throw for missing variables in strict mode', () => {
      const prompt = manager.getPrompt('test-prompt');

      expect(() => {
        manager.compile(prompt, {});
      }).toThrow('Missing variable');
    });
  });

  describe('logRun', () => {
    it('should log a run and return ID', () => {
      const prompt = manager.getPrompt('test-prompt');
      const runId = manager.logRun({
        promptVersionId: prompt.versionId,
        input: { name: 'World' },
        output: 'Hello World!',
        labelUsed: 'production',
      });

      expect(runId).toHaveLength(16);
    });

    it('should store all run metadata', () => {
      const prompt = manager.getPrompt('test-prompt');
      const runId = manager.logRun({
        promptVersionId: prompt.versionId,
        input: { name: 'Test' },
        output: 'Result',
        labelUsed: 'staging',
        metadata: { userId: '123', sessionId: 'abc' },
        latencyMs: 250,
        tokensIn: 10,
        tokensOut: 20,
        costUsd: 0.001,
        status: 'ok',
      });

      const run = manager.getRun(runId);
      expect(run).not.toBeNull();
      expect(run!.promptVersionId).toBe(prompt.versionId);
      expect(run!.input).toEqual({ name: 'Test' });
      expect(run!.output).toBe('Result');
      expect(run!.labelUsed).toBe('staging');
      expect(run!.metadata).toEqual({ userId: '123', sessionId: 'abc' });
      expect(run!.latencyMs).toBe(250);
      expect(run!.tokensIn).toBe(10);
      expect(run!.tokensOut).toBe(20);
      expect(run!.costUsd).toBe(0.001);
      expect(run!.status).toBe('ok');
    });

    it('should log error runs', () => {
      const prompt = manager.getPrompt('test-prompt');
      const runId = manager.logRun({
        promptVersionId: prompt.versionId,
        input: { name: 'Test' },
        output: null,
        status: 'error',
        errorText: 'API timeout',
      });

      const run = manager.getRun(runId);
      expect(run!.status).toBe('error');
      expect(run!.errorText).toBe('API timeout');
    });
  });

  describe('getRun', () => {
    it('should return null for non-existent run', () => {
      const run = manager.getRun('nonexistent-id');
      expect(run).toBeNull();
    });
  });

  describe('listPrompts', () => {
    it('should list all prompts', () => {
      const prompts = manager.listPrompts();

      expect(prompts.length).toBe(2);
      expect(prompts.map(p => p.name).sort()).toEqual(['chat-prompt', 'test-prompt']);
    });

    it('should include prompt metadata', () => {
      const prompts = manager.listPrompts();
      const textPrompt = prompts.find(p => p.name === 'test-prompt');

      expect(textPrompt).toBeDefined();
      expect(textPrompt!.type).toBe('text');
      expect(textPrompt!.createdAt).toBeDefined();
    });
  });
});
