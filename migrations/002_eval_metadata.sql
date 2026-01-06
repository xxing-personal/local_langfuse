-- Add resolved prompt snapshot to eval_runs
-- These capture the exact prompt used at run time (immutable reference)
ALTER TABLE eval_runs ADD COLUMN prompt_name TEXT;
ALTER TABLE eval_runs ADD COLUMN prompt_version_id TEXT REFERENCES prompt_versions(id);

-- Add usage tracking to eval_item_results
-- Stores: { promptTokens, completionTokens, totalTokens, costUsd? }
ALTER TABLE eval_item_results ADD COLUMN usage_json TEXT;
