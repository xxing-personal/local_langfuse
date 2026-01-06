-- Migration: Add 'image' and 'realtime' prompt types
-- These types support multimedia evaluation runners

-- SQLite doesn't support ALTER CONSTRAINT, so we need to:
-- 1. Create a new table with the updated constraint
-- 2. Copy data
-- 3. Drop old table
-- 4. Rename new table

-- Step 1: Create new prompts table with expanded type constraint
CREATE TABLE IF NOT EXISTS prompts_new (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
    name TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('text', 'chat', 'image', 'realtime')),
    description TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Step 2: Copy existing data
INSERT INTO prompts_new (id, name, type, description, created_at, updated_at)
SELECT id, name, type, description, created_at, updated_at
FROM prompts;

-- Step 3: Drop old table (need to drop dependent objects first due to FK constraints)
-- Temporarily disable foreign key checks for migration
PRAGMA foreign_keys = OFF;

DROP TABLE IF EXISTS prompts;

-- Step 4: Rename new table
ALTER TABLE prompts_new RENAME TO prompts;

-- Re-enable foreign key checks
PRAGMA foreign_keys = ON;
