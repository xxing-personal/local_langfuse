import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Save, Play, Trash2 } from 'lucide-react';
import type {
  EditableEvalSpec,
  EditorMetadata,
  ExtensionMessage,
  ScorerConfig,
} from './types';
import { parseEvalYaml, serializeEvalYaml, createDefaultSpec, createDefaultScorer } from './yamlUtils';
import { BasicInfoEditor } from './components/BasicInfoEditor';
import { DatasetSelector } from './components/DatasetSelector';
import { PromptSelector } from './components/PromptSelector';
import { RunnerConfigEditor } from './components/RunnerConfigEditor';
import { ScorersEditor } from './components/ScorersEditor';
import { YamlSourceEditor } from './components/YamlSourceEditor';

const vscode = (window as any).acquireVsCodeApi();

export default function App() {
  // Mode
  const [mode, setMode] = useState<'new' | 'edit'>('new');
  const [specId, setSpecId] = useState<string | null>(null);
  const [originalName, setOriginalName] = useState<string | null>(null);

  // State
  const [activeTab, setActiveTab] = useState<'visual' | 'yaml'>('visual');
  const [spec, setSpec] = useState<EditableEvalSpec>(createDefaultSpec());
  const [yamlSource, setYamlSource] = useState<string>('');
  const [savedYaml, setSavedYaml] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  // Refs to avoid stale closures in message handler
  const specRef = useRef(spec);
  const yamlSourceRef = useRef(yamlSource);
  const activeTabRef = useRef(activeTab);

  // Keep refs in sync
  useEffect(() => { specRef.current = spec; }, [spec]);
  useEffect(() => { yamlSourceRef.current = yamlSource; }, [yamlSource]);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);

  // Metadata
  const [metadata, setMetadata] = useState<EditorMetadata | null>(null);

  // UI state
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync visual to yaml
  const syncVisualToYaml = useCallback(() => {
    const yaml = serializeEvalYaml(spec);
    setYamlSource(yaml);
    return yaml;
  }, [spec]);

  // Sync yaml to visual
  const syncYamlToVisual = useCallback(() => {
    try {
      const parsed = parseEvalYaml(yamlSource);
      setSpec(parsed);
      setError(null);
      return true;
    } catch (e) {
      setError(`YAML parse error: ${(e as Error).message}`);
      return false;
    }
  }, [yamlSource]);

  // Handle tab switch
  const handleTabSwitch = (newTab: 'visual' | 'yaml') => {
    if (activeTab === newTab) return;

    if (activeTab === 'visual' && newTab === 'yaml') {
      syncVisualToYaml();
    } else if (activeTab === 'yaml' && newTab === 'visual') {
      if (!syncYamlToVisual()) {
        return; // Don't switch if YAML is invalid
      }
    }
    setActiveTab(newTab);
  };

  // Track dirty state
  useEffect(() => {
    if (savedYaml === null) {
      setIsDirty(false);
      return;
    }
    const currentYaml = activeTab === 'visual' ? serializeEvalYaml(spec) : yamlSource;
    setIsDirty(currentYaml !== savedYaml);
  }, [spec, yamlSource, savedYaml, activeTab]);

  // Handle messages from extension
  useEffect(() => {
    let retryCount = 0;
    let retryTimeout: ReturnType<typeof setTimeout>;
    let gotMetadata = false;

    const requestReady = () => {
      vscode.postMessage({ command: 'ready' });
    };

    const handleMessage = (event: MessageEvent<ExtensionMessage>) => {
      const message = event.data;

      switch (message.command) {
        case 'specData':
          if (message.data) {
            try {
              const parsed = parseEvalYaml(message.data.specYaml);
              setSpec(parsed);
              setYamlSource(message.data.specYaml);
              setSavedYaml(message.data.specYaml);
              setSpecId(message.data.id);
              setOriginalName(parsed.name);
            } catch (e) {
              setYamlSource(message.data.specYaml);
              setSavedYaml(message.data.specYaml);
              setSpecId(message.data.id);
              setOriginalName(null);
              setActiveTab('yaml');
              setError(`Failed to parse existing spec: ${(e as Error).message}`);
            }
          } else {
            setSpec(createDefaultSpec());
            setYamlSource('');
            setSavedYaml(null);
            setSpecId(null);
            setOriginalName(null);
          }
          setMode(message.mode);
          break;

        case 'metadata':
          gotMetadata = true;
          setMetadata(message.data);
          break;

        case 'saveSuccess':
          setIsSaving(false);
          setSpecId(message.specId);
          setMode('edit');
          // Use refs to get current values and avoid stale closure
          const currentYaml = activeTabRef.current === 'visual'
            ? serializeEvalYaml(specRef.current)
            : yamlSourceRef.current;
          setSavedYaml(currentYaml);
          // Update original name on first save
          setOriginalName(specRef.current.name);
          setError(null);
          break;

        case 'saveError':
          setIsSaving(false);
          setError(message.error);
          break;

        case 'deleted':
          // Panel will be disposed by extension
          break;
      }
    };

    window.addEventListener('message', handleMessage);

    // Initial request
    requestReady();

    // Retry with exponential backoff if no response (handles race condition)
    const scheduleRetry = () => {
      if (gotMetadata || retryCount >= 3) return;
      retryTimeout = setTimeout(() => {
        if (!gotMetadata) {
          retryCount++;
          requestReady();
          scheduleRetry();
        }
      }, 200 * Math.pow(2, retryCount)); // 200ms, 400ms, 800ms
    };
    scheduleRetry();

    return () => {
      window.removeEventListener('message', handleMessage);
      clearTimeout(retryTimeout);
    };
  }, []); // Empty dependency array - refs handle current values

  // Handle save
  const handleSave = () => {
    // Sync to get latest yaml
    let yaml: string;
    if (activeTab === 'visual') {
      yaml = syncVisualToYaml();
    } else {
      yaml = yamlSource;
      // Validate yaml parses
      try {
        parseEvalYaml(yaml);
      } catch (e) {
        setError(`Cannot save: ${(e as Error).message}`);
        return;
      }
    }

    // Validate required fields
    const currentSpec = activeTab === 'visual' ? spec : parseEvalYaml(yaml);
    if (!currentSpec.name) {
      setError('Name is required');
      return;
    }

    // Prevent name changes in edit mode
    if (mode === 'edit' && originalName && currentSpec.name !== originalName) {
      setError(`Cannot change the name of an existing spec. Expected "${originalName}" but got "${currentSpec.name}".`);
      return;
    }

    if (!currentSpec.dataset) {
      setError('Dataset is required');
      return;
    }
    if (!currentSpec.prompt.name) {
      setError('Prompt is required');
      return;
    }
    if (currentSpec.scorers.length === 0) {
      setError('At least one scorer is required');
      return;
    }

    setIsSaving(true);
    setError(null);
    vscode.postMessage({
      command: 'save',
      name: currentSpec.name,
      specYaml: yaml,
    });
  };

  // Handle run
  const handleRun = () => {
    if (isDirty) {
      setError('Please save changes before running');
      return;
    }
    if (!specId) {
      setError('Please save the spec before running');
      return;
    }
    vscode.postMessage({ command: 'runEval' });
  };

  // Handle delete
  const handleDelete = () => {
    vscode.postMessage({ command: 'delete' });
  };

  // Update spec field
  const updateSpec = (updates: Partial<EditableEvalSpec>) => {
    setSpec(prev => ({ ...prev, ...updates }));
  };

  // Update scorer
  const updateScorer = (index: number, scorer: ScorerConfig) => {
    setSpec(prev => ({
      ...prev,
      scorers: prev.scorers.map((s, i) => (i === index ? scorer : s)),
    }));
  };

  // Add scorer
  const addScorer = (type: ScorerConfig['type']) => {
    setSpec(prev => ({
      ...prev,
      scorers: [...prev.scorers, createDefaultScorer(type)],
    }));
  };

  // Remove scorer
  const removeScorer = (index: number) => {
    setSpec(prev => ({
      ...prev,
      scorers: prev.scorers.filter((_, i) => i !== index),
    }));
  };

  return (
    <div className="flex flex-col h-screen text-foreground p-4 gap-4 box-border">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold">
            {mode === 'new' ? 'New Eval Spec' : 'Edit Eval Spec'}
          </h1>
          {isDirty && (
            <span className="text-xs text-orange-500">(unsaved changes)</span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="flex items-center gap-1 px-3 py-1 bg-primary text-primary-foreground rounded text-sm"
          >
            <Save className="w-4 h-4" />
            {isSaving ? 'Saving...' : 'Save'}
          </button>
          <button
            onClick={handleRun}
            disabled={isDirty || !specId}
            className="flex items-center gap-1 px-3 py-1 bg-green-500/20 text-green-500 rounded text-sm disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            Run
          </button>
          {mode === 'edit' && (
            <button
              onClick={handleDelete}
              className="flex items-center gap-1 px-3 py-1 bg-red-500/20 text-red-500 rounded text-sm"
            >
              <Trash2 className="w-4 h-4" />
              Delete
            </button>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded text-red-500 text-sm">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 border-b border-border">
        <button
          onClick={() => handleTabSwitch('visual')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'visual'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          Visual Editor
        </button>
        <button
          onClick={() => handleTabSwitch('yaml')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'yaml'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          YAML Source
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto">
        {activeTab === 'visual' ? (
          <div className="flex flex-col gap-6 pb-8">
            <BasicInfoEditor
              name={spec.name}
              description={spec.description}
              isNew={mode === 'new'}
              onChange={(name, description) => updateSpec({ name, description })}
            />

            <DatasetSelector
              selected={spec.dataset}
              datasets={metadata?.datasets || []}
              onChange={dataset => updateSpec({ dataset })}
            />

            <PromptSelector
              promptName={spec.prompt.name}
              refType={spec.prompt.refType}
              refValue={spec.prompt.refValue}
              prompts={metadata?.prompts || []}
              onChange={prompt => updateSpec({ prompt })}
            />

            <RunnerConfigEditor
              config={spec.runner}
              onChange={runner => updateSpec({ runner })}
            />

            <ScorersEditor
              scorers={spec.scorers}
              onUpdate={updateScorer}
              onAdd={addScorer}
              onRemove={removeScorer}
            />
          </div>
        ) : (
          <YamlSourceEditor
            value={yamlSource}
            onChange={setYamlSource}
          />
        )}
      </div>
    </div>
  );
}
