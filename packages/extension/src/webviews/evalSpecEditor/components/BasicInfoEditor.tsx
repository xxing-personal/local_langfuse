import React from 'react';

interface BasicInfoEditorProps {
  name: string;
  description?: string;
  isNew: boolean;
  onChange: (name: string, description?: string) => void;
}

export function BasicInfoEditor({
  name,
  description,
  isNew,
  onChange,
}: BasicInfoEditorProps) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Basic Info</h2>

      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium text-muted-foreground">
          Name <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          value={name}
          onChange={e => onChange(e.target.value, description)}
          disabled={!isNew}
          placeholder="my-eval-spec"
          className="px-3 py-2 bg-secondary text-foreground rounded border border-border focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50 disabled:cursor-not-allowed"
        />
        {!isNew && (
          <span className="text-xs text-muted-foreground">
            Name cannot be changed after creation
          </span>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium text-muted-foreground">
          Description
        </label>
        <textarea
          value={description || ''}
          onChange={e => onChange(name, e.target.value || undefined)}
          placeholder="Optional description of this evaluation"
          rows={2}
          className="px-3 py-2 bg-secondary text-foreground rounded border border-border focus:outline-none focus:ring-1 focus:ring-primary resize-none"
        />
      </div>
    </div>
  );
}
