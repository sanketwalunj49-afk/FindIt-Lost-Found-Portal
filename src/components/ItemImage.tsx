import React, { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { getAccessToken } from '../api/client';

interface ItemImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

// Cache authenticated media blob URLs per session so scrolling feeds does not refetch images
const protectedImageCache = new Map<string, string>();
const protectedImageInFlight = new Map<string, Promise<string | null>>();

function isProtectedMediaUrl(url: string): boolean {
  return url.startsWith('/api/v1/items/media/');
}

async function fetchProtectedImageBlobUrl(src: string): Promise<string | null> {
  const cached = protectedImageCache.get(src);
  if (cached) return cached;

  const existingPromise = protectedImageInFlight.get(src);
  if (existingPromise) return existingPromise;

  const token = getAccessToken();
  const promise = (async () => {
    try {
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(src, {
        headers,
        credentials: 'include',
      });
      if (!res.ok) return null;
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      protectedImageCache.set(src, objectUrl);
      return objectUrl;
    } catch {
      return null;
    } finally {
      protectedImageInFlight.delete(src);
    }
  })();

  protectedImageInFlight.set(src, promise);
  return promise;
}

export const ItemImage: React.FC<ItemImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackLabel,
}) => {
  const [failed, setFailed] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() => {
    if (!src) return null;
    if (isProtectedMediaUrl(src)) {
      return protectedImageCache.get(src) ?? null;
    }
    return src;
  });

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setResolvedSrc(null);
      return;
    }

    if (!isProtectedMediaUrl(src)) {
      setResolvedSrc(src);
      return;
    }

    const cached = protectedImageCache.get(src);
    if (cached) {
      setResolvedSrc(cached);
      return;
    }

    let active = true;
    setResolvedSrc(null);
    void fetchProtectedImageBlobUrl(src).then((blobUrl) => {
      if (!active) return;
      if (blobUrl) {
        setResolvedSrc(blobUrl);
      } else {
        setFailed(true);
      }
    });

    return () => {
      active = false;
    };
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-surface-low to-surface-high text-on-surface-variant p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Package className="w-7 h-7 text-cobalt mb-1.5" />
        <span className="text-xs font-medium text-navy-ink line-clamp-2">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  if (!resolvedSrc) {
    return (
      <div
        className={`bg-surface-low animate-pulse ${className}`}
        role="img"
        aria-label={alt}
      />
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
