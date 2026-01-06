import React from 'react';
import { Check, X } from 'lucide-react';
import type { Score } from '../types';
import { formatScoreName } from '../utils';

interface CompactScoreRowProps {
    score: Score;
    onClick: () => void;
}

/**
 * Compact score row - single line with name, pass/fail badge, and score value.
 * Clicking opens the score detail modal.
 */
export function CompactScoreRow({ score, onClick }: CompactScoreRowProps) {
    const scoreValue = typeof score.score === 'number' ? score.score : null;
    const formattedName = formatScoreName(score.name);

    return (
        <button
            onClick={onClick}
            className="w-full flex items-center justify-between p-3 rounded-lg border border-border hover:bg-secondary/50 transition-colors cursor-pointer text-left"
            aria-label={`View details for ${formattedName}`}
        >
            <span className="font-medium truncate flex-1 mr-3">{formattedName}</span>
            <div className="flex items-center gap-3 shrink-0">
                {score.passed ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-500/20 text-green-500 border border-green-500/30">
                        <Check className="w-3 h-3" />
                        Pass
                    </span>
                ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-red-500/20 text-red-500 border border-red-500/30">
                        <X className="w-3 h-3" />
                        Fail
                    </span>
                )}
                {scoreValue !== null && (
                    <span className={`font-mono text-sm min-w-[3rem] text-right ${score.passed ? 'text-green-500' : 'text-red-500'}`}>
                        {scoreValue.toFixed(2)}
                    </span>
                )}
            </div>
        </button>
    );
}
