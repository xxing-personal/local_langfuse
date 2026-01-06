import React from 'react';
import { Mic, Image, MessageSquare, Cpu, Volume2, Package } from 'lucide-react';

interface RunContextPanelProps {
  runMetadata: {
    runnerType?: string;
    model?: string | null;
    voice?: string;
    generatedBy?: string;
  } | null;
  artifactCounts?: {
    audio: number;
    images: number;
    totalSize: number;
  };
}

export function RunContextPanel({ runMetadata, artifactCounts }: RunContextPanelProps) {
  if (!runMetadata) return null;

  const runnerType = runMetadata.runnerType || 'sync';
  const model = runMetadata.model;
  const voice = runMetadata.voice;

  // Only show if we have meaningful content
  const hasContent = model || voice || (artifactCounts && (artifactCounts.audio > 0 || artifactCounts.images > 0));
  if (!hasContent && runnerType === 'sync') return null;

  return (
    <div className="bg-card border border-border rounded-lg p-4 mb-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Runner Type */}
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${
            runnerType === 'realtime' ? 'bg-blue-500/20 text-blue-400' :
            runnerType === 'image' ? 'bg-purple-500/20 text-purple-400' :
            'bg-green-500/20 text-green-400'
          }`}>
            {runnerType === 'realtime' ? <Mic style={{ width: '18px', height: '18px' }} /> :
             runnerType === 'image' ? <Image style={{ width: '18px', height: '18px' }} /> :
             <MessageSquare style={{ width: '18px', height: '18px' }} />}
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Runner</div>
            <div className="font-medium capitalize">{runnerType}</div>
          </div>
        </div>

        {/* Model */}
        {model && (
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-orange-500/20 text-orange-400">
              <Cpu style={{ width: '18px', height: '18px' }} />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Model</div>
              <div className="font-medium font-mono text-sm truncate" title={model}>{model}</div>
            </div>
          </div>
        )}

        {/* Voice (for realtime) */}
        {voice && (
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-cyan-500/20 text-cyan-400">
              <Volume2 style={{ width: '18px', height: '18px' }} />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Voice</div>
              <div className="font-medium capitalize">{voice}</div>
            </div>
          </div>
        )}

        {/* Artifacts Summary */}
        {artifactCounts && (artifactCounts.audio > 0 || artifactCounts.images > 0) && (
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-pink-500/20 text-pink-400">
              <Package style={{ width: '18px', height: '18px' }} />
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Artifacts</div>
              <div className="font-medium">
                {artifactCounts.audio > 0 && `${artifactCounts.audio} audio`}
                {artifactCounts.audio > 0 && artifactCounts.images > 0 && ', '}
                {artifactCounts.images > 0 && `${artifactCounts.images} images`}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
