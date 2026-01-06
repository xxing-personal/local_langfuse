import React from 'react';
import type { RunnerConfig } from '../types';

interface RunnerConfigEditorProps {
  config: RunnerConfig;
  onChange: (config: RunnerConfig) => void;
}

export function RunnerConfigEditor({
  config,
  onChange,
}: RunnerConfigEditorProps) {
  const updateField = <K extends keyof RunnerConfig>(
    field: K,
    value: RunnerConfig[K]
  ) => {
    onChange({ ...config, [field]: value });
  };

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Runner Configuration</h2>
      <p className="text-sm text-muted-foreground">
        Configure how the evaluation is executed.
      </p>

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-muted-foreground">
            Concurrency
          </label>
          <input
            type="number"
            min={1}
            max={20}
            value={config.concurrency}
            onChange={e => updateField('concurrency', parseInt(e.target.value) || 1)}
            className="px-3 py-2 bg-secondary text-foreground rounded border border-border focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <span className="text-xs text-muted-foreground">
            Number of parallel executions (1-20)
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <label className="text-sm font-medium text-muted-foreground">
            Retries
          </label>
          <input
            type="number"
            min={0}
            max={10}
            value={config.retries}
            onChange={e => updateField('retries', parseInt(e.target.value) || 0)}
            className="px-3 py-2 bg-secondary text-foreground rounded border border-border focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <span className="text-xs text-muted-foreground">
            Number of retry attempts on failure (0-10)
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium text-muted-foreground">
          Timeout (ms)
        </label>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            value={config.timeout ?? ''}
            onChange={e => {
              const val = e.target.value;
              updateField('timeout', val ? parseInt(val) : undefined);
            }}
            placeholder="No timeout"
            className="flex-1 px-3 py-2 bg-secondary text-foreground rounded border border-border focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
        <span className="text-xs text-muted-foreground">
          Maximum time per execution in milliseconds (optional)
        </span>
      </div>
    </div>
  );
}
