import React, { useState, useEffect, useRef } from 'react';
import type {
  RunSummary,
  ComparisonData,
  PageData,
  AlignedRow,
  ExtensionMessage,
  RowStatus,
  EvalItemResult,
} from './types';
import { ComparisonSummary } from './components/ComparisonSummary';
import { ComparisonTable } from './components/ComparisonTable';

const vscode = (window as any).acquireVsCodeApi();

const PAGE_SIZE = 20;

type FilterType = 'all' | 'diff' | 'regression' | 'improvement';

type ParsedScore = { passed?: boolean; score?: number };

function parseScores(scoresJson: string | null): ParsedScore[] | null {
  if (!scoresJson) return null;
  try {
    const parsed = JSON.parse(scoresJson);
    return Array.isArray(parsed) ? (parsed as ParsedScore[]) : null;
  } catch {
    return null;
  }
}

function getResultPass(result: EvalItemResult | null): boolean | null {
  if (!result) return null;
  if (result.errorText) return false;
  if (!result.scoresJson) return true;

  const scores = parseScores(result.scoresJson);
  if (!scores || scores.length === 0) return true;

  return scores.every(score => score.passed === true);
}

function getResultScore(result: EvalItemResult | null): number | null {
  if (!result || result.errorText || !result.scoresJson) return null;
  const scores = parseScores(result.scoresJson);
  if (!scores || scores.length === 0) return null;

  const values = scores
    .map(score => {
      if (typeof score.score === 'number') return score.score;
      if (score.passed === true) return 1;
      if (score.passed === false) return 0;
      return null;
    })
    .filter((value): value is number => typeof value === 'number');

  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function normalizeValue(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return `[${value.map(normalizeValue).join(',')}]`;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, val]) => `${key}:${normalizeValue(val)}`);
    return `{${entries.join(',')}}`;
  }
  return String(value);
}

function getResultSignature(result: EvalItemResult | null): string {
  if (!result) return '__missing__';
  if (result.errorText) return `__error__:${result.errorText}`;
  if (!result.outputJson) return '__empty__';

  try {
    const parsed = JSON.parse(result.outputJson);
    return normalizeValue(parsed);
  } catch {
    return result.outputJson;
  }
}

