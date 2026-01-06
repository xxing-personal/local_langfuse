import React, { useState, useEffect, useMemo } from 'react';
import { SummaryCards } from './components/SummaryCards';
import { ResultsTable } from './components/ResultsTable';
import { MetadataSection } from './components/MetadataSection';
import { RowDetails } from './components/RowDetails';
import { RunContextPanel } from './components/RunContextPanel';
import { ScoreBreakdown } from './components/ScoreBreakdown';
import { ArrowLeft } from 'lucide-react';

// Acquire VS Code API once and store on window for child components
const vscode = (window as any).__vscode || (window as any).acquireVsCodeApi();
(window as any).__vscode = vscode;

interface EvalRun {
    id: string;
    status: string;
    startedAt: string | null;
    finishedAt: string | null;
    summaryJson: string | null;
    promptName: string | null;
    promptVersionId: string | null;
    createdAt: string;
    promptContent?: string | null;
    promptVersionInt?: number | null;
}

interface RunMetadata {
    generatedBy?: string;
    model?: string | null;
    promptVersionCount?: number;
    runnerType?: string;
    voice?: string;
}

interface EvalResult {
    id: string; // item_result_id
    rowIndex: number;
    inputJson: string;
    outputJson: string | null;
    expectedJson: string | null;
    scoresJson: string | null;
    errorText: string | null;
    usageJson: string | null;
}

interface Summary {
    totalRows: number;
    successRows: number;
    errorRows: number;
    scores: Record<string, { mean: number; passRate: number; count: number }>;
}

