import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createConnection, runMigrations } from '../connection.js';
import { PromptQueries } from './prompts.js';
import { mkdirSync, rmSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import Database from 'better-sqlite3';

describe('PromptQueries', () => {
  let db: Database.Database;
  let queries: PromptQueries;
  let testDir: string;

  beforeEach(() => {
    // Use unique random ID to avoid conflicts
    testDir = join(tmpdir(), `promptops-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    mkdirSync(testDir, { recursive: true });
    const dbPath = join(testDir, 'test.db');

    db = createConnection({ dbPath });
    // Run migrations from the actual migrations directory
    const migrationsDir = join(__dirname, '../../../../..', 'migrations');
    runMigrations(db, migrationsDir);
    queries = new PromptQueries(db);
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // Ignore close errors
    }
    // Give a small delay for file handles to be released
    try {
      if (existsSync(testDir)) {
        rmSync(testDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup errors in CI
    }
  });

  describe('createPrompt', () => {
    it('should create a prompt with first version', () => {
      const result = queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'Hello {{name}}',
        contentHash: 'abc123',
      });

      expect(result.promptId).toBeDefined();
      expect(result.versionId).toBeDefined();

      const prompt = queries.getByName('test-prompt');
      expect(prompt).not.toBeNull();
      expect(prompt!.name).toBe('test-prompt');
      expect(prompt!.type).toBe('text');
    });

    it('should create latest label automatically', () => {
      const result = queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'Hello {{name}}',
        contentHash: 'abc123',
      });

      const labels = queries.getLabels(result.promptId);
      expect(labels.length).toBe(1);
      expect(labels[0].label).toBe('latest');
      expect(labels[0].promptVersionId).toBe(result.versionId);
    });

    it('should store config and format', () => {
      queries.createPrompt({
        name: 'test-prompt',
        type: 'chat',
        content: '[{"role":"system","content":"You are helpful"}]',
        configJson: '{"model":"gpt-4"}',
        format: 'json',
        contentHash: 'abc123',
      });

      const prompt = queries.getLatest('test-prompt');
      expect(prompt).not.toBeNull();
      expect(prompt!.configJson).toBe('{"model":"gpt-4"}');
      expect(prompt!.format).toBe('json');
    });
  });

  describe('createVersion', () => {
    it('should create a new version with incremented version_int', () => {
      const { promptId } = queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'Version 1',
        contentHash: 'hash1',
      });

      const versionId = queries.createVersion({
        promptId,
        content: 'Version 2',
        contentHash: 'hash2',
      });

      expect(versionId).toBeDefined();

      const versions = queries.listVersions(promptId);
      expect(versions.length).toBe(2);
      expect(versions[0].versionInt).toBe(2); // DESC order
      expect(versions[1].versionInt).toBe(1);
    });

    it('should update latest label to new version', () => {
      const { promptId, versionId: v1 } = queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'Version 1',
        contentHash: 'hash1',
      });

      const v2 = queries.createVersion({
        promptId,
        content: 'Version 2',
        contentHash: 'hash2',
      });

      const latest = queries.getLatest('test-prompt');
      expect(latest!.versionId).toBe(v2);
      expect(latest!.content).toBe('Version 2');
    });
  });

  describe('getByLabel', () => {
    it('should get prompt by custom label', () => {
      const { promptId, versionId } = queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'Production version',
        contentHash: 'hash1',
      });

      queries.setLabel(promptId, 'production', versionId);

      const prompt = queries.getByLabel('test-prompt', 'production');
      expect(prompt).not.toBeNull();
      expect(prompt!.content).toBe('Production version');
    });

    it('should return null for non-existent label', () => {
      queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'Content',
        contentHash: 'hash1',
      });

      const prompt = queries.getByLabel('test-prompt', 'nonexistent');
      expect(prompt).toBeNull();
    });
  });

  describe('getVersion', () => {
    it('should get a specific version by number', () => {
      const { promptId } = queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'Version 1',
        contentHash: 'hash1',
      });

      queries.createVersion({
        promptId,
        content: 'Version 2',
        contentHash: 'hash2',
      });

      const v1 = queries.getVersion('test-prompt', 1);
      const v2 = queries.getVersion('test-prompt', 2);

      expect(v1!.content).toBe('Version 1');
      expect(v2!.content).toBe('Version 2');
    });

    it('should return null for non-existent version', () => {
      queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'Version 1',
        contentHash: 'hash1',
      });

      const v99 = queries.getVersion('test-prompt', 99);
      expect(v99).toBeNull();
    });
  });

  describe('setLabel', () => {
    it('should create a new label', () => {
      const { promptId, versionId } = queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'Content',
        contentHash: 'hash1',
      });

      queries.setLabel(promptId, 'staging', versionId);

      const labels = queries.getLabels(promptId);
      expect(labels.length).toBe(2);
      expect(labels.map(l => l.label).sort()).toEqual(['latest', 'staging']);
    });

    it('should update existing label to point to new version', () => {
      const { promptId, versionId: v1 } = queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'V1',
        contentHash: 'hash1',
      });

      const v2 = queries.createVersion({
        promptId,
        content: 'V2',
        contentHash: 'hash2',
      });

      queries.setLabel(promptId, 'production', v1);
      queries.setLabel(promptId, 'production', v2);

      const prompt = queries.getByLabel('test-prompt', 'production');
      expect(prompt!.versionId).toBe(v2);
    });
  });

  describe('findByContentHash', () => {
    it('should find version by content hash', () => {
      const { promptId } = queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'Content',
        contentHash: 'unique-hash',
      });

      const found = queries.findByContentHash(promptId, 'unique-hash');
      expect(found).not.toBeNull();
      expect(found!.content).toBe('Content');
    });

    it('should return null for non-matching hash', () => {
      const { promptId } = queries.createPrompt({
        name: 'test-prompt',
        type: 'text',
        content: 'Content',
        contentHash: 'hash1',
      });

      const found = queries.findByContentHash(promptId, 'different-hash');
      expect(found).toBeNull();
    });
  });

  describe('list', () => {
    it('should list all prompts', () => {
      queries.createPrompt({
        name: 'prompt-a',
        type: 'text',
        content: 'A',
        contentHash: 'hash1',
      });
      queries.createPrompt({
        name: 'prompt-b',
        type: 'chat',
        content: 'B',
        contentHash: 'hash2',
      });

      const prompts = queries.list();
      expect(prompts.length).toBe(2);
      expect(prompts[0].name).toBe('prompt-a');
      expect(prompts[1].name).toBe('prompt-b');
    });
  });
});
