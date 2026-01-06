import React, { useEffect } from 'react';
import { X, Check, Copy, FileText, MessageSquare, Target, Sparkles, AlertCircle } from 'lucide-react';
import { SyntaxHighlightedBlock } from './SyntaxHighlightedBlock';
import type { Score, EvalResult } from '../types';
import { extractContent, formatScoreName, JsonBlock, MarkdownContent, useClipboard } from '../utils';

interface ScoreDetailModalProps {
    score: Score;
    result: EvalResult;
    promptContent?: string | null;
    promptName?: string | null;
    promptVersionInt?: number | null;
    onClose: () => void;
}

/**
 * Modal showing full evaluation context for a score.
 * Displays: prompt, input, and actual output.
 */
export function ScoreDetailModal({
    score,
    result,
    promptContent,
    promptName,
    promptVersionInt,
    onClose
}: ScoreDetailModalProps) {
    const { copied, copyToClipboard } = useClipboard();

    // Close on Escape key
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onClose]);

    // Prevent body scroll when modal is open
    useEffect(() => {
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = '';
        };
    }, []);

    const handleCopyContext = () => {
        const context = buildContextObject(score, result, promptContent);
        copyToClipboard(JSON.stringify(context, null, 2));
    };

    const scoreValue = typeof score.score === 'number' ? score.score : null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm"
            style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
            onClick={(e) => e.target === e.currentTarget && onClose()}
        >
            <div
                className="bg-card border border-border rounded-lg shadow-lg flex flex-col"
                style={{ width: '800px', maxWidth: 'calc(100% - 32px)', maxHeight: 'calc(100% - 32px)' }}
                role="dialog"
                aria-modal="true"
                aria-labelledby="modal-title"
            >
                {/* Header */}
                <div className="flex items-center justify-between p-4 border-b border-border shrink-0">
                    <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${score.passed ? 'bg-green-500/20 text-green-500' : 'bg-red-500/20 text-red-500'}`}>
                            {getScoreIcon(score.name)}
                        </div>
                        <div>
                            <h2 id="modal-title" className="text-lg font-semibold">{formatScoreName(score.name)}</h2>
                            <div className="flex items-center gap-2 mt-0.5">
                                {score.passed ? (
                                    <span className="inline-flex items-center gap-1 text-xs font-medium text-green-500">
                                        <Check className="w-3 h-3" />
                                        Passed
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 text-xs font-medium text-red-500">
                                        <X className="w-3 h-3" />
                                        Failed
                                    </span>
                                )}
                                {scoreValue !== null && (
                                    <span className={`text-xs font-mono ${score.passed ? 'text-green-500' : 'text-red-500'}`}>
                                        Score: {scoreValue.toFixed(2)}
                                    </span>
                                )}
                                {score.threshold !== undefined && (
                                    <span className="text-xs text-muted-foreground">
                                        (threshold: {score.threshold})
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 hover:bg-secondary rounded-md"
                        aria-label="Close modal"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-auto p-4">
                    <div className="flex flex-col gap-5">
                        {/* Prompt Section */}
                        {promptContent && (
                            <ModalSection
                                title={`Prompt${promptName ? ` (${promptName})` : ''}${promptVersionInt ? ` v${promptVersionInt}` : ''}`}
                                icon={<FileText className="w-4 h-4" />}
                            >
                                <SyntaxHighlightedBlock
                                    content={promptContent}
                                    language="text"
                                    maxHeight="200px"
                                    showCopy={true}
                                />
                            </ModalSection>
                        )}

                        {/* Input Section */}
                        <ModalSection title="Input" icon={<Target className="w-4 h-4" />}>
                            <JsonBlock json={result.inputJson} maxHeight="200px" />
                        </ModalSection>

                        {/* Actual Output Section */}
                        <ModalSection
                            title="Actual Output"
                            icon={<MessageSquare className="w-4 h-4" />}
                            error={!!result.errorText}
                        >
                            {result.errorText ? (
                                <div className="flex items-start gap-3 text-red-500 bg-red-500/10 p-4 rounded-lg border border-red-500/20">
                                    <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
                                    <pre className="font-mono text-sm whitespace-pre-wrap break-words flex-1">{result.errorText}</pre>
                                </div>
                            ) : (
                                <MarkdownContent content={extractContent(result.outputJson)} maxHeight="200px" />
                            )}
                        </ModalSection>
                    </div>
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between p-4 border-t border-border shrink-0">
                    <span className="text-xs text-muted-foreground">
                        Press Esc to close
                    </span>
                    <div className="flex gap-2">
                        <button
                            onClick={handleCopyContext}
                            className="px-3 py-2 text-sm bg-secondary hover:bg-secondary/80 rounded-md font-medium flex items-center gap-2"
                        >
                            {copied ? (
                                <>
                                    <Check className="w-4 h-4 text-green-500" />
                                    Copied!
                                </>
                            ) : (
                                <>
                                    <Copy className="w-4 h-4" />
                                    Copy Full Context
                                </>
                            )}
                        </button>
                        <button
                            onClick={onClose}
                            className="px-3 py-2 text-sm bg-primary text-primary-foreground rounded-md font-medium"
                        >
                            Close
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

/**
 * Section wrapper for modal content.
 */
function ModalSection({
    title,
    icon,
    children,
    error
}: {
    title: string;
    icon: React.ReactNode;
    children: React.ReactNode;
    error?: boolean;
}) {
    return (
        <div className="flex flex-col gap-2">
            <div className={`flex items-center gap-2 ${error ? 'text-red-500' : 'text-muted-foreground'}`}>
                {icon}
                <h3 className="text-xs font-semibold uppercase tracking-wider">{title}</h3>
            </div>
            {children}
        </div>
    );
}

/**
 * Get icon based on score name.
 */
function getScoreIcon(name: string): React.ReactNode {
    const lowerName = name.toLowerCase();
    if (lowerName.includes('llm') || lowerName.includes('judge')) {
        return <Sparkles className="w-4 h-4" />;
    }
    if (lowerName.includes('contains') || lowerName.includes('match')) {
        return <Target className="w-4 h-4" />;
    }
    return <MessageSquare className="w-4 h-4" />;
}

/**
 * Build context object for copy functionality.
 */
function buildContextObject(
    score: Score,
    result: EvalResult,
    promptContent?: string | null
): object {
    let input = null;
    let expected = null;
    let output = null;

    try {
        input = result.inputJson ? JSON.parse(result.inputJson) : null;
    } catch { input = result.inputJson; }

    try {
        expected = result.expectedJson ? JSON.parse(result.expectedJson) : null;
    } catch { expected = result.expectedJson; }

    try {
        output = result.outputJson ? JSON.parse(result.outputJson) : null;
    } catch { output = result.outputJson; }

    return {
        prompt: promptContent || null,
        input,
        expected,
        output: result.errorText || output,
        score: {
            name: score.name,
            score: score.score,
            passed: score.passed,
            reason: score.reason || null,
            threshold: score.threshold ?? null,
            scorerType: score.scorerType || null,
            criteria: score.criteria || null
        }
    };
}
