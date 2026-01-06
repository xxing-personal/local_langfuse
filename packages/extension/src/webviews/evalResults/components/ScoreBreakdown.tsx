import React from 'react';

interface ScoreBreakdownProps {
  scores: Record<string, { mean: number; passRate: number; count: number }>;
}

export function ScoreBreakdown({ scores }: ScoreBreakdownProps) {
  const entries = Object.entries(scores);
  if (entries.length === 0) return null;

  return (
    <div className="bg-card border border-border rounded-lg p-4 mb-4">
      <h3 className="text-sm font-medium mb-3">Score Breakdown</h3>
      <div className="space-y-3">
        {entries.map(([name, data]) => (
          <div key={name} className="flex items-center gap-4">
            <div className="w-32 text-sm font-mono truncate" title={name}>
              {name}
            </div>

            {/* Progress bar */}
            <div className="flex-1 h-4 bg-secondary rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  data.passRate >= 0.8 ? 'bg-green-500' :
                  data.passRate >= 0.5 ? 'bg-yellow-500' :
                  'bg-red-500'
                }`}
                style={{ width: `${data.passRate * 100}%` }}
              />
            </div>

            {/* Stats */}
            <div className="w-36 text-right text-sm">
              <span className="font-mono">{data.mean.toFixed(2)}</span>
              <span className="text-muted-foreground ml-2">
                ({(data.passRate * 100).toFixed(0)}% pass)
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
