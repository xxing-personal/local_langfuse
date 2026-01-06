-- Add run-level metadata to eval_runs
-- Stores: { generatedBy, model, promptVersionCount }
-- Keeps run metadata separate from model_config_json (LLM parameters)
ALTER TABLE eval_runs ADD COLUMN run_metadata_json TEXT;
