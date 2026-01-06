import React, { useState, useEffect } from 'react';

interface MediaRef {
  path: string;
  mimeType?: string;
  transcript?: string;
  description?: string;
}

interface HoverThumbnailProps {
  images: MediaRef[];
  maxShow?: number;
  baseUri?: string;
}

export function HoverThumbnail({ images, maxShow = 2, baseUri }: HoverThumbnailProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [imageUrls, setImageUrls] = useState<Record<number, string>>({});

  // Construct URLs for visible images
  useEffect(() => {
    if (!baseUri) return;

    const urls: Record<number, string> = {};
    for (let i = 0; i < Math.min(images.length, maxShow); i++) {
      const normalizedPath = images[i].path.replace(/\\/g, '/').replace(/^\/+/, '');
      urls[i] = `${baseUri}/${normalizedPath}`;
    }
    setImageUrls(urls);
  }, [baseUri, images, maxShow]);

  if (images.length === 0) return null;

  return (
    <div
      className="flex gap-1 items-center"
      onClick={(e) => e.stopPropagation()}
    >
      {images.slice(0, maxShow).map((img, idx) => (
        <div
          key={idx}
          className="relative"
          onMouseEnter={() => setHoveredIdx(idx)}
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Small thumbnail */}
          <div className="w-8 h-8 rounded overflow-hidden bg-purple-500/10 border border-purple-500/20">
            {imageUrls[idx] ? (
              <img
                src={imageUrls[idx]}
                alt={img.description || img.path}
                className="w-full h-full object-cover"
                onError={(e) => {
                  // Hide broken images
                  (e.target as HTMLImageElement).style.display = 'none';
                }}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-purple-400 text-xs">
                📷
              </div>
            )}
          </div>

          {/* Hover popup */}
          {hoveredIdx === idx && imageUrls[idx] && (
            <div className="absolute z-50 bottom-full left-0 mb-2 p-1 bg-background border border-border rounded-lg shadow-lg">
              <img
                src={imageUrls[idx]}
                alt={img.description || img.path}
                className="max-w-48 max-h-48 object-contain"
              />
              {img.description && (
                <div className="text-xs text-muted-foreground mt-1 px-1 max-w-48 truncate">
                  {img.description}
                </div>
              )}
            </div>
          )}
        </div>
      ))}
      {images.length > maxShow && (
        <span className="text-xs text-muted-foreground">
          +{images.length - maxShow}
        </span>
      )}
    </div>
  );
}
