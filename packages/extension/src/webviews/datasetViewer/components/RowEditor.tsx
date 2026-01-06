import React, { useState, useEffect, useRef, useCallback } from 'react';
import { X, AlertTriangle, Wand2 } from 'lucide-react';

interface RowEditorProps {
    initialData?: {
        input: Record<string, unknown>;
        expected?: Record<string, unknown>;
        metadata?: Record<string, unknown>;
    };
    onSave: (data: {
        input: Record<string, unknown>;
        expected?: Record<string, unknown>;
        metadata?: Record<string, unknown>;
    }) => void;
    onCancel: () => void;
    isNew: boolean;
}

type ValidationState = 'valid' | 'invalid' | 'empty';

function getValidationState(json: string): ValidationState {
    if (!json.trim()) return 'empty';
    try {
        const parsed = JSON.parse(json);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
            return 'invalid';
        }
        return 'valid';
    } catch {
        return 'invalid';
    }
}

function formatJson(json: string): string {
    try {
        return JSON.stringify(JSON.parse(json), null, 2);
    } catch {
        return json;
    }
}

function highlightJson(json: string): React.ReactNode[] {
    const tokens: React.ReactNode[] = [];
    let i = 0;
    let key = 0;

    while (i < json.length) {
        const char = json[i];

        if (char === ' ' || char === '\n' || char === '\t') {
            tokens.push(<span key={key++}>{char}</span>);
            i++;
            continue;
        }

        if (char === ',' || char === ':' || char === '{' || char === '}' || char === '[' || char === ']') {
            tokens.push(<span key={key++} style={{ opacity: 0.6 }}>{char}</span>);
            i++;
            continue;
        }

        if (char === '"') {
            let end = i + 1;
            while (end < json.length && (json[end] !== '"' || json[end - 1] === '\\')) {
                end++;
            }
            end++;
            const str = json.slice(i, end);

            let afterStr = end;
            while (afterStr < json.length && (json[afterStr] === ' ' || json[afterStr] === '\n' || json[afterStr] === '\t')) {
                afterStr++;
            }
            const isKey = json[afterStr] === ':';

            tokens.push(
                <span key={key++} className={isKey ? 'text-blue-400' : 'text-green-500'}>
                    {str}
                </span>
            );
            i = end;
            continue;
        }

        if (char === '-' || (char >= '0' && char <= '9')) {
            let end = i;
            while (end < json.length && (json[end] === '-' || json[end] === '.' || json[end] === 'e' || json[end] === 'E' || json[end] === '+' || (json[end] >= '0' && json[end] <= '9'))) {
                end++;
            }
            tokens.push(<span key={key++} className="text-orange-500">{json.slice(i, end)}</span>);
            i = end;
            continue;
        }

        if (json.slice(i, i + 4) === 'true' || json.slice(i, i + 5) === 'false') {
            const len = json[i] === 't' ? 4 : 5;
            tokens.push(<span key={key++} className="text-blue-500">{json.slice(i, i + len)}</span>);
            i += len;
            continue;
        }

        if (json.slice(i, i + 4) === 'null') {
            tokens.push(<span key={key++} className="text-red-500">null</span>);
            i += 4;
            continue;
        }

        tokens.push(<span key={key++}>{char}</span>);
        i++;
    }

    return tokens;
}

