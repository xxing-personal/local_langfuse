import React from 'react';
import ReactMarkdown from 'react-markdown';

/**
 * Extract content from JSON string.
 * Tries to extract text from common content fields like 'content', 'text', 'response', etc.
 */
export function extractContent(json: string | null): string {
    if (!json || json.trim() === '') return '';

    try {
        const obj = JSON.parse(json);
        if (typeof obj === 'string') return obj;

        const contentFields = ['content', 'text', 'response', 'message', 'output', 'answer'];
        for (const field of contentFields) {
            if (obj[field] && typeof obj[field] === 'string') {
                return obj[field];
            }
        }

        if (Array.isArray(obj) && obj.length === 1) {
            const item = obj[0];
            for (const field of contentFields) {
                if (item[field] && typeof item[field] === 'string') {
                    return item[field];
                }
            }
        }

        return JSON.stringify(obj, null, 2);
    } catch {
        return json;
    }
}

/**
 * Format score name for display.
 * Converts snake_case and colon-separated names to Title Case.
 */
export function formatScoreName(name: string): string {
    return name
        .replace(/_/g, ' ')
        .replace(/:/g, ' · ')
        .split(' ')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

/**
 * JSON block component for displaying structured data.
 */
export function JsonBlock({ json, maxHeight = '300px' }: { json: string | null; maxHeight?: string }) {
    if (!json) return <span className="text-muted-foreground">-</span>;

    let content = json;
    try {
        const obj = JSON.parse(json);
        content = JSON.stringify(obj, null, 2);
    } catch { }

    return (
        <pre
            className="bg-secondary/30 p-4 rounded-lg text-sm font-mono whitespace-pre-wrap break-words overflow-y-auto border border-border"
            style={{ maxHeight }}
        >
            {content}
        </pre>
    );
}

/**
 * Markdown content renderer with JSON fallback.
 */
export function MarkdownContent({ content, maxHeight = '400px' }: { content: string; maxHeight?: string }) {
    if (!content) return <span className="text-muted-foreground">-</span>;

    const trimmed = content.trim();
    const looksLikeJson = trimmed.startsWith('{') || trimmed.startsWith('[');

    if (looksLikeJson) {
        return (
            <pre
                className="bg-secondary/30 p-4 rounded-lg text-sm font-mono whitespace-pre-wrap break-words overflow-y-auto border border-border"
                style={{ maxHeight }}
            >
                {content}
            </pre>
        );
    }

    return (
        <div
            className="bg-secondary/20 p-4 rounded-lg border border-border overflow-y-auto prose-container"
            style={{ maxHeight }}
        >
            <ReactMarkdown
                skipHtml={true}
                components={{
                    p: ({ children }) => <p className="mb-3 last:mb-0 leading-relaxed">{children}</p>,
                    strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
                    em: ({ children }) => <em className="italic">{children}</em>,
                    h1: ({ children }) => <h1 className="text-xl font-bold mb-3 mt-4 first:mt-0">{children}</h1>,
                    h2: ({ children }) => <h2 className="text-lg font-semibold mb-2 mt-3 first:mt-0">{children}</h2>,
                    h3: ({ children }) => <h3 className="text-base font-semibold mb-2 mt-3 first:mt-0">{children}</h3>,
                    ul: ({ children }) => <ul className="list-disc list-inside mb-3 space-y-1">{children}</ul>,
                    ol: ({ children }) => <ol className="list-decimal list-inside mb-3 space-y-1">{children}</ol>,
                    li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                    code: ({ children, className }) => {
                        const isBlock = className?.includes('language-');
                        if (isBlock) {
                            return (
                                <pre className="bg-black/20 p-3 rounded my-2 overflow-x-auto">
                                    <code className="text-sm font-mono">{children}</code>
                                </pre>
                            );
                        }
                        return <code className="bg-black/20 px-1.5 py-0.5 rounded text-sm font-mono">{children}</code>;
                    },
                    blockquote: ({ children }) => (
                        <blockquote className="border-l-4 border-primary/50 pl-4 italic my-3 text-muted-foreground">
                            {children}
                        </blockquote>
                    ),
                }}
            >
                {content}
            </ReactMarkdown>
        </div>
    );
}

/**
 * Custom hook for clipboard copy with timeout cleanup.
 */
export function useClipboard(timeout: number = 2000) {
    const [copied, setCopied] = React.useState(false);
    const timeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    React.useEffect(() => {
        return () => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
        };
    }, []);

    const copyToClipboard = React.useCallback(async (content: string) => {
        // Clear any existing timeout
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
        }

        try {
            await navigator.clipboard.writeText(content);
            setCopied(true);
        } catch {
            // Fallback for older browsers
            const textarea = document.createElement('textarea');
            textarea.value = content;
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
            setCopied(true);
        }

        timeoutRef.current = setTimeout(() => {
            setCopied(false);
        }, timeout);
    }, [timeout]);

    return { copied, copyToClipboard };
}