export default function App() {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [datasetMismatch, setDatasetMismatch] = useState(false);
  const [warning, setWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Pagination
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalRows, setTotalRows] = useState(0);
  const [rows, setRows] = useState<AlignedRow[]>([]);

  // Filtering (client-side)
  const [filter, setFilter] = useState<FilterType>('all');

  // Refs for message handling
  const runsRef = useRef(runs);
  useEffect(() => { runsRef.current = runs; }, [runs]);

  useEffect(() => {
    let retryCount = 0;
    let retryTimeout: ReturnType<typeof setTimeout>;
    let gotResponse = false;

    const requestData = () => {
      vscode.postMessage({ command: 'ready' });
    };

    const handleMessage = (event: MessageEvent<ExtensionMessage>) => {
      const message = event.data;

      switch (message.command) {
        case 'comparisonData':
          gotResponse = true;
          setRuns(message.data.runs);
          setDatasetMismatch(message.data.datasetMismatch);
          setWarning(message.data.warning || null);
          setLoading(false);
          // Request first page
          vscode.postMessage({ command: 'getPage', page: 0, pageSize: PAGE_SIZE });
          break;

        case 'pageData':
          setRows(message.data.rows);
          setPage(message.data.page);
          setTotalPages(message.data.totalPages);
          setTotalRows(message.data.totalRows);
          break;

        case 'error':
          gotResponse = true;
          setError(message.message);
          setLoading(false);
          break;
      }
    };

    window.addEventListener('message', handleMessage);
    requestData();

    // Retry with exponential backoff
    const scheduleRetry = () => {
      if (gotResponse || retryCount >= 3) return;
      retryTimeout = setTimeout(() => {
        if (!gotResponse) {
          retryCount++;
          requestData();
          scheduleRetry();
        }
      }, 200 * Math.pow(2, retryCount));
    };
    scheduleRetry();

    return () => {
      window.removeEventListener('message', handleMessage);
      clearTimeout(retryTimeout);
    };
  }, []);

  const handlePageChange = (newPage: number) => {
    if (newPage < 0 || newPage >= totalPages) return;
    setPage(newPage);
    vscode.postMessage({ command: 'getPage', page: newPage, pageSize: PAGE_SIZE });
  };

  // Sort runs by timestamp for regression/improvement detection (newest first)
  const sortedRunIds = React.useMemo(() => {
    return [...runs]
      .sort((a, b) => {
        const aTime = a.startedAt ? new Date(a.startedAt).getTime() : 0;
        const bTime = b.startedAt ? new Date(b.startedAt).getTime() : 0;
        return bTime - aTime; // newest first
      })
      .map(r => r.id);
  }, [runs]);

  const getRowStatus = (row: AlignedRow): RowStatus => {
    if (sortedRunIds.length === 0) return 'unknown';

    const runResults = sortedRunIds.map(runId => row.results[runId] ?? null);
    const passStates = runResults.map(getResultPass);
    const knownPasses = passStates.filter((value): value is boolean => value !== null);

    if (knownPasses.length === 0) return 'unknown';

    const allPassed = knownPasses.every(Boolean);
    const nonePassed = knownPasses.every((value) => !value);

    const newestResult = row.results[sortedRunIds[0]] ?? null;
    const oldestResult = row.results[sortedRunIds[sortedRunIds.length - 1]] ?? null;
    const newestPass = getResultPass(newestResult);
    const oldestPass = getResultPass(oldestResult);

    if (newestPass !== null && oldestPass !== null && newestPass !== oldestPass) {
      return newestPass ? 'improvement' : 'regression';
    }

    const newestScore = getResultScore(newestResult);
    const oldestScore = getResultScore(oldestResult);
    if (newestScore !== null && oldestScore !== null && newestScore !== oldestScore) {
      return newestScore > oldestScore ? 'improvement' : 'regression';
    }

    if (allPassed) return 'all_pass';
    if (nonePassed) return 'all_fail';

    return 'mixed';
  };

  const isRowDiff = (row: AlignedRow): boolean => {
    if (runs.length < 2) return false;
    const signatures = runs.map(run => getResultSignature(row.results[run.id] ?? null));
    return new Set(signatures).size > 1;
  };

  // Apply client-side filter
  const filteredRows = rows.filter(row => {
    if (filter === 'all') return true;
    if (filter === 'diff') return isRowDiff(row);
    const status = getRowStatus(row);
    if (filter === 'regression') return status === 'regression';
    if (filter === 'improvement') return status === 'improvement';
    return true;
  });

  if (loading) {
    return <div className="p-4 text-center">Loading comparison data...</div>;
  }

  if (error) {
    return <div className="p-4 text-center text-red-500">{error}</div>;
  }

  if (runs.length < 2) {
    return <div className="p-4 text-center text-muted-foreground">Need at least 2 runs to compare</div>;
  }

  return (
    <div className="flex flex-col h-screen text-foreground p-4 gap-4 box-border">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Compare Eval Runs</h1>
        <span className="text-sm text-muted-foreground">{runs.length} runs selected</span>
      </div>

      {/* Warning Banner */}
      {warning && (
        <div className="p-3 bg-orange-500/10 border border-orange-500/30 rounded text-orange-500 text-sm">
          {warning}
        </div>
      )}

      {/* Summary Cards */}
      <ComparisonSummary runs={runs} />

      {/* Filter Bar */}
      <div className="flex items-center justify-between">
        <div className="flex gap-2">
          <FilterButton active={filter === 'all'} onClick={() => setFilter('all')}>
            All
          </FilterButton>
          <FilterButton active={filter === 'diff'} onClick={() => setFilter('diff')}>
            Diff Only
          </FilterButton>
          <FilterButton active={filter === 'regression'} onClick={() => setFilter('regression')}>
            Regressions
          </FilterButton>
          <FilterButton active={filter === 'improvement'} onClick={() => setFilter('improvement')}>
            Improvements
          </FilterButton>
        </div>
        <div className="text-xs text-muted-foreground">
          {filter === 'all'
            ? `${totalRows} rows total`
            : `${filteredRows.length} of ${rows.length} on this page`}
        </div>
      </div>

      {/* Results Table */}
      {!datasetMismatch && (
        <div className="flex-1 overflow-auto border border-border rounded-md">
          <ComparisonTable
            runs={runs}
            rows={filteredRows}
            getRowStatus={getRowStatus}
          />
        </div>
      )}

      {datasetMismatch && (
        <div className="flex-1 flex items-center justify-center text-muted-foreground">
          Row-level comparison is disabled when runs use different datasets.
          <br />
          Use the summary cards above to compare aggregate metrics.
        </div>
      )}

      {/* Pagination */}
      {!datasetMismatch && (
        <div className="flex justify-center gap-2">
          <button
            className="px-3 py-1 bg-secondary hover:bg-secondary/80 rounded disabled:opacity-50"
            disabled={page === 0}
            onClick={() => handlePageChange(page - 1)}
          >
            Prev
          </button>
          <span className="px-3 py-1 text-sm text-muted-foreground">
            Page {page + 1} of {totalPages || 1}
          </span>
          <button
            className="px-3 py-1 bg-secondary hover:bg-secondary/80 rounded disabled:opacity-50"
            disabled={page >= totalPages - 1}
            onClick={() => handlePageChange(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

function FilterButton({
  children,
  active,
  onClick,
}: {
  children: React.ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1 rounded text-sm transition-colors ${
        active
          ? 'bg-primary text-primary-foreground'
          : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'
      }`}
    >
      {children}
    </button>
  );
}
