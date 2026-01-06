import React from 'react';
import { Check, X, AlertTriangle } from 'lucide-react';

interface ResultsTableProps {
    results: any[]; // Using any for flexibility with json fields
    selectedRowId?: string;
    onSelectRow: (row: any) => void;
}

export function ResultsTable({ results, selectedRowId, onSelectRow }: ResultsTableProps) {
    if (results.length === 0) {
        return <div className="p-8 text-center text-muted-foreground">No results found for this filter.</div>;
    }

    return (
        <table className="w-full text-left text-sm border-collapse">
            <thead className="bg-secondary/50 sticky top-0 z-10 backdrop-blur-sm">
                <tr>
                    <th className="p-3 font-medium text-muted-foreground w-12 text-center">#</th>
                    <th className="p-3 font-medium text-muted-foreground w-24">Status</th>
                    <th className="p-3 font-medium text-muted-foreground">Input Preview</th>
                    <th className="p-3 font-medium text-muted-foreground">Output Preview</th>
                    <th className="p-3 font-medium text-muted-foreground w-24 text-right">Score</th>
                </tr>
            </thead>
            <tbody>
                {results.map((row, idx) => {
                    const isSelected = row.id === selectedRowId;
                    const status = getStatus(row);

                    return (
                        <tr
                            key={row.id || idx}
                            onClick={() => onSelectRow(row)}
                            className={`
                                border-b border-border hover:bg-muted/50 cursor-pointer transition-colors
                                ${isSelected ? 'bg-primary/10 hover:bg-primary/20' : ''}
                            `}
                        >
                            <td className="p-3 text-muted-foreground text-center">{row.rowIndex + 1}</td>
                            <td className="p-3"><StatusBadge status={status} /></td>
                            <td className="p-3 max-w-[200px] truncate opacity-80">
                                {formatJsonPreview(row.inputJson)}
                            </td>
                            <td className="p-3 max-w-[200px] truncate opacity-80">
                                {row.errorText ? <span className="text-red-500">{row.errorText}</span> : formatJsonPreview(row.outputJson)}
                            </td>
                            <td className="p-3 text-right font-mono">
                                <ScorePreview scoresJson={row.scoresJson} />
                            </td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    );
}

function formatJsonPreview(json: string | null): string {
    if (!json) return '-';
    try {
        const obj = JSON.parse(json);
        if (typeof obj === 'string') return obj;
        if (typeof obj === 'object') {
            // If it's a simple object with one key like { "question": "..." }, show the value
            const keys = Object.keys(obj);
            if (keys.length === 1 && typeof obj[keys[0]] === 'string') {
                return obj[keys[0]];
            }
            return JSON.stringify(obj);
        }
        return String(obj);
    } catch {
        return json;
    }
}

function getStatus(row: any): 'pass' | 'fail' | 'error' {
    if (row.errorText) return 'error';
    if (!row.scoresJson) return 'fail'; // No scores means fail
    try {
        const scores = JSON.parse(row.scoresJson);
        if (!Array.isArray(scores)) return 'fail';
        if (scores.length === 0) return 'pass'; // No scorers defined = pass by default

        // Check if ALL scorers passed (passed must be explicitly true)
        const allPassed = scores.every((s: any) => s.passed === true);
        return allPassed ? 'pass' : 'fail';
    } catch {
        return 'fail';
    }
}

function StatusBadge({ status }: { status: 'pass' | 'fail' | 'error' }) {
    if (status === 'pass') {
        return <span className="inline-flex items-center gap-1 text-green-500 font-medium"><Check className="w-3 h-3" /> Pass</span>;
    }
    if (status === 'fail') {
        return <span className="inline-flex items-center gap-1 text-red-500 font-medium"><X className="w-3 h-3" /> Fail</span>;
    }
    return <span className="inline-flex items-center gap-1 text-orange-500 font-medium"><AlertTriangle className="w-3 h-3" /> Error</span>;
}

function ScorePreview({ scoresJson }: { scoresJson: string | null }) {
    if (!scoresJson) return <span className="text-muted-foreground">-</span>;
    try {
        const scores = JSON.parse(scoresJson);
        if (!Array.isArray(scores)) return <span>-</span>;

        // Show average score or just checkmarks
        const allPassed = scores.every((s: any) => s.passed);

        // Use the first score's value as a proxy for "score" if relevant
        const val = scores[0]?.score ?? 0;

        return (
            <span className={allPassed ? 'text-green-500' : 'text-red-500'}>
                {val.toFixed(2)}
            </span>
        );
    } catch {
        return <span>?</span>;
    }
}
