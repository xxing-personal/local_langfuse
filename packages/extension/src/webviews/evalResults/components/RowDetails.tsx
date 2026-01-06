import React, { useState } from 'react';
import { Coins, ChevronDown, ChevronRight, FileText, AlertCircle } from 'lucide-react';
import { SyntaxHighlightedBlock } from './SyntaxHighlightedBlock';
import { CompactScoreRow } from './CompactScoreRow';
import { ScoreDetailModal } from './ScoreDetailModal';
import { ArtifactPreview } from './ArtifactPreview';
import type { Score, EvalResult } from '../types';
import { extractContent, JsonBlock, MarkdownContent } from '../utils';

// Get VS Code API - lazy access to handle timing with App.tsx initialization
const getVscode = () => (window as any).__vscode;

interface RowDetailsProps {
    result: EvalResult;
    promptContent?: string | null;
    promptVersionInt?: number | null;
    promptName?: string | null;
    baseUri?: string;
}

export function RowDetails({ result, promptContent, promptVersionInt, promptName, baseUri }: RowDetailsProps) {
    const [modalScore, setModalScore] = useState<Score | null>(null);

    if (!result) return null;

    let scores: Score[] = [];
    try {
        scores = result.scoresJson ? JSON.parse(result.scoresJson) : [];
    } catch { }

    let usage: { promptTokens?: number; completionTokens?: number; totalTokens?: number } | null = null;
    try {
        usage = result.usageJson ? JSON.parse(result.usageJson) : null;
    } catch { }

    // Parse output to extract artifacts
    let artifacts: { audio?: Array<{ path: string; mimeType: string; sizeBytes?: number }>; images?: Array<{ path: string; mimeType: string; sizeBytes?: number }> } | undefined;
    try {
        if (result.outputJson) {
            const outputObj = JSON.parse(result.outputJson);
            if (outputObj.artifacts) {
                artifacts = outputObj.artifacts;
            }
        }
    } catch { }

    return (
        <div className="flex flex-col gap-5 p-1">
            {/* Prompt Version - Collapsible, default collapsed */}
            {promptContent && (
                <CollapsibleSection
                    title={`Prompt${promptName ? ` (${promptName})` : ''}${promptVersionInt ? ` v${promptVersionInt}` : ''}`}
                    icon={<FileText className="w-3.5 h-3.5" />}
                    defaultOpen={false}
                >
                    <SyntaxHighlightedBlock
                        content={promptContent}
                        language="text"
                        maxHeight="400px"
                        showCopy={true}
                    />
                </CollapsibleSection>
            )}

            {/* Input - Always visible */}
            <Section title="Input">
                <JsonBlock json={result.inputJson} />
            </Section>

            {/* Expected Output - Collapsible, default collapsed */}
            <CollapsibleSection
                title="Expected Output"
                defaultOpen={false}
                emptyMessage={!result.expectedJson ? "None specified" : undefined}
            >
                {result.expectedJson && <MarkdownContent content={extractContent(result.expectedJson)} />}
            </CollapsibleSection>

            {/* Actual Output - Beautiful markdown rendering */}
            <Section title="Actual Output" error={!!result.errorText}>
                {result.errorText ? (
                    <div className="flex items-start gap-3 text-red-500 bg-red-500/10 p-4 rounded-lg border border-red-500/20">
                        <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
                        <pre className="font-mono text-sm whitespace-pre-wrap break-words flex-1">{result.errorText}</pre>
                    </div>
                ) : (
                    <MarkdownContent content={extractContent(result.outputJson)} />
                )}
            </Section>

            {/* Output Artifacts - Audio/Images from realtime/image runners */}
            {artifacts && (artifacts.audio?.length || artifacts.images?.length) && (
                <Section title="Output Artifacts">
                    <ArtifactPreview artifacts={artifacts} vscode={getVscode()} baseUri={baseUri} />
                </Section>
            )}

            {/* Scores - Compact rows that open modal on click */}
            <Section title="Evaluation Scores">
                {scores.length === 0 ? (
                    <div className="text-muted-foreground italic text-sm py-4 text-center">No scores available</div>
                ) : (
                    <div className="flex flex-col gap-2">
                        {scores.map((score, idx) => (
                            <CompactScoreRow
                                key={idx}
                                score={score}
                                onClick={() => setModalScore(score)}
                            />
                        ))}
                    </div>
                )}
            </Section>

            {/* Usage */}
            {usage && (
                <Section title="Token Usage">
                    <div className="bg-gradient-to-r from-amber-500/5 to-orange-500/5 p-4 rounded-lg border border-amber-500/20">
                        <div className="flex items-center gap-2 mb-3">
                            <Coins className="w-4 h-4 text-amber-400" />
                            <span className="font-medium text-sm text-amber-300">API Usage</span>
                        </div>
                        <div className="grid grid-cols-3 gap-4">
                            <UsageStat label="Prompt" value={usage.promptTokens} />
                            <UsageStat label="Completion" value={usage.completionTokens} />
                            <UsageStat label="Total" value={usage.totalTokens} highlight />
                        </div>
                    </div>
                </Section>
            )}

            {/* Score Detail Modal */}
            {modalScore && (
                <ScoreDetailModal
                    score={modalScore}
                    result={result}
                    promptContent={promptContent}
                    promptName={promptName}
                    promptVersionInt={promptVersionInt}
                    onClose={() => setModalScore(null)}
                />
            )}
        </div>
    );
}

function UsageStat({ label, value, highlight }: { label: string; value?: number; highlight?: boolean }) {
    return (
        <div className="flex flex-col">
            <span className="text-xs text-muted-foreground mb-1">{label}</span>
            <span className={`font-mono text-lg ${highlight ? 'font-bold text-amber-300' : 'text-foreground'}`}>
                {value?.toLocaleString() ?? '-'}
            </span>
        </div>
    );
}

/**
 * Collapsible section with chevron toggle
 */
function CollapsibleSection({
    title,
    children,
    defaultOpen = true,
    icon,
    emptyMessage
}: {
    title: string;
    children: React.ReactNode;
    defaultOpen?: boolean;
    icon?: React.ReactNode;
    emptyMessage?: string;
}) {
    const [isOpen, setIsOpen] = useState(defaultOpen);
    const hasContent = emptyMessage === undefined;

    return (
        <div className="flex flex-col gap-2">
            <button
                onClick={() => hasContent && setIsOpen(!isOpen)}
                className={`flex items-center gap-2 text-left group ${hasContent ? 'cursor-pointer' : 'cursor-default'}`}
            >
                {hasContent ? (
                    isOpen ? (
                        <ChevronDown className="w-4 h-4 text-muted-foreground transition-transform" />
                    ) : (
                        <ChevronRight className="w-4 h-4 text-muted-foreground transition-transform" />
                    )
                ) : (
                    <span className="w-4" />
                )}
                {icon && <span className="text-muted-foreground">{icon}</span>}
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground group-hover:text-foreground transition-colors">
                    {title}
                </h3>
                {emptyMessage && (
                    <span className="text-xs text-muted-foreground/60 italic ml-2">{emptyMessage}</span>
                )}
            </button>
            {isOpen && hasContent && <div className="ml-6">{children}</div>}
        </div>
    );
}

/**
 * Non-collapsible section
 */
function Section({ title, children, error }: { title: string; children: React.ReactNode; error?: boolean }) {
    return (
        <div className="flex flex-col gap-2">
            <h3 className={`text-xs font-semibold uppercase tracking-wider ${error ? 'text-red-500' : 'text-muted-foreground'}`}>
                {title}
            </h3>
            {children}
        </div>
    );
}
