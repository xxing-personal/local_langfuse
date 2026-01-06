import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause } from 'lucide-react';

interface MediaRef {
  path: string;
  mimeType?: string;
  transcript?: string;
  description?: string;
}

interface InlineAudioPlayerProps {
  src: MediaRef;
  vscode: any;
  compact?: boolean;
}

export function InlineAudioPlayer({ src, vscode, compact = true }: InlineAudioPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState<string>('--:--');
  const audioRef = useRef<HTMLAudioElement>(null);

  // Request audio URL from extension
  useEffect(() => {
    if (!src.path) return;

    // Use stable requestId based on path hash to avoid re-registering on every render
    const requestId = `inline-audio-${src.path.replace(/[^a-zA-Z0-9]/g, '_')}`;

    const handleMessage = (event: MessageEvent) => {
      if (event.data.command === 'mediaUrl' && event.data.requestId === requestId) {
        setAudioUrl(event.data.url);
      }
    };

    window.addEventListener('message', handleMessage);
    vscode.postMessage({
      command: 'getMediaUrl',
      path: src.path,
      type: 'audio',
      requestId
    });

    return () => window.removeEventListener('message', handleMessage);
  }, [src.path, vscode]);

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      const dur = audioRef.current.duration;
      if (isFinite(dur)) {
        const mins = Math.floor(dur / 60);
        const secs = Math.floor(dur % 60);
        setDuration(`${mins}:${secs.toString().padStart(2, '0')}`);
      }
    }
  };

  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent row selection
    if (!audioRef.current || !audioUrl) return;

    try {
      if (isPlaying) {
        audioRef.current.pause();
      } else {
        await audioRef.current.play();
      }
    } catch (err) {
      console.error('Audio playback failed:', err);
      setIsPlaying(false);
    }
  };

  return (
    <div
      className="flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={togglePlay}
        disabled={!audioUrl}
        className="flex items-center justify-center w-5 h-5 rounded-full bg-blue-500/20 hover:bg-blue-500/30 disabled:opacity-50"
      >
        {isPlaying ? (
          <Pause style={{ width: '10px', height: '10px' }} />
        ) : (
          <Play style={{ width: '10px', height: '10px', marginLeft: '1px' }} />
        )}
      </button>
      {compact && (
        <span className="text-xs">{duration}</span>
      )}
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onLoadedMetadata={handleLoadedMetadata}
          className="hidden"
        />
      )}
    </div>
  );
}