export default function App() {
    const [run, setRun] = useState<EvalRun | null>(null);
    const [summary, setSummary] = useState<Summary | null>(null);
    const [runMetadata, setRunMetadata] = useState<RunMetadata | null>(null);
    const [results, setResults] = useState<EvalResult[]>([]);
    const [loading, setLoading] = useState(true);
    const [promptContent, setPromptContent] = useState<string | null>(null);
    const [promptVersionInt, setPromptVersionInt] = useState<number | null>(null);
    const [baseUri, setBaseUri] = useState<string | undefined>(undefined);

    // Pagination & Filtering
    const [page, setPage] = useState(0);
    const [totalPages, setTotalPages] = useState(0);
    const [filter, setFilter] = useState<'all' | 'pass' | 'fail'>('all');

    // Selection
    const [selectedRow, setSelectedRow] = useState<EvalResult | null>(null);

    const [error, setError] = useState<string | null>(null);

    // Calculate artifact counts from results - must be before early returns to satisfy Rules of Hooks
    const artifactCounts = useMemo(() => {
        let audio = 0;
        let images = 0;
        let totalSize = 0;

        for (const result of results) {
            try {
                if (result.outputJson) {
                    const output = JSON.parse(result.outputJson);
                    if (output.artifacts) {
                        if (output.artifacts.audio) {
                            audio += output.artifacts.audio.length;
                            for (const a of output.artifacts.audio) {
                                totalSize += a.sizeBytes || 0;
                            }
                        }
                        if (output.artifacts.images) {
                            images += output.artifacts.images.length;
                            for (const i of output.artifacts.images) {
                                totalSize += i.sizeBytes || 0;
                            }
                        }
                    }
                }
            } catch { }
        }

        return { audio, images, totalSize };
    }, [results]);

    useEffect(() => {
        let retryCount = 0;
        let retryTimeout: ReturnType<typeof setTimeout>;
        let gotResponse = false;

        const requestData = () => {
            vscode.postMessage({ command: 'getRunData' });
            vscode.postMessage({ command: 'getPage', page: 0, pageSize: 20, filter: 'all' });
        };

        const handleMessage = (event: MessageEvent) => {
            const message = event.data;
            switch (message.command) {
                case 'runData':
                    gotResponse = true;
                    setRun(message.data.run);
                    setSummary(message.data.summary);
                    setRunMetadata(message.data.runMetadata);
                    setPromptContent(message.data.promptContent);
                    setPromptVersionInt(message.data.promptVersionInt);
                    setBaseUri(message.data.baseUri);
                    setLoading(false);
                    break;
                case 'pageData':
                    setResults(message.data.results);
                    setPage(message.data.page);
                    setTotalPages(message.data.totalPages);
                    break;
                case 'error':
                    gotResponse = true;
                    setError(message.message || 'Unknown error');
                    setLoading(false);
                    break;
            }
        };

        window.addEventListener('message', handleMessage);

        // Initial request
        requestData();

        // Retry with exponential backoff if no response (handles race condition)
        const scheduleRetry = () => {
            if (gotResponse || retryCount >= 3) return;
            retryTimeout = setTimeout(() => {
                if (!gotResponse) {
                    retryCount++;
                    requestData();
                    scheduleRetry();
                }
            }, 200 * Math.pow(2, retryCount)); // 200ms, 400ms, 800ms
        };
        scheduleRetry();

        // Timeout fallback
        const timeout = setTimeout(() => {
            if (!gotResponse) {
                setError('Timeout: Could not load evaluation data');
                setLoading(false);
            }
        }, 5000);

        return () => {
            window.removeEventListener('message', handleMessage);
            clearTimeout(retryTimeout);
            clearTimeout(timeout);
        };
    }, []);

    const handleFilterChange = (newFilter: 'all' | 'pass' | 'fail') => {
        setFilter(newFilter);
        setPage(0);
        vscode.postMessage({ command: 'getPage', page: 0, pageSize: 20, filter: newFilter });
        setSelectedRow(null);
    };

    const handlePageChange = (newPage: number) => {
        if (newPage < 0 || newPage >= totalPages) return;
        setPage(newPage);
        vscode.postMessage({ command: 'getPage', page: newPage, pageSize: 20, filter });
    };

    if (loading) {
        return <div className="p-4 text-center">Loading evaluation results...</div>;
    }

    if (error) {
        return <div className="p-4 text-center text-red-500">{error}</div>;
    }

    if (!run) {
        return <div className="p-4 text-center text-red-500">Failed to load run data</div>;
    }

    return (
        <div className="flex flex-col h-screen text-foreground p-4 gap-4 box-border">
            {/* Header */}
            <div className="flex items-center gap-2 mb-2">
                <h1 className="text-xl font-bold">Eval Results: {run.id.slice(0, 8)}</h1>
                <span className={`px-2 py-0.5 rounded text-xs ${run.status === 'done' ? 'bg-green-500/20 text-green-500' : 'bg-red-500/20 text-red-500'}`}>
                    {run.status.toUpperCase()}
                </span>
            </div>

            {/* Run Context Panel - shows runner type, model, voice, artifacts */}
            <RunContextPanel runMetadata={runMetadata} artifactCounts={artifactCounts} />

            {/* Run Metadata (collapsible) */}
            <MetadataSection runMetadata={runMetadata} run={run} />

            {/* Summary Cards */}
            <SummaryCards summary={summary} run={run} />

            {/* Score Breakdown */}
            {summary && Object.keys(summary.scores).length > 0 && (
                <ScoreBreakdown scores={summary.scores} />
            )}

            {/* Main Content Area */}
            <div className="flex flex-1 gap-4 min-h-0 overflow-hidden">
                {/* Left Panel: Table */}
                <div className={`flex flex-col transition-all duration-300 ${selectedRow ? 'w-1/2' : 'w-full'}`}>
                    <div className="flex items-center justify-between mb-2">
                        <div className="flex gap-2">
                            <FilterButton active={filter === 'all'} onClick={() => handleFilterChange('all')}>All</FilterButton>
                            <FilterButton active={filter === 'pass'} onClick={() => handleFilterChange('pass')}>Pass</FilterButton>
                            <FilterButton active={filter === 'fail'} onClick={() => handleFilterChange('fail')}>Fail</FilterButton>
                        </div>
                        <div className="text-xs text-muted-foreground">
                            Page {page + 1} of {totalPages || 1}
                        </div>
                    </div>

                    <div className="flex-1 overflow-auto border border-border rounded-md">
                        <ResultsTable
                            results={results}
                            selectedRowId={selectedRow?.id}
                            onSelectRow={setSelectedRow}
                        />
                    </div>

                    {/* Pagination */}
                    <div className="flex justify-center gap-2 mt-2">
                        <button
                            className="px-3 py-1 bg-secondary hover:bg-secondary/80 rounded disabled:opacity-50"
                            disabled={page === 0}
                            onClick={() => handlePageChange(page - 1)}
                        >
                            Prev
                        </button>
                        <button
                            className="px-3 py-1 bg-secondary hover:bg-secondary/80 rounded disabled:opacity-50"
                            disabled={page >= totalPages - 1}
                            onClick={() => handlePageChange(page + 1)}
                        >
                            Next
                        </button>
                    </div>
                </div>

                {/* Right Panel: Details */}
                {selectedRow && (
                    <div className="w-1/2 flex flex-col border-l border-border pl-4 bg-background h-full overflow-hidden animate-in slide-in-from-right-10 duration-200">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-lg font-semibold">Row Details</h2>
                            <button onClick={() => setSelectedRow(null)} className="p-1 hover:bg-secondary rounded">
                                ✕
                            </button>
                        </div>
                        <div className="flex-1 overflow-auto">
                            <RowDetails
                                result={selectedRow}
                                promptContent={promptContent}
                                promptVersionInt={promptVersionInt}
                                promptName={run?.promptName}
                                baseUri={baseUri}
                            />
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

function FilterButton({ children, active, onClick }: { children: React.ReactNode, active: boolean, onClick: () => void }) {
    return (
        <button
            onClick={onClick}
            className={`px-3 py-1 rounded text-sm transition-colors ${active ? 'bg-primary text-primary-foreground' : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'}`}
        >
            {children}
        </button>
    );
}
