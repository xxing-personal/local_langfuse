import React, { useState } from 'react';
import { Volume2, Image, Play, Pause, ExternalLink, FileAudio, FileImage } from 'lucide-react';

interface MediaRef {
  path: string;
  mimeType?: string;
  transcript?: string;
  description?: string;
}

interface MediaPreviewProps {
  audio?: MediaRef[];
  images?: MediaRef[];
  vscode: any;
  baseUri?: string;
}

export function MediaPreview({ audio, images, vscode, baseUri }: MediaPreviewProps) {
  const hasMedia = (audio && audio.length > 0) || (images && images.length > 0);

  if (!hasMedia) {
    return null;
  }

  return (
    <div className="space-y-3">
      {audio && audio.length > 0 && (
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
            <Volume2 style={{ width: '14px', height: '14px' }} />
            <span>Audio ({audio.length})</span>
          </div>
          <div className="space-y-2">
            {audio.map((ref, index) => (
              <AudioPreviewItem
                key={index}
                ref={ref}
                index={index}
                vscode={vscode}
                baseUri={baseUri}
              />
            ))}
          </div>
        </div>
      )}

      {images && images.length > 0 && (
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
            <Image style={{ width: '14px', height: '14px' }} />
            <span>Images ({images.length})</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {images.map((ref, index) => (
              <ImagePreviewItem
                key={index}
                ref={ref}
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

interface AudioPreviewItemProps {
  ref: MediaRef;
  index: number;
  vscode: any;
  baseUri?: string;
}

function AudioPreviewItem({ ref, index, vscode, baseUri }: AudioPreviewItemProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);

  const handlePlay = () => {
    if (!audioElement) {
      // Request the audio URL from the extension
      vscode.postMessage({
        command: 'getMediaUrl',
        path: ref.path,
        type: 'audio',
      });
      return;
    }

    if (isPlaying) {
      audioElement.pause();
      setIsPlaying(false);
    } else {
      audioElement.play();
      setIsPlaying(true);
    }
  };

  const handleOpenInExplorer = () => {
    vscode.postMessage({
      command: 'openInExplorer',
      path: ref.path,
    });
  };

  const fileName = ref.path.split('/').pop() || ref.path;

  return (
    <div className="bg-secondary/30 rounded-lg p-3 border border-border">
      <div className="flex items-center gap-3">
        <button
          onClick={handlePlay}
          className="flex items-center justify-center w-8 h-8 rounded-full bg-primary/20 hover:bg-primary/30 text-primary transition-colors"
        >
          {isPlaying ? (
            <Pause style={{ width: '14px', height: '14px' }} />
          ) : (
            <Play style={{ width: '14px', height: '14px', marginLeft: '2px' }} />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <FileAudio style={{ width: '14px', height: '14px' }} className="text-muted-foreground shrink-0" />
            <span className="text-sm font-mono truncate">{fileName}</span>
          </div>
          {ref.transcript && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
              "{ref.transcript}"
            </p>
          )}
        </div>

        <button
          onClick={handleOpenInExplorer}
          className="p-1.5 hover:bg-secondary rounded text-muted-foreground hover:text-foreground"
          title="Open in Explorer"
        >
          <ExternalLink style={{ width: '14px', height: '14px' }} />
        </button>
      </div>

      {ref.mimeType && (
        <div className="text-xs text-muted-foreground mt-2">
          {ref.mimeType}
        </div>
      )}
    </div>
  );
}

interface ImagePreviewItemProps {
  ref: MediaRef;
  index: number;
  vscode: any;
  baseUri?: string;
}

function ImagePreviewItem({ ref, index, vscode, baseUri }: ImagePreviewItemProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  // Request image URL on mount
  React.useEffect(() => {
    if (baseUri && ref.path) {
      // Normalize path: convert backslashes to forward slashes, remove leading ./ and /
      const normalizedPath = ref.path
        .replace(/\\/g, '/')
        .replace(/^\.\//, '')
        .replace(/^\/+/, '');
      setImageUrl(`${baseUri}/${normalizedPath}`);
    }
  }, [baseUri, ref.path]);

  const handleOpenInExplorer = () => {
    vscode.postMessage({
      command: 'openInExplorer',
      path: ref.path,
    });
  };

  const fileName = ref.path.split('/').pop() || ref.path;

  return (
    <div className="bg-secondary/30 rounded-lg border border-border overflow-hidden">
      <div className="aspect-square relative bg-black/20">
        {imageUrl && !error ? (
          <img
            src={imageUrl}
            alt={ref.description || fileName}
            className="w-full h-full object-contain"
            onError={() => setError(true)}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <FileImage style={{ width: '32px', height: '32px' }} className="text-muted-foreground" />
          </div>
        )}
      </div>

      <div className="p-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-mono truncate">{fileName}</span>
          <button
            onClick={handleOpenInExplorer}
            className="p-1 hover:bg-secondary rounded text-muted-foreground hover:text-foreground shrink-0"
            title="Open in Explorer"
          >
            <ExternalLink style={{ width: '12px', height: '12px' }} />
          </button>
        </div>
        {ref.description && (
          <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
            {ref.description}
          </p>
        )}
      </div>
    </div>
  );
}

export function MediaBadge({ audio, images }: { audio?: MediaRef[]; images?: MediaRef[] }) {
  const audioCount = audio?.length || 0;
  const imageCount = images?.length || 0;

  if (audioCount === 0 && imageCount === 0) {
    return null;
  }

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
