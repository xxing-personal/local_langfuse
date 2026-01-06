import React, { useState } from 'react';
import { Plus, Trash2, ChevronDown, ChevronRight } from 'lucide-react';
import type { ScorerConfig } from '../types';

interface ScorersEditorProps {
  scorers: ScorerConfig[];
  onUpdate: (index: number, scorer: ScorerConfig) => void;
  onAdd: (type: ScorerConfig['type']) => void;
  onRemove: (index: number) => void;
}

const SCORER_TYPES: { type: ScorerConfig['type']; label: string; description: string }[] = [
  { type: 'exact_match', label: 'Exact Match', description: 'Compare fields for equality' },
  { type: 'contains', label: 'Contains', description: 'Check if field contains value' },
  { type: 'regex', label: 'Regex', description: 'Match field against pattern' },
  { type: 'llm_judge', label: 'LLM Judge', description: 'Use LLM to evaluate with rubric' },
  { type: 'custom', label: 'Custom', description: 'User-defined scorer' },
];

export function ScorersEditor({
  scorers,
  onUpdate,
  onAdd,
  onRemove,
}: ScorersEditorProps) {
  const [showAddMenu, setShowAddMenu] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          Scorers <span className="text-red-500">*</span>
        </h2>
        <div className="relative">
          <button
            onClick={() => setShowAddMenu(!showAddMenu)}
            className="flex items-center gap-1 px-3 py-1 bg-primary text-primary-foreground rounded text-sm"
          >
            <Plus className="w-4 h-4" />
            Add Scorer
          </button>
          {showAddMenu && (
            <div className="absolute right-0 mt-1 w-48 bg-card border border-border rounded shadow-lg z-10">
              {SCORER_TYPES.map(({ type, label, description }) => (
                <button
                  key={type}
                  onClick={() => {
                    onAdd(type);
                    setShowAddMenu(false);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-secondary text-sm"
                >
                  <div className="font-medium">{label}</div>
                  <div className="text-xs text-muted-foreground">{description}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {scorers.length === 0 ? (
        <div className="p-4 bg-secondary/30 rounded border border-border text-center text-muted-foreground">
          No scorers added. Add at least one scorer to evaluate results.
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {scorers.map((scorer, index) => (
            <ScorerCard
              key={index}
              scorer={scorer}
              index={index}
              onUpdate={updated => onUpdate(index, updated)}
              onRemove={() => onRemove(index)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface ScorerCardProps {
  scorer: ScorerConfig;
  index: number;
  onUpdate: (scorer: ScorerConfig) => void;
  onRemove: () => void;
}

function ScorerCard({ scorer, index, onUpdate, onRemove }: ScorerCardProps) {
  const [expanded, setExpanded] = useState(true);

  const typeLabel = SCORER_TYPES.find(t => t.type === scorer.type)?.label || scorer.type;

  return (
    <div className="border border-border rounded bg-card">
      <div
        className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-secondary/30"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-2">
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          )}
          <span className="text-sm font-medium">{typeLabel}</span>
          <span className="text-xs text-muted-foreground">#{index + 1}</span>
        </div>
        <button
          onClick={e => {
            e.stopPropagation();
            onRemove();
          }}
          className="p-1 hover:bg-red-500/20 rounded text-red-500"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {expanded && (
        <div className="px-3 pb-3 flex flex-col gap-3">
          <ScorerFields scorer={scorer} onUpdate={onUpdate} />
        </div>
      )}
    </div>
  );
}

interface ScorerFieldsProps {
  scorer: ScorerConfig;
  onUpdate: (scorer: ScorerConfig) => void;
}

function ScorerFields({ scorer, onUpdate }: ScorerFieldsProps) {
  switch (scorer.type) {
    case 'exact_match':
      return (
        <>
          <Field
            label="Field"
            value={scorer.field}
            onChange={v => onUpdate({ ...scorer, field: v })}
            placeholder="output"
          />
          <Field
            label="Expected Field"
            value={scorer.expected_field}
            onChange={v => onUpdate({ ...scorer, expected_field: v })}
            placeholder="expected"
          />
          <Checkbox
            label="Case Sensitive"
            checked={scorer.case_sensitive ?? true}
            onChange={v => onUpdate({ ...scorer, case_sensitive: v })}
          />
        </>
      );

    case 'contains':
      return (
        <>
          <Field
            label="Field"
            value={scorer.field}
            onChange={v => onUpdate({ ...scorer, field: v })}
            placeholder="output"
          />
          <Field
            label="Value"
            value={scorer.value}
            onChange={v => onUpdate({ ...scorer, value: v })}
            placeholder="Text to search for"
          />
          <Checkbox
            label="Case Sensitive"
            checked={scorer.case_sensitive ?? true}
            onChange={v => onUpdate({ ...scorer, case_sensitive: v })}
          />
        </>
      );

    case 'regex':
      return (
        <>
          <Field
            label="Field"
            value={scorer.field}
            onChange={v => onUpdate({ ...scorer, field: v })}
            placeholder="output"
          />
          <Field
            label="Pattern"
            value={scorer.pattern}
            onChange={v => onUpdate({ ...scorer, pattern: v })}
            placeholder="^Hello.*$"
          />
          <Field
            label="Flags"
            value={scorer.flags || ''}
            onChange={v => onUpdate({ ...scorer, flags: v || undefined })}
            placeholder="i, g, m"
          />
        </>
      );

    case 'llm_judge':
      return (
        <>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">Rubric</label>
            <textarea
              value={scorer.rubric}
              onChange={e => onUpdate({ ...scorer, rubric: e.target.value })}
              placeholder="Describe how to evaluate the output..."
              rows={4}
              className="px-2 py-1 bg-secondary rounded border border-border text-sm resize-none"
              style={{ minHeight: '100px', color: 'var(--foreground)' }}
            />
          </div>
          <Field
            label="Model Provider"
            value={scorer.model?.provider || ''}
            onChange={v =>
              onUpdate({
                ...scorer,
                model: { ...scorer.model, provider: v, model: scorer.model?.model || '' },
              })
            }
            placeholder="openai"
          />
          <Field
            label="Model Name"
            value={scorer.model?.model || ''}
            onChange={v =>
              onUpdate({
                ...scorer,
                model: { ...scorer.model, model: v, provider: scorer.model?.provider || '' },
              })
            }
            placeholder="gpt-4o-mini"
          />
        </>
      );

    case 'custom':
      return (
        <>
          <Field
            label="Scorer Name"
            value={scorer.name}
            onChange={v => onUpdate({ ...scorer, name: v })}
            placeholder="my_custom_scorer"
          />
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-muted-foreground">Config (JSON)</label>
            <textarea
              value={scorer.config ? JSON.stringify(scorer.config, null, 2) : ''}
              onChange={e => {
                try {
                  const config = e.target.value ? JSON.parse(e.target.value) : undefined;
                  onUpdate({ ...scorer, config });
                } catch {
                  // Invalid JSON, ignore
                }
              }}
              placeholder="{}"
              rows={3}
              className="px-2 py-1 bg-secondary rounded border border-border text-sm font-mono resize-none"
              style={{ minHeight: '75px', color: 'var(--foreground)' }}
            />
          </div>
        </>
      );
  }
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      <input
        type="text"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className="px-2 py-1 bg-secondary text-foreground rounded border border-border text-sm"
      />
    </div>
  );
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="w-4 h-4"
      />
      <span className="text-sm">{label}</span>
    </label>
  );
}
