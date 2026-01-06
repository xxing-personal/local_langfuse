import React from 'react';
import type { DatasetMetadata } from '../types';

interface DatasetSelectorProps {
  selected: string;
  datasets: DatasetMetadata[];
  onChange: (dataset: string) => void;
}

export function DatasetSelector({
  selected,
  datasets,
  onChange,
}: DatasetSelectorProps) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Dataset</h2>

      <div className="flex flex-col gap-2">
        <label className="text-sm font-medium text-muted-foreground">
          Select Dataset <span className="text-red-500">*</span>
        </label>
        <select
          value={selected}
          onChange={e => onChange(e.target.value)}
          className="px-3 py-2 bg-secondary text-foreground rounded border border-border focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="">-- Select a dataset --</option>
          {datasets.map(d => (
            <option key={d.id} value={d.name}>
              {d.name}
            </option>
          ))}
        </select>
        {datasets.length === 0 && (
          <span className="text-xs text-muted-foreground">
            No datasets available. Import a dataset first.
          </span>
        )}
      </div>
    </div>
  );
}
