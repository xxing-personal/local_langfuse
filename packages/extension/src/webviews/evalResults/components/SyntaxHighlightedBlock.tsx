import React from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Copy, Check } from 'lucide-react';
import { useClipboard } from '../utils';

interface SyntaxHighlightedBlockProps {
    content: string;
    language?: 'json' | 'yaml' | 'markdown' | 'text';
    maxHeight?: string;
    showCopy?: boolean;
}

/**
 * Syntax-highlighted code block with optional copy button.
 * Uses Prism for highlighting with VS Code dark theme.
 */
export function SyntaxHighlightedBlock({
    content,
    language = 'text',
    maxHeight = '400px',
    showCopy = false
}: SyntaxHighlightedBlockProps) {
    const { copied, copyToClipboard } = useClipboard();

    // Detect language from content if not specified
    const detectedLanguage = language === 'text' ? detectLanguage(content) : language;

    return (
        <div className="relative rounded-lg border border-border overflow-hidden">
            {showCopy && (
                <button
                    onClick={() => copyToClipboard(content)}
                    className="p-1.5 rounded bg-secondary/80 hover:bg-secondary transition-colors"
                    style={{ position: 'absolute', top: '8px', right: '8px', zIndex: 10 }}
                    title={copied ? 'Copied!' : 'Copy to clipboard'}
                    aria-label={copied ? 'Copied to clipboard' : 'Copy to clipboard'}
                >
                    {copied ? (
                        <Check className="w-3.5 h-3.5 text-green-500" />
                    ) : (
                        <Copy className="w-3.5 h-3.5 text-muted-foreground" />
                    )}
                </button>
            )}
            <div style={{ maxHeight, overflow: 'auto' }}>
                <SyntaxHighlighter
                    language={detectedLanguage}
                    style={vscDarkPlus}
                    customStyle={{
                        margin: 0,
                        padding: '1rem',
                        background: 'transparent',
                        fontSize: '0.875rem',
                    }}
                    wrapLines={true}
                    wrapLongLines={true}
                >
                    {content}
                </SyntaxHighlighter>
            </div>
        </div>
    );
}

/**
 * Auto-detect language from content.
 */
function detectLanguage(content: string): string {
    const trimmed = content.trim();

    // JSON detection - only if content is small enough to parse reasonably
    if (trimmed.length < 100000 &&
        ((trimmed.startsWith('{') && trimmed.endsWith('}')) ||
         (trimmed.startsWith('[') && trimmed.endsWith(']')))) {
        try {
            JSON.parse(trimmed);
            return 'json';
        } catch {
            // Not valid JSON
        }
    }

    // YAML detection (common patterns)
    if (/^[\w-]+:\s/m.test(trimmed) && !trimmed.includes('{')) {
        return 'yaml';
    }

    // Markdown detection (headers, lists, links)
    if (/^#{1,6}\s|^\*\s|^-\s|^\d+\.\s|\[.*\]\(.*\)/m.test(trimmed)) {
        return 'markdown';
    }

    return 'text';
}
