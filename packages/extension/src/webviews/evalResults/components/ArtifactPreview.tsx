import React, { useState, useRef, useEffect } from 'react';
import { Volume2, Image, Play, Pause, ExternalLink, FileAudio, FileImage, Download, FileText, Copy } from 'lucide-react';

interface ArtifactRef {
  path: string;
  mimeType: string;
  sizeBytes?: number;
  format?: string;
  sha256?: string;
  sourceUrl?: string;
  transcript?: string;  // For audio outputs
  width?: number;       // For images
  height?: number;
}

interface ArtifactPreviewProps {
  artifacts?: {
    audio?: ArtifactRef[];
    images?: ArtifactRef[];
  };
  vscode: any;
  baseUri?: string;
}

export function ArtifactPreview({ artifacts, vscode, baseUri }: ArtifactPreviewProps) {
  if (!artifacts) return null;

  const hasAudio = artifacts.audio && artifacts.audio.length > 0;
  const hasImages = artifacts.images && artifacts.images.length > 0;

  if (!hasAudio && !hasImages) return null;

  return (
    <div className="space-y-4">
      {hasAudio && (
        <div>
          <div className="flex items-center gap-2 text-sm font-medium mb-2">
            <Volume2 style={{ width: '16px', height: '16px' }} className="text-blue-400" />
            <span>Output Audio ({artifacts.audio!.length})</span>
          </div>
          <div className="space-y-2">
            {artifacts.audio!.map((ref, index) => (
              <AudioArtifactItem
                key={index}
                artifact={ref}
                index={index}
                vscode={vscode}
              />
            ))}
          </div>
        </div>
      )}

      {hasImages && (
        <div>
          <div className="flex items-center gap-2 text-sm font-medium mb-2">
            <Image style={{ width: '16px', height: '16px' }} className="text-purple-400" />
            <span>Output Images ({artifacts.images!.length})</span>
          </div>
          <div className="space-y-3">
            {artifacts.images!.map((ref, index) => (
              <ImageArtifactItem
                key={index}
                artifact={ref}
                index={index}
                vscode={vscode}
                baseUri={baseUri}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface AudioArtifactItemProps {
  artifact: ArtifactRef;
  index: number;
  vscode: any;
}

function AudioArtifactItem({ artifact, index, vscode }: AudioArtifactItemProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  // Request audio URL from extension
  useEffect(() => {
    if (!artifact.path || !vscode) return;

    // Use stable requestId based on path hash to avoid re-registering on every render
    const requestId = `audio-${artifact.path.replace(/[^a-zA-Z0-9]/g, '_')}-${index}`;

    const handleMessage = (event: MessageEvent) => {
      if (event.data.command === 'mediaUrl' && event.data.requestId === requestId) {
        setAudioUrl(event.data.url);
      }
    };

    window.addEventListener('message', handleMessage);
    vscode.postMessage({
      command: 'getMediaUrl',
      path: artifact.path,
      type: 'audio',
      requestId
    });

    return () => window.removeEventListener('message', handleMessage);
  }, [artifact.path, index, vscode]);

  const togglePlay = async () => {
    if (!audioRef.current || !audioUrl) return;

    try {
      if (isPlaying) {
        audioRef.current.pause();
      } else {
        await audioRef.current.play();
      }
    } catch (e) {
      console.error('Audio playback failed:', e);
      setIsPlaying(false);
    }
  };

  const handleOpenInExplorer = () => {
    if (!vscode) return;
    vscode.postMessage({
      command: 'openInExplorer',
      path: artifact.path,
    });
  };

  const handleCopyTranscript = () => {
    if (artifact.transcript) {
      navigator.clipboard.writeText(artifact.transcript);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const fileName = artifact.path.split('/').pop() || artifact.path;
  const sizeStr = artifact.sizeBytes ? formatBytes(artifact.sizeBytes) : '';

  return (
    <div className="bg-secondary/30 rounded-lg border border-border overflow-hidden">
      {/* Audio Player */}
      <div className="p-4">
        <div className="flex items-center gap-3 mb-3">
          <button
            onClick={togglePlay}
            disabled={!audioUrl}
            className="flex items-center justify-center w-12 h-12 rounded-full bg-blue-500/20 hover:bg-blue-500/30 text-blue-400 transition-colors disabled:opacity-50"
          >
            {isPlaying ? (
              <Pause style={{ width: '20px', height: '20px' }} />
            ) : (
              <Play style={{ width: '20px', height: '20px', marginLeft: '2px' }} />
            )}
          </button>

          <div className="flex-1 min-w-0">
            <div className="text-sm font-mono truncate">{fileName}</div>
            <div className="text-xs text-muted-foreground">
              {artifact.mimeType}
              {sizeStr && ` • ${sizeStr}`}
            </div>
          </div>

          <button
            onClick={handleOpenInExplorer}
            className="p-2 hover:bg-secondary rounded text-muted-foreground hover:text-foreground"
            title="Open in Explorer"
          >
            <ExternalLink style={{ width: '16px', height: '16px' }} />
          </button>
        </div>

        {/* Native audio element */}
        {audioUrl && (
          <audio
            ref={audioRef}
            src={audioUrl}
            className="w-full h-8"
            controls
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => setIsPlaying(false)}
          />
        )}
      </div>

      {/* Transcript - Prominently displayed */}
      {artifact.transcript && (
        <div className="border-t border-border p-4 bg-blue-500/5">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <FileText style={{ width: '14px', height: '14px' }} className="text-blue-400" />
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Transcript
              </span>
            </div>
            <button
              onClick={handleCopyTranscript}
              className="p-1 hover:bg-secondary rounded text-muted-foreground hover:text-foreground"
              title={copied ? 'Copied!' : 'Copy transcript'}
            >
              <Copy style={{ width: '14px', height: '14px' }} className={copied ? 'text-green-400' : ''} />
            </button>
          </div>
          <p className="text-sm leading-relaxed whitespace-pre-wrap">
            {artifact.transcript}
          </p>
        </div>
      )}
    </div>
  );
}

interface ImageArtifactItemProps {
  artifact: ArtifactRef;
  index: number;
  vscode: any;
  baseUri?: string;
}

function ImageArtifactItem({ artifact, index, vscode, baseUri }: ImageArtifactItemProps) {
  const [imageError, setImageError] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  // Construct the webview URI for the image on mount
  useEffect(() => {
    if (baseUri && artifact.path) {
      // Normalize path separators for cross-platform compatibility
      // Convert Windows backslashes to forward slashes and remove leading slashes
      const normalizedPath = artifact.path
        .replace(/\\/g, '/')
        .replace(/^\/+/, '');
      // The path is relative to workspace, construct the full webview URI
      setImageUrl(`${baseUri}/${normalizedPath}`);
    }
  }, [baseUri, artifact.path]);

  const handleOpenInExplorer = () => {
    if (!vscode) return;
    vscode.postMessage({
      command: 'openInExplorer',
      path: artifact.path,
    });
  };

  const fileName = artifact.path.split('/').pop() || artifact.path;
  const sizeStr = artifact.sizeBytes ? formatBytes(artifact.sizeBytes) : '';

  return (
    <div className="bg-secondary/30 rounded-lg border border-border overflow-hidden">
      {/* Full-width image - no click required */}
      <div className="relative bg-black/20">
        {imageUrl && !imageError ? (
          <img
            src={imageUrl}
            alt={fileName}
            className="w-full max-h-[500px] object-contain"
            onError={() => setImageError(true)}
          />
        ) : (
          <div className="h-48 flex items-center justify-center">
            <FileImage
              style={{ width: '48px', height: '48px' }}
              className={imageError ? "text-red-400" : "text-muted-foreground"}
            />
          </div>
        )}
      </div>

      {/* Metadata footer */}
      <div className="p-3 flex items-center justify-between">
        <div>
          <div className="text-sm font-mono truncate">{fileName}</div>
          <div className="text-xs text-muted-foreground">
            {artifact.mimeType}
            {sizeStr && ` • ${sizeStr}`}
            {artifact.width && artifact.height && ` • ${artifact.width}×${artifact.height}`}
          </div>
        </div>
        <button
          onClick={handleOpenInExplorer}
          className="p-2 hover:bg-secondary rounded text-muted-foreground hover:text-foreground"
          title="Open in native viewer"
        >
          <ExternalLink style={{ width: '16px', height: '16px' }} />
        </button>
      </div>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function ArtifactBadge({ artifacts }: { artifacts?: { audio?: ArtifactRef[]; images?: ArtifactRef[] } }) {
  if (!artifacts) return null;

  const audioCount = artifacts.audio?.length || 0;
  const imageCount = artifacts.images?.length || 0;

  if (audioCount === 0 && imageCount === 0) return null;

  return (
    <div className="flex items-center gap-1">
      {audioCount > 0 && (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs bg-blue-500/20 text-blue-400">
          <Volume2 style={{ width: '10px', height: '10px' }} />
          {audioCount}
        </span>
      )}
      {imageCount > 0 && (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs bg-purple-500/20 text-purple-400">
          <Image style={{ width: '10px', height: '10px' }} />
          {imageCount}
        </span>
      )}
    </div>
  );
}
