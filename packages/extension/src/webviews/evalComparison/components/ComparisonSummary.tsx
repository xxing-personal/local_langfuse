import React from 'react';
import type { RunSummary } from '../types';

interface ComparisonSummaryProps {
  runs: RunSummary[];
}

export function ComparisonSummary({ runs }: ComparisonSummaryProps) {
  const formatRunLabel = (run: RunSummary) => {
    const prefix =
      run.promptRefType === 'version' ? `v${run.promptRefValue}` : run.promptRefValue || '';

    if (run.startedAt) {
      const d = new Date(run.startedAt);
      const shortDate = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      return prefix ? `${prefix} · ${shortDate}, ${time}` : `${shortDate}, ${time}`;
    }
    return prefix || run.id.slice(0, 8);
  };

  const getPassRate = (run: RunSummary): number | null => {
    if (!run.summary?.scores) return null;
    const scoreNames = Object.keys(run.summary.scores);
    if (scoreNames.length === 0) return null;
    const firstScore = run.summary.scores[scoreNames[0]];
    return firstScore?.passRate ?? null;
  };

  const getPassRateDelta = (run: RunSummary, baseRun: RunSummary): number | null => {
    const runRate = getPassRate(run);
    const baseRate = getPassRate(baseRun);
    if (runRate === null || baseRate === null) return null;
    return runRate - baseRate;
  };

  // Use last run as baseline for delta calculation
  const baselineRun = runs[runs.length - 1];

  return (
    <div className="grid gap-4" style={{ gridTemplateColumns: `repeat(${runs.length}, 1fr)` }}>
      {runs.map((run, index) => {
        const passRate = getPassRate(run);
        const delta = index < runs.length - 1 ? getPassRateDelta(run, baselineRun) : null;

        return (
          <div
            key={run.id}
            className="p-4 bg-secondary/30 border border-border rounded-lg"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="font-semibold text-sm truncate">{formatRunLabel(run)}</span>
              <span
                className={`px-2 py-0.5 rounded text-xs ${
                  run.status === 'done'
                    ? 'bg-green-500/20 text-green-500'
                    : 'bg-red-500/20 text-red-500'
                }`}
              >
                {run.status}
              </span>
            </div>

            <div className="space-y-2">
              {/* Pass Rate */}
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Pass Rate</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm">
                    {passRate !== null ? `${(passRate * 100).toFixed(0)}%` : 'N/A'}
                  </span>
                  {delta !== null && delta !== 0 && (
                    <span
                      className={`text-xs ${
                        delta > 0 ? 'text-green-500' : 'text-red-500'
                      }`}
                    >
                      {delta > 0 ? '↑' : '↓'}
                      {Math.abs(delta * 100).toFixed(0)}%
                    </span>
                  )}
                </div>
              </div>

              {/* Success/Total Rows */}
              {run.summary && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Rows</span>
                  <span className="font-mono text-sm">
                    {run.summary.successRows ?? '?'}/{run.summary.totalRows ?? '?'}
                  </span>
                </div>
              )}

              {/* Error Rows */}
              {run.summary?.errorRows !== undefined && run.summary.errorRows > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Errors</span>
                  <span className="font-mono text-sm text-red-500">
                    {run.summary.errorRows}
                  </span>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
