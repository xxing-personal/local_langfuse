import React from 'react';
import { Target, CheckCircle, XCircle, Clock, FileText } from 'lucide-react';

interface SummaryCardsProps {
    run: {
        status: string;
        durationMs?: number;
        promptName?: string | null;
        promptVersionId?: string | null;
    };
    summary: {
        totalRows: number;
        successRows: number;
        errorRows: number;
        passedRows?: number; // Optional: rows where ALL scorers passed
        scores: Record<string, { mean: number; passRate: number; count: number }>;
    } | null;
}

export function SummaryCards({ run, summary }: SummaryCardsProps) {
    if (!summary) return null;

    // Calculate overall pass rate: rows where ALL scorers passed
    // If passedRows is available, use it directly
    // Otherwise, compute minimum pass rate across all scorers (conservative estimate)
    let qualityPassRate: string;

    if (summary.passedRows !== undefined) {
        // Use explicit passed rows count if available
        qualityPassRate = summary.successRows > 0
            ? ((summary.passedRows / summary.successRows) * 100).toFixed(1) + '%'
            : 'N/A';
    } else {
        // Fall back to minimum pass rate across all scorers
        // This gives the "overall" pass rate where all scorers must pass
        const scoreValues = Object.values(summary.scores);
        if (scoreValues.length === 0) {
            qualityPassRate = 'N/A';
        } else {
            const minPassRate = Math.min(...scoreValues.map(s => s.passRate));
            qualityPassRate = (minPassRate * 100).toFixed(1) + '%';
        }
    }

    // Build prompt display string
    const promptDisplay = run.promptName
        ? `${run.promptName}${run.promptVersionId ? ` (${run.promptVersionId.slice(0, 8)})` : ''}`
        : null;

    return (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
            <Card
                label="Total Rows"
                value={summary.totalRows}
                icon={<Target className="w-4 h-4 text-blue-500" />}
            />
            <Card
                label="Exec Success"
                value={`${summary.successRows} / ${summary.totalRows}`}
                subtext={`${summary.errorRows} errors`}
                icon={summary.errorRows === 0 ? <CheckCircle className="w-4 h-4 text-green-500" /> : <XCircle className="w-4 h-4 text-red-500" />}
            />
            <Card
                label="Pass Rate (Avg)"
                value={qualityPassRate}
                icon={<CheckCircle className="w-4 h-4 text-green-500" />}
            />
            {promptDisplay ? (
                <Card
                    label="Prompt"
                    value={promptDisplay}
                    icon={<FileText className="w-4 h-4 text-purple-500" />}
                />
            ) : (
                <Card
                    label="Duration"
                    value={'durationMs' in run ? `${(run.durationMs || 0) / 1000}s` : 'N/A'}
                    icon={<Clock className="w-4 h-4 text-orange-500" />}
                />
            )}
        </div>
    );
}

function Card({ label, value, subtext, icon }: { label: string, value: string | number, subtext?: string, icon: React.ReactNode }) {
    return (
        <div className="bg-card text-card-foreground p-3 rounded-lg border border-border shadow-sm flex flex-col">
            <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</span>
                {icon}
            </div>
            <div className="text-2xl font-bold truncate" title={String(value)}>{value}</div>
            {subtext && <div className="text-xs text-muted-foreground mt-1">{subtext}</div>}
        </div>
    );
}
