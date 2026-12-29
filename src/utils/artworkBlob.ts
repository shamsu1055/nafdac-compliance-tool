import { useEffect, useState } from 'react';
import { optionalAuthFetch } from '../firebase.ts';

export interface ArtworkPanelSource {
  src: string;
  mimeType: string;
  label: string;
}

export interface ResolvedArtworkPanel extends ArtworkPanelSource {
  resolvedSrc: string | null;
  loading: boolean;
  failed: boolean;
}

/* --- In-memory LRU Blob cache scoped by authKey + URL --- */
const MAX_CACHE_ENTRIES = 48;
const artworkBlobCache = new Map<string, Blob>();
const inFlightFetches = new Map<string, Promise<Blob>>();

function makeCacheKey(url: string, authKey?: string | null): string {
  return `${authKey || 'anon'}::${url}`;
}

function getCachedBlob(key: string): Blob | undefined {
  const hit = artworkBlobCache.get(key);
  if (!hit) return undefined;
  // Refresh LRU recency
  artworkBlobCache.delete(key);
  artworkBlobCache.set(key, hit);
  return hit;
}

function setCachedBlob(key: string, blob: Blob): void {
  if (artworkBlobCache.has(key)) {
    artworkBlobCache.delete(key);
  } else if (artworkBlobCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = artworkBlobCache.keys().next().value;
    if (oldestKey !== undefined) {
      artworkBlobCache.delete(oldestKey);
    }
  }
  artworkBlobCache.set(key, blob);
}

/**
 * Evicts cached blobs for a specific analysis (or all entries if omitted),
 * e.g. after deleting a dossier or uploading new resubmission artwork.
 */
export function invalidateArtworkCache(analysisId?: string): void {
  if (!analysisId) {
    artworkBlobCache.clear();
    return;
  }
  const needle = `/api/analyses/${encodeURIComponent(analysisId)}/`;
  const rawNeedle = `/api/analyses/${analysisId}/`;
  for (const key of Array.from(artworkBlobCache.keys())) {
    if (key.includes(needle) || key.includes(rawNeedle)) {
      artworkBlobCache.delete(key);
    }
  }
}

async function fetchArtworkBlobCached(url: string, authKey?: string | null): Promise<Blob> {
  const key = makeCacheKey(url, authKey);
  const cached = getCachedBlob(key);
  if (cached) return cached;

  const existing = inFlightFetches.get(key);
  if (existing) return existing;

  const promise = optionalAuthFetch(url)
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const blob = await res.blob();
      setCachedBlob(key, blob);
      return blob;
    })
    .finally(() => {
      inFlightFetches.delete(key);
    });

  inFlightFetches.set(key, promise);
  return promise;
}

/**
 * Resolves a single protected `/api/...` artwork URL via authenticated fetch
 * (backed by an in-memory LRU Blob cache) into a local ObjectURL so <img> and
 * <iframe> elements can display Cloud SQL label artwork instantaneously on revisit.
 */
export function useAuthenticatedAssetUrl(
  url: string | null,
  authKey?: string | null
): { resolvedUrl: string | null; loading: boolean; failed: boolean } {
  const isApiUrl = Boolean(url && url.startsWith('/api/'));
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() =>
    url && !isApiUrl ? url : null
  );
  const [loading, setLoading] = useState<boolean>(isApiUrl);
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    if (!url) {
      setResolvedUrl(null);
      setLoading(false);
      setFailed(false);
      return;
    }

    if (!url.startsWith('/api/')) {
      setResolvedUrl(url);
      setLoading(false);
      setFailed(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    const cacheKey = makeCacheKey(url, authKey);
    const cachedBlob = getCachedBlob(cacheKey);
    if (cachedBlob) {
      objectUrl = URL.createObjectURL(cachedBlob);
      setResolvedUrl(objectUrl);
      setLoading(false);
      setFailed(false);
      return () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }

    setLoading(true);
    setFailed(false);
    setResolvedUrl(null);

    fetchArtworkBlobCached(url, authKey)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setResolvedUrl(objectUrl);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(true);
        setLoading(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [url, authKey]);

  return { resolvedUrl, loading, failed };
}

/**
 * Resolves an array of multi-panel artwork descriptors via the shared LRU Blob
 * cache so Results, Lightbox, Advisory Annex, and Resubmission Diff switch
 * without re-downloading artwork bytes.
 */
export function useAuthenticatedArtworkPanels(
  panels: ArtworkPanelSource[],
  authKey?: string | null
): ResolvedArtworkPanel[] {
  const [resolved, setResolved] = useState<ResolvedArtworkPanel[]>(() =>
    panels.map((p) => ({
      ...p,
      resolvedSrc: p.src.startsWith('/api/') ? null : p.src,
      loading: p.src.startsWith('/api/'),
      failed: false,
    }))
  );

  const signature = panels.map((p) => `${p.src}|${p.mimeType}|${p.label}`).join(';;');

  useEffect(() => {
    if (panels.length === 0) {
      setResolved([]);
      return;
    }

    let cancelled = false;
    const createdUrls: string[] = [];

    // Synchronously hydrate any panels already in the LRU cache
    const initial: ResolvedArtworkPanel[] = panels.map((p) => {
      if (!p.src.startsWith('/api/')) {
        return { ...p, resolvedSrc: p.src, loading: false, failed: false };
      }
      const cached = getCachedBlob(makeCacheKey(p.src, authKey));
      if (cached) {
        const objUrl = URL.createObjectURL(cached);
        createdUrls.push(objUrl);
        return { ...p, resolvedSrc: objUrl, loading: false, failed: false };
      }
      return { ...p, resolvedSrc: null, loading: true, failed: false };
    });

    setResolved(initial);

    panels.forEach((panel, index) => {
      if (!panel.src.startsWith('/api/')) return;
      if (initial[index]?.resolvedSrc) return;

      fetchArtworkBlobCached(panel.src, authKey)
        .then((blob) => {
          if (cancelled) return;
          const objUrl = URL.createObjectURL(blob);
          createdUrls.push(objUrl);
          setResolved((prev) =>
            prev.map((item, i) =>
              i === index
                ? { ...item, resolvedSrc: objUrl, loading: false, failed: false }
                : item
            )
          );
        })
        .catch(() => {
          if (cancelled) return;
          setResolved((prev) =>
            prev.map((item, i) =>
              i === index ? { ...item, resolvedSrc: null, loading: false, failed: true } : item
            )
          );
        });
    });

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, authKey]);

  return resolved;
}
