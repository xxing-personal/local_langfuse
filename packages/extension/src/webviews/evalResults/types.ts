/**
 * Shared types for eval results components.
 */

export interface Score {
    name: string;
    score: number;
    passed: boolean;
    reason?: string;
    scorerType?: string;
    criteria?: string;
    threshold?: number;
    expected?: string;
    actual?: string;
}

export interface EvalResult {
    id: string;
    rowIndex: number;
    inputJson: string;
    outputJson: string | null;
    expectedJson: string | null;
    scoresJson: string | null;
    errorText: string | null;
    usageJson: string | null;
}