export function RowEditor({ initialData, onSave, onCancel, isNew }: RowEditorProps) {
    const [inputJson, setInputJson] = useState('');
    const [expectedJson, setExpectedJson] = useState('');
    const [metadataJson, setMetadataJson] = useState('');
    const [error, setError] = useState<string | null>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);

    const inputValidation = getValidationState(inputJson);
    const expectedValidation = getValidationState(expectedJson);
    const metadataValidation = getValidationState(metadataJson);

    useEffect(() => {
        if (initialData) {
            setInputJson(JSON.stringify(initialData.input, null, 2));
            setExpectedJson(initialData.expected ? JSON.stringify(initialData.expected, null, 2) : '');
            setMetadataJson(initialData.metadata ? JSON.stringify(initialData.metadata, null, 2) : '');
        } else {
            setInputJson('{\n  \n}');
            setExpectedJson('');
            setMetadataJson('');
        }
    }, [initialData]);

    useEffect(() => {
        setTimeout(() => {
            if (inputRef.current) {
                inputRef.current.focus();
                const cursorPos = inputJson.indexOf('\n') + 3;
                inputRef.current.setSelectionRange(cursorPos, cursorPos);
            }
        }, 100);
    }, []);

    const handleSave = useCallback(() => {
        setError(null);
        try {
            const input = JSON.parse(inputJson);
            if (typeof input !== 'object' || input === null || Array.isArray(input)) {
                throw new Error('Input must be a JSON object');
            }

            let expected = undefined;
            if (expectedJson.trim()) {
                expected = JSON.parse(expectedJson);
                if (typeof expected !== 'object' || expected === null || Array.isArray(expected)) {
                    throw new Error('Expected output must be a JSON object');
                }
            }

            let metadata = undefined;
            if (metadataJson.trim()) {
                metadata = JSON.parse(metadataJson);
                if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) {
                    throw new Error('Metadata must be a JSON object');
                }
            }

            onSave({ input, expected, metadata });
        } catch (e) {
            setError((e as Error).message);
        }
    }, [inputJson, expectedJson, metadataJson, onSave]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                onCancel();
            } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                handleSave();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onCancel, handleSave]);

    const handleFormat = (setter: React.Dispatch<React.SetStateAction<string>>, value: string) => {
        setter(formatJson(value));
        setError(null);
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm"
            style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
        >
            <div
                className="bg-card border border-border rounded-lg shadow-lg flex flex-col"
                style={{ width: '900px', height: '550px', maxWidth: 'calc(100% - 32px)', maxHeight: 'calc(100% - 32px)' }}
            >
                {/* Header */}
                <div className="flex items-center justify-between p-4 border-b border-border">
                    <span className="text-lg font-semibold">{isNew ? 'Add New Row' : 'Edit Row'}</span>
                    <button
                        onClick={onCancel}
                        className="p-1 hover:bg-secondary rounded-md"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Error */}
                {error && (
                    <div className="flex items-center gap-2 bg-red-500/10 border border-border text-red-500 px-3 py-2 rounded-md text-sm" style={{ margin: '16px 16px 0 16px' }}>
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        {error}
                    </div>
                )}

                {/* Content */}
                <div className="flex-1 flex gap-4 p-4 min-h-0">
                    {/* Left Column - Input */}
                    <div className="flex-1 flex flex-col min-h-0">
                        <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-medium">Input</span>
                                <span className="text-red-500">*</span>
                                {inputValidation === 'valid' && (
                                    <span className="text-xs text-green-500 bg-green-500/20 px-2 py-1 rounded">Valid</span>
                                )}
                                {inputValidation === 'invalid' && (
                                    <span className="text-xs text-red-500 bg-red-500/10 px-2 py-1 rounded">Invalid</span>
                                )}
                            </div>
                            <button
                                onClick={() => handleFormat(setInputJson, inputJson)}
                                className="flex items-center gap-1 px-2 py-1 text-xs text-muted-foreground hover:bg-secondary rounded-md"
                            >
                                <Wand2 className="w-3 h-3" />
                                Format
                            </button>
                        </div>
                        <div
                            className="flex-1 relative rounded-md border overflow-hidden"
                            style={{
                                borderColor: inputValidation === 'invalid' ? 'rgba(239, 68, 68, 0.5)' : 'var(--border)',
                                backgroundColor: 'var(--vscode-editor-background)'
                            }}
                        >
                            <pre className="absolute inset-0 p-3 text-sm font-mono whitespace-pre overflow-auto pointer-events-none m-0">
                                {highlightJson(inputJson)}
                            </pre>
                            <textarea
                                ref={inputRef}
                                value={inputJson}
                                onChange={(e) => { setInputJson(e.target.value); setError(null); }}
                                className="absolute inset-0 w-full h-full p-3 text-sm font-mono resize-none bg-transparent text-transparent caret-foreground"
                                style={{ outline: 'none' }}
                                spellCheck={false}
                            />
                        </div>
                    </div>

                    {/* Right Column - Optional */}
                    <div className="flex flex-col gap-4 shrink-0" style={{ width: '320px' }}>
                        {/* Expected */}
                        <div className="flex-1 flex flex-col min-h-0">
                            <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium">Expected</span>
                                    <span className="text-xs text-muted-foreground">(optional)</span>
                                </div>
                                {expectedJson.trim() && (
                                    <button
                                        onClick={() => handleFormat(setExpectedJson, expectedJson)}
                                        className="p-1 text-muted-foreground hover:bg-secondary rounded-md"
                                    >
                                        <Wand2 className="w-3 h-3" />
                                    </button>
                                )}
                            </div>
                            <div
                                className="flex-1 relative rounded-md border overflow-hidden"
                                style={{
                                    borderColor: expectedValidation === 'invalid' ? 'rgba(239, 68, 68, 0.5)' : 'var(--border)',
                                    backgroundColor: 'var(--vscode-editor-background)'
                                }}
                            >
                                <pre className="absolute inset-0 p-3 text-sm font-mono whitespace-pre overflow-auto pointer-events-none m-0">
                                    {expectedJson ? highlightJson(expectedJson) : <span className="text-muted-foreground opacity-50">{"{"}"answer": "..."{"}"}</span>}
                                </pre>
                                <textarea
                                    value={expectedJson}
                                    onChange={(e) => { setExpectedJson(e.target.value); setError(null); }}
                                    className="absolute inset-0 w-full h-full p-3 text-sm font-mono resize-none bg-transparent text-transparent caret-foreground"
                                    style={{ outline: 'none' }}
                                    spellCheck={false}
                                />
                            </div>
                            {expectedValidation === 'invalid' && (
                                <span className="text-xs text-red-500 mt-1">Invalid JSON</span>
                            )}
                        </div>

                        {/* Metadata */}
                        <div className="flex-1 flex flex-col min-h-0">
                            <div className="flex items-center justify-between mb-2">
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium">Metadata</span>
                                    <span className="text-xs text-muted-foreground">(optional)</span>
                                </div>
                                {metadataJson.trim() && (
                                    <button
                                        onClick={() => handleFormat(setMetadataJson, metadataJson)}
                                        className="p-1 text-muted-foreground hover:bg-secondary rounded-md"
                                    >
                                        <Wand2 className="w-3 h-3" />
                                    </button>
                                )}
                            </div>
                            <div
                                className="flex-1 relative rounded-md border overflow-hidden"
                                style={{
                                    borderColor: metadataValidation === 'invalid' ? 'rgba(239, 68, 68, 0.5)' : 'var(--border)',
                                    backgroundColor: 'var(--vscode-editor-background)'
                                }}
                            >
                                <pre className="absolute inset-0 p-3 text-sm font-mono whitespace-pre overflow-auto pointer-events-none m-0">
                                    {metadataJson ? highlightJson(metadataJson) : <span className="text-muted-foreground opacity-50">{"{"}"source": "manual"{"}"}</span>}
                                </pre>
                                <textarea
                                    value={metadataJson}
                                    onChange={(e) => { setMetadataJson(e.target.value); setError(null); }}
                                    className="absolute inset-0 w-full h-full p-3 text-sm font-mono resize-none bg-transparent text-transparent caret-foreground"
                                    style={{ outline: 'none' }}
                                    spellCheck={false}
                                />
                            </div>
                            {metadataValidation === 'invalid' && (
                                <span className="text-xs text-red-500 mt-1">Invalid JSON</span>
                            )}
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="flex items-center justify-between p-4 border-b border-border" style={{ borderTop: '1px solid var(--border)', borderBottom: 'none' }}>
                    <span className="text-xs text-muted-foreground">
                        Esc to cancel · Cmd+Enter to save
                    </span>
                    <div className="flex gap-2">
                        <button
                            onClick={onCancel}
                            className="px-3 py-2 text-sm hover:bg-secondary rounded-md"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleSave}
                            disabled={inputValidation !== 'valid'}
                            className="px-3 py-2 text-sm bg-primary text-primary-foreground rounded-md font-medium disabled:opacity-50"
                        >
                            {isNew ? 'Add Row' : 'Save'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
