export interface RunSummary {
  id: string;
  promptRefType: string;
  promptRefValue: string;
  status: string;
  startedAt: string | null;
  datasetId: string;
  summary: {
    totalRows?: number;
    successRows?: number;
    errorRows?: number;
    scores?: Record<string, { mean: number; passRate: number; count: number }>;
  } | null;
}

export interface EvalItemResult {
  id: string;
  evalRunId: string;
  rowIndex: number;
  inputJson: string;
  outputJson: string | null;
  expectedJson: string | null;
  scoresJson: string | null;
  errorText: string | null;
}

export interface AlignedRow {
  rowIndex: number;
  input: unknown;
  results: Record<string, EvalItemResult | null>;
}

export interface ComparisonData {
  runs: RunSummary[];
  datasetMismatch: boolean;
  warning?: string;
}

export interface PageData {
  rows: AlignedRow[];
  page: number;
  totalPages: number;
  totalRows: number;
}

// Row status for comparison
export type RowStatus = 'all_pass' | 'all_fail' | 'regression' | 'improvement' | 'mixed' | 'unknown';

// Message types
export type ExtensionMessage =
  | { command: 'comparisonData'; data: ComparisonData }
  | { command: 'pageData'; data: PageData }
  | { command: 'error'; message: string };

export type WebviewMessage =
  | { command: 'ready' }
  | { command: 'getPage'; page: number; pageSize: number };
