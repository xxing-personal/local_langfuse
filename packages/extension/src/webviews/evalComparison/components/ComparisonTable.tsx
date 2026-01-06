import React from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { RunSummary, AlignedRow, RowStatus, EvalItemResult } from '../types';

interface ComparisonTableProps {
  runs: RunSummary[];
  rows: AlignedRow[];
  getRowStatus: (row: AlignedRow) => RowStatus;
}

export function ComparisonTable({ runs, rows, getRowStatus }: ComparisonTableProps) {
  const [expandedRows, setExpandedRows] = React.useState<Set<number>>(new Set());

  const formatRunLabel = (run: RunSummary) => {
    return run.promptRefType === 'version'
      ? `v${run.promptRefValue}`
      : run.promptRefValue || run.id.slice(0, 8);
  };

  const toggleRow = (rowIndex: number) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowIndex)) {
        next.delete(rowIndex);
      } else {
        next.add(rowIndex);
      }
      return next;
    });
  };

  const parseScores = (scoresJson: string | null) => {
    if (!scoresJson) return null;
    try {
      const parsed = JSON.parse(scoresJson);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };

  const getResultPass = (result: EvalItemResult | null): boolean | null => {
    if (!result) return null;
    if (result.errorText) return false;
    if (!result.scoresJson) return true;

    const scores = parseScores(result.scoresJson);
    if (!scores || scores.length === 0) return true;
    return scores.every((score: any) => score.passed === true);
  };

  const getStatusBadge = (status: RowStatus) => {
    switch (status) {
      case 'all_pass':
        return <span className="px-2 py-0.5 bg-green-500/20 text-green-500 rounded text-xs">Pass</span>;
      case 'all_fail':
        return <span className="px-2 py-0.5 bg-red-500/20 text-red-500 rounded text-xs">Fail</span>;
      case 'regression':
        return <span className="px-2 py-0.5 bg-red-500/20 text-red-500 rounded text-xs">Regression</span>;
      case 'improvement':
        return <span className="px-2 py-0.5 bg-green-500/20 text-green-500 rounded text-xs">Improvement</span>;
      case 'mixed':
        return <span className="px-2 py-0.5 bg-orange-500/20 text-orange-500 rounded text-xs">Mixed</span>;
      default:
        return <span className="px-2 py-0.5 bg-secondary text-muted-foreground rounded text-xs">N/A</span>;
    }
  };

  const getResultStatus = (result: EvalItemResult | null): 'pass' | 'fail' | 'error' | 'na' => {
    if (!result) return 'na';
    if (result.errorText) return 'error';
    const passed = getResultPass(result);
    if (passed === null) return 'na';
    return passed ? 'pass' : 'fail';
  };

  const formatJsonValue = (json: string | null, pretty = false): string => {
    if (!json) return '—';
    try {
      const parsed = JSON.parse(json);
      if (typeof parsed === 'string') return parsed;
      if (pretty) return JSON.stringify(parsed, null, 2);
      return JSON.stringify(parsed);
    } catch {
      return json;
    }
  };

  const truncateJson = (json: string | null, maxLen = 50): string => {
    const str = formatJsonValue(json, false);
    return str.length > maxLen ? str.slice(0, maxLen) + '...' : str;
  };

  const getResultDisplay = (result: EvalItemResult | null) => {
    if (!result) return <span className="text-muted-foreground">—</span>;

    const status = getResultStatus(result);
    const output = truncateJson(result.outputJson, 40);

    return (
      <div className="flex items-center gap-2">
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            status === 'pass'
              ? 'bg-green-500'
              : status === 'fail'
              ? 'bg-red-500'
              : status === 'error'
              ? 'bg-orange-500'
              : 'bg-muted-foreground'
          }`}
        />
        <span className="truncate text-sm" title={result.outputJson || undefined}>
          {status === 'error' ? (
            <span className="text-red-500">{truncateJson(result.errorText, 40)}</span>
          ) : (
            output
          )}
        </span>
      </div>
    );
  };

  const formatExpandedOutput = (result: EvalItemResult | null): string => {
    if (!result) return '—';
    if (result.errorText) return `Error: ${result.errorText}`;
    return formatJsonValue(result.outputJson, true);
  };

  const formatExpandedInput = (input: unknown): string => {
    if (input === null || input === undefined) return '—';
    if (typeof input === 'string') return input;
    try {
      return JSON.stringify(input, null, 2);
    } catch {
      return String(input);
    }
  };

  if (rows.length === 0) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        No results match the current filter
      </div>
    );
  }

  return (
    <table className="w-full border-collapse text-sm">
      <thead className="sticky top-0 bg-background z-10">
        <tr className="border-b border-border">
          <th className="p-3 text-left font-medium text-muted-foreground w-12">#</th>
          <th className="p-3 text-left font-medium text-muted-foreground">Input</th>
          {runs.map(run => (
            <th key={run.id} className="p-3 text-left font-medium text-muted-foreground">
              {formatRunLabel(run)}
            </th>
          ))}
          <th className="p-3 text-left font-medium text-muted-foreground w-24">Status</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(row => {
          const status = getRowStatus(row);
          const isHighlighted = status === 'regression' || status === 'improvement';
          const isExpanded = expandedRows.has(row.rowIndex);
          const colSpan = runs.length + 3;

          return (
            <React.Fragment key={row.rowIndex}>
              <tr
                className={`border-b border-border hover:bg-secondary/30 ${
                  isHighlighted ? 'bg-secondary/20' : ''
                }`}
              >
                <td className="p-3 text-muted-foreground font-mono">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="p-1 rounded bg-secondary/50 hover:bg-secondary/80"
                      onClick={() => toggleRow(row.rowIndex)}
                      aria-label={isExpanded ? 'Collapse row details' : 'Expand row details'}
                    >
                      {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    </button>
                    {row.rowIndex}
                  </div>
                </td>
                <td className="p-3 max-w-[200px]">
                  <span className="truncate block" title={JSON.stringify(row.input)}>
                    {truncateJson(JSON.stringify(row.input), 50)}
                  </span>
                </td>
                {runs.map(run => (
                  <td key={run.id} className="p-3 max-w-[200px]">
                    {getResultDisplay(row.results[run.id])}
                  </td>
                ))}
                <td className="p-3">{getStatusBadge(status)}</td>
              </tr>
              {isExpanded && (
                <tr className="border-b border-border bg-secondary/30">
                  <td colSpan={colSpan} className="p-3">
                    <div className="mb-2">
                      <div className="text-xs text-muted-foreground mb-1">Input</div>
                      <pre className="whitespace-pre-wrap font-mono text-xs bg-background border border-border rounded p-3 max-h-[300px] overflow-auto">
                        {formatExpandedInput(row.input)}
                      </pre>
                    </div>
                    <div
                      className="grid gap-4"
                      style={{ gridTemplateColumns: `repeat(${runs.length}, minmax(0, 1fr))` }}
                    >
                      {runs.map(run => (
                        <div key={run.id}>
                          <div className="text-xs text-muted-foreground mb-1">
                            {formatRunLabel(run)}
                          </div>
                          <pre className="whitespace-pre-wrap font-mono text-xs bg-background border border-border rounded p-3 max-h-[300px] overflow-auto">
                            {formatExpandedOutput(row.results[run.id])}
                          </pre>
                        </div>
                      ))}
                    </div>
                  </td>
                </tr>
              )}
            </React.Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
