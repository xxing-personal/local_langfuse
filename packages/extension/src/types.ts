export interface Prompt {
    id: string;
    name: string;
    type: 'text' | 'chat';
    description: string | null;
    created_at: string;
    updated_at: string;
}

export interface PromptVersion {
    id: string;
    promptId: string;
    versionInt: number;
    content: string;
    configJson: string | null;
    format: 'md' | 'json';
    contentHash: string;
    createdAt: string;
    createdBy: string | null;
}

export interface PromptLabel {
    promptId: string;
    label: string;
    promptVersionId: string;
    updatedAt: string;
    updatedBy: string | null;
}

export interface PromptWithVersion extends Prompt {
    versionId: string;
    versionInt: number;
    content: string;
    configJson: string | null;
    contentHash: string;
    versionCreatedAt: string;
}

export interface Dataset {
    id: string;
    name: string;
    format: 'jsonl';
    storageKind: 'path' | 'blob';
    path: string | null;
    blob: Buffer | null;
    createdAt: string;
    updatedAt: string;
}

export interface EvalSpec {
    id: string;
    name: string;
    specYaml: string;
    createdAt: string;
    updatedAt: string;
}

export interface EvalRun {
    id: string;
    evalSpecId: string;
    datasetId: string;
    promptRefType: 'label' | 'version';
    promptRefValue: string;
    modelConfigJson: string | null;
    status: 'queued' | 'running' | 'done' | 'failed';
    startedAt: string | null;
    finishedAt: string | null;
    summaryJson: string | null;
    createdAt: string;
    promptName: string | null;
    promptVersionId: string | null;
    runMetadataJson: string | null;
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
    usageJson: string | null;
}

