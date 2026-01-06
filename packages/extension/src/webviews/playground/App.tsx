import React, { useEffect, useState } from 'react';

declare global {
    interface Window {
        acquireVsCodeApi: () => any;
    }
}

const vscode = window.acquireVsCodeApi();

interface Variable {
    name: string;
    value: string;
}

export default function App() {
    const [text, setText] = useState('');
    const [variables, setVariables] = useState<Variable[]>([]);
    const [output, setOutput] = useState('');
    const [isRunning, setIsRunning] = useState(false);

    // Handle messages from extension
    useEffect(() => {
        const handleMessage = (event: MessageEvent) => {
            const message = event.data;
            switch (message.type) {
                case 'update':
                    setText(message.text);
                    extractVariables(message.text);
                    break;
                case 'stream':
                    setOutput((prev) => prev + message.chunk);
                    break;
                case 'done':
                    setIsRunning(false);
                    break;
            }
        };

        window.addEventListener('message', handleMessage);
        return () => window.removeEventListener('message', handleMessage);
    }, []);

    // Simple regex to find {{variables}}
    const extractVariables = (content: string) => {
        const regex = /\{\{([^}]+)\}\}/g;
        const found = new Set<string>();
        let match;
        while ((match = regex.exec(content)) !== null) {
            found.add(match[1].trim());
        }

        setVariables((prev) => {
            const next = Array.from(found).map((name) => {
                const existing = prev.find((v) => v.name === name);
                return existing || { name, value: '' };
            });
            return next;
        });
    };

    const handleRun = () => {
        setIsRunning(true);
        setOutput('');
        vscode.postMessage({
            type: 'run',
            variables: variables.reduce((acc, v) => ({ ...acc, [v.name]: v.value }), {}),
        });
    };

    const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const newText = e.target.value;
        setText(newText);
        // extractVariables(newText); // Optional: update vars live
        // Sync back to document (TODO: provider needs to handle this 'edit' message)
        // vscode.postMessage({ type: 'edit', text: newText }); 
    };

    return (
        <div style={{ display: 'flex', height: '100vh', flexDirection: 'row' }}>
            {/* Editor Pane */}
            <div style={{ flex: 1, borderRight: '1px solid var(--vscode-widget-border)', display: 'flex', flexDirection: 'column' }}>
                <div style={{ padding: '8px', background: 'var(--vscode-editor-background)', borderBottom: '1px solid var(--vscode-widget-border)' }}>
                    <strong>Prompt Template</strong>
                </div>
                <textarea
                    style={{
                        flex: 1,
                        background: 'var(--vscode-editor-background)',
                        color: 'var(--vscode-editor-foreground)',
                        border: 'none',
                        resize: 'none',
                        padding: '10px',
                        fontFamily: 'var(--vscode-editor-font-family)',
                        fontSize: 'var(--vscode-editor-font-size)',
                        outline: 'none',
                    }}
                    value={text}
                    onChange={handleTextChange}
                    spellCheck={false}
                />
            </div>

            {/* Runner Pane */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', padding: '10px', background: 'var(--vscode-sideBar-background)' }}>
                <h3>Variables</h3>
                {variables.length === 0 ? (
                    <p style={{ color: 'var(--vscode-descriptionForeground)' }}>No variables found in template.</p>
                ) : (
                    variables.map((v) => (
                        <div key={v.name} style={{ marginBottom: '10px' }}>
                            <label style={{ display: 'block', marginBottom: '4px', fontSize: '0.9em' }}>{v.name}</label>
                            <input
                                type="text"
                                style={{
                                    width: '100%',
                                    padding: '6px',
                                    background: 'var(--vscode-input-background)',
                                    color: 'var(--vscode-input-foreground)',
                                    border: '1px solid var(--vscode-input-border)',
                                    borderRadius: '2px',
                                }}
                                value={v.value}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    setVariables((prev) => prev.map((curr) => (curr.name === v.name ? { ...curr, value: val } : curr)));
                                }}
                            />
                        </div>
                    ))
                )}

                <div style={{ marginTop: '20px' }}>
                    <button
                        onClick={handleRun}
                        disabled={isRunning}
                        style={{
                            width: '100%',
                            padding: '8px',
                            background: 'var(--vscode-button-background)',
                            color: 'var(--vscode-button-foreground)',
                            border: 'none',
                            borderRadius: '2px',
                            cursor: isRunning ? 'wait' : 'pointer',
                            opacity: isRunning ? 0.7 : 1,
                        }}
                    >
                        {isRunning ? 'Running...' : '▶ Run Prompt'}
                    </button>
                </div>

                <h3 style={{ marginTop: '20px' }}>Output</h3>
                <div
                    style={{
                        flex: 1,
                        background: 'var(--vscode-editor-background)',
                        border: '1px solid var(--vscode-widget-border)',
                        borderRadius: '4px',
                        padding: '10px',
                        overflow: 'auto',
                        whiteSpace: 'pre-wrap',
                        fontFamily: 'monospace',
                    }}
                >
                    {output || <span style={{ color: 'var(--vscode-descriptionForeground)' }}>Run to see output...</span>}
                </div>
            </div>
        </div>
    );
}
