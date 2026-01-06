import React from 'react';
import type { PromptRef, PromptMetadata } from '../types';

interface PromptSelectorProps {
  promptName: string;
  refType: 'label' | 'version';
  refValue: string;
  prompts: PromptMetadata[];
  onChange: (prompt: PromptRef) => void;
}

export function PromptSelector({
  promptName,
  refType,
  refValue,
  prompts,
  onChange,
}: PromptSelectorProps) {
  const selectedPrompt = prompts.find(p => p.name === promptName);
  const labels = selectedPrompt?.labels || [];
  const latestVersion = selectedPrompt?.latestVersion || 1;

  const handlePromptChange = (name: string) => {
    const prompt = prompts.find(p => p.name === name);
    // Reset to label:latest when changing prompt
    onChange({
      name,
      refType: 'label',
      refValue: prompt?.labels.find(l => l.label === 'latest') ? 'latest' : '',
    });
  };

  const handleRefTypeChange = (type: 'label' | 'version') => {
    if (type === 'label') {
      onChange({
        name: promptName,
        refType: 'label',
        refValue: labels.find(l => l.label === 'latest') ? 'latest' : labels[0]?.label || '',
      });
    } else {
      onChange({
        name: promptName,
        refType: 'version',
        refValue: String(latestVersion),
      });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Prompt</h2>

      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium text-muted-foreground">
          Select Prompt <span className="text-red-500">*</span>
        </label>
        <select
          value={promptName}
          onChange={e => handlePromptChange(e.target.value)}
          className="px-3 py-2 bg-secondary text-foreground rounded border border-border focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="">-- Select a prompt --</option>
          {prompts.map(p => (
            <option key={p.id} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
        {prompts.length === 0 && (
          <span className="text-xs text-muted-foreground">
            No prompts available. Create a prompt first.
          </span>
        )}
      </div>

      {promptName && (
        <>
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-muted-foreground">
              Reference Type
            </label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="refType"
                  value="label"
                  checked={refType === 'label'}
                  onChange={() => handleRefTypeChange('label')}
                  className="w-4 h-4"
                />
                <span className="text-sm">Label</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="refType"
                  value="version"
                  checked={refType === 'version'}
                  onChange={() => handleRefTypeChange('version')}
                  className="w-4 h-4"
                />
                <span className="text-sm">Version</span>
              </label>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium text-muted-foreground">
              {refType === 'label' ? 'Select Label' : 'Version Number'}
            </label>
            {refType === 'label' ? (
              <select
                value={refValue}
                onChange={e =>
                  onChange({ name: promptName, refType, refValue: e.target.value })
                }
                className="px-3 py-2 bg-secondary text-foreground rounded border border-border focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="">-- Select a label --</option>
                {labels.map(l => (
                  <option key={l.label} value={l.label}>
                    {l.label} (v{l.versionInt})
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="number"
                min={1}
                max={latestVersion}
                value={refValue}
                onChange={e =>
                  onChange({ name: promptName, refType, refValue: e.target.value })
                }
                className="px-3 py-2 bg-secondary text-foreground rounded border border-border focus:outline-none focus:ring-1 focus:ring-primary"
              />
            )}
            {refType === 'version' && (
              <span className="text-xs text-muted-foreground">
                Latest version: {latestVersion}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
