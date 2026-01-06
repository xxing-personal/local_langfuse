import React, { useState, useEffect, useCallback } from 'react';
import { X, AlertTriangle, Sparkles, Loader2 } from 'lucide-react';

interface ModelOption {
  id: string;
  label: string;
  description: string;
  provider: 'openai' | 'anthropic' | 'google';
}

interface PromptOption {
  name: string;
  type: string;
}

interface GenerationOptions {
  prompts: PromptOption[];
  models: ModelOption[];
  currentRows: number;
  maxRows: number;
  remainingCapacity: number;
}

interface GenerateRowsModalProps {
  vscode: any;
  onClose: () => void;
  onSuccess: (count: number) => void;
}

export function GenerateRowsModal({ vscode, onClose, onSuccess }: GenerateRowsModalProps) {
  const [options, setOptions] = useState<GenerationOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [userPrompt, setUserPrompt] = useState('');
  const [selectedPrompt, setSelectedPrompt] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [count, setCount] = useState(10);

  // Request tracking
  const [requestId, setRequestId] = useState<string | null>(null);

  // Load generation options on mount
  useEffect(() => {
    const id = `gen-${Date.now()}`;
    setRequestId(id);
    vscode.postMessage({ command: 'getGenerationOptions', requestId: id });

    const handleMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (msg.requestId !== id) return;

      switch (msg.command) {
        case 'generationOptions':
          setOptions(msg.data);
          setLoading(false);
          // Set defaults
          if (msg.data.prompts.length > 0) {
            setSelectedPrompt(msg.data.prompts[0].name);
          }
          if (msg.data.models.length > 0) {
            setSelectedModel(msg.data.models[0].id);
          }
          break;
        case 'generationOptionsError':
          setError(msg.error);
          setLoading(false);
          break;
        case 'generateRowsResult':
          setGenerating(false);
          onSuccess(msg.data.count);
          break;
        case 'generateRowsError':
          setError(msg.error);
          setGenerating(false);
          break;
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [vscode, onSuccess]);

  const handleGenerate = useCallback(() => {
    if (!userPrompt.trim() || !selectedPrompt || !selectedModel || count < 1) {
      setError('Please fill in all required fields');
      return;
    }

    if (options && count > options.remainingCapacity) {
      setError(`Cannot generate ${count} rows. Only ${options.remainingCapacity} slots available.`);
      return;
    }

    setError(null);
    setGenerating(true);

    const id = `gen-${Date.now()}`;
    setRequestId(id);

    vscode.postMessage({
      command: 'generateRows',
      requestId: id,
      promptName: selectedPrompt,
      userPrompt: userPrompt.trim(),
      model: selectedModel,
      count,
    });
  }, [vscode, userPrompt, selectedPrompt, selectedModel, count, options]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !generating) {
        onClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !generating) {
        e.preventDefault();
        handleGenerate();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, handleGenerate, generating]);

  const maxCount = options ? Math.min(50, options.remainingCapacity) : 50;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-sm"
      style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}
    >
      <div
        className="bg-card border border-border rounded-lg shadow-lg flex flex-col"
        style={{ width: '600px', maxWidth: 'calc(100% - 32px)', maxHeight: 'calc(100% - 32px)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-purple-500" />
            <span className="text-lg font-semibold">Generate Rows with AI</span>
          </div>
          <button
            onClick={onClose}
            disabled={generating}
            className="p-1 hover:bg-secondary rounded-md disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center py-8 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin mr-2" />
              Loading options...
            </div>
          ) : options && options.prompts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
              <AlertTriangle className="w-8 h-8 mb-2 text-yellow-500" />
              <p>No prompts found.</p>
              <p className="text-sm mt-1">Import or create a prompt first to use as context.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Error */}
              {error && (
                <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/30 text-red-500 px-3 py-2 rounded-md text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {error}
                </div>
              )}

              {/* User Prompt */}
              <div>
                <label className="block text-sm font-medium mb-2">
                  Generation Instructions <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={userPrompt}
                  onChange={(e) => { setUserPrompt(e.target.value); setError(null); }}
                  placeholder="Describe what kind of test cases you want to generate. E.g., 'Generate diverse customer support inquiries covering billing, technical issues, and product questions.'"
                  className="w-full bg-secondary border border-border rounded-md p-3 text-sm resize-none"
                  style={{ height: '100px' }}
                  disabled={generating}
                />
              </div>

              {/* Prompt Selection */}
              <div>
                <label className="block text-sm font-medium mb-2">
                  Prompt Template <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedPrompt}
                  onChange={(e) => setSelectedPrompt(e.target.value)}
                  className="w-full bg-secondary border border-border rounded-md p-2 text-sm"
                  disabled={generating}
                >
                  {options?.prompts.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name} ({p.type})
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground mt-1">
                  All versions of this prompt will be used as context for generation.
                </p>
              </div>

              {/* Model Selection */}
              <div>
                <label className="block text-sm font-medium mb-2">
                  Model <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="w-full bg-secondary border border-border rounded-md p-2 text-sm"
                  disabled={generating}
                >
                  {options?.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} - {m.description}
                    </option>
                  ))}
                </select>
              </div>

              {/* Row Count */}
              <div>
                <label className="block text-sm font-medium mb-2">
                  Number of Rows
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    value={count}
                    onChange={(e) => setCount(Math.max(1, Math.min(maxCount, parseInt(e.target.value) || 1)))}
                    min={1}
                    max={maxCount}
                    className="w-24 bg-secondary border border-border rounded-md p-2 text-sm"
                    disabled={generating}
                  />
                  <span className="text-xs text-muted-foreground">
                    1-{maxCount} rows ({options?.remainingCapacity} slots available)
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between p-4 border-t border-border">
          <span className="text-xs text-muted-foreground">
            Esc to cancel {!generating && ' \u00B7 Cmd+Enter to generate'}
          </span>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              disabled={generating}
              className="px-3 py-2 text-sm hover:bg-secondary rounded-md disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={handleGenerate}
              disabled={loading || generating || !options || options.prompts.length === 0}
              className="px-3 py-2 text-sm bg-primary text-primary-foreground rounded-md font-medium disabled:opacity-50 flex items-center gap-2"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Generate {count} Rows
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
