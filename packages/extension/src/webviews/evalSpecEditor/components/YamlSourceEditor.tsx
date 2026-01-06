import React, { useRef, useEffect, useState, useCallback } from 'react';

interface YamlSourceEditorProps {
  value: string;
  onChange: (value: string) => void;
}

// Simple YAML syntax highlighting with CSS
// Highlights: keys, strings, numbers, booleans, comments
function highlightYaml(yaml: string): string {
  const lines = yaml.split('\n');
  return lines
    .map(line => {
      // Comments
      if (line.trim().startsWith('#')) {
        return `<span class="yaml-comment">${escapeHtml(line)}</span>`;
      }

      // List items
      if (line.trim().startsWith('- ')) {
        const match = line.match(/^(\s*)(- )(.*)$/);
        if (match) {
          return `${match[1]}<span class="yaml-list">-</span> ${highlightValue(match[3])}`;
        }
      }

      // Key: value pairs
      const colonIndex = line.indexOf(':');
      if (colonIndex > 0) {
        const indent = line.match(/^\s*/)?.[0] || '';
        const key = line.slice(indent.length, colonIndex);
        const rest = line.slice(colonIndex + 1);

        if (!rest.trim()) {
          // Just a key with no value (object start)
          return `${indent}<span class="yaml-key">${escapeHtml(key)}</span>:`;
        }

        return `${indent}<span class="yaml-key">${escapeHtml(key)}</span>:${highlightValue(rest)}`;
      }

      return escapeHtml(line);
    })
    .join('\n');
}

function highlightValue(value: string): string {
  const trimmed = value.trim();

  // Empty
  if (!trimmed) return value;

  // Number
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return value.replace(trimmed, `<span class="yaml-number">${escapeHtml(trimmed)}</span>`);
  }

  // Boolean
  if (/^(true|false)$/i.test(trimmed)) {
    return value.replace(trimmed, `<span class="yaml-boolean">${escapeHtml(trimmed)}</span>`);
  }

  // Quoted string
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return value.replace(trimmed, `<span class="yaml-string">${escapeHtml(trimmed)}</span>`);
  }

  // Plain string (unquoted)
  return ` <span class="yaml-value">${escapeHtml(trimmed)}</span>`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function YamlSourceEditor({ value, onChange }: YamlSourceEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLPreElement>(null);
  const [highlighted, setHighlighted] = useState('');

  // Sync scroll
  const syncScroll = useCallback(() => {
    if (textareaRef.current && highlightRef.current) {
      highlightRef.current.scrollTop = textareaRef.current.scrollTop;
      highlightRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  }, []);

  // Update highlighting
  useEffect(() => {
    setHighlighted(highlightYaml(value));
  }, [value]);

  // Handle tab key
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = e.currentTarget.selectionStart;
      const end = e.currentTarget.selectionEnd;
      const newValue = value.substring(0, start) + '  ' + value.substring(end);
      onChange(newValue);
      // Set cursor position after React re-render
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = textareaRef.current.selectionEnd = start + 2;
        }
      }, 0);
    }
  };

  return (
    <div className="relative h-full min-h-[400px] font-mono text-sm">
      {/* Actual textarea (at bottom layer, receives input) */}
      <textarea
        ref={textareaRef}
        value={value}
        onChange={e => onChange(e.target.value)}
        onScroll={syncScroll}
        onKeyDown={handleKeyDown}
        spellCheck={false}
        className="absolute inset-0 w-full h-full p-3 m-0 resize-none overflow-auto font-mono text-sm bg-secondary border border-border rounded text-transparent caret-foreground focus:outline-none focus:ring-1 focus:ring-primary"
        placeholder="# Enter YAML here..."
        style={{ zIndex: 1 }}
      />

      {/* Highlighted overlay (on top, non-interactive) */}
      <pre
        ref={highlightRef}
        className="absolute inset-0 p-3 m-0 overflow-auto pointer-events-none whitespace-pre bg-transparent"
        aria-hidden="true"
        style={{ zIndex: 2 }}
        dangerouslySetInnerHTML={{ __html: highlighted + '\n' }}
      />

      {/* Syntax highlighting styles - uses CSS variables from style.css */}
      <style>{`
        .yaml-key { color: var(--yaml-key); }
        .yaml-string { color: var(--yaml-string); }
        .yaml-number { color: var(--yaml-number); }
        .yaml-boolean { color: var(--yaml-boolean); }
        .yaml-comment { color: var(--yaml-comment); font-style: italic; }
        .yaml-list { color: var(--yaml-value); }
        .yaml-value { color: var(--yaml-value); }
      `}</style>
    </div>
  );
}
