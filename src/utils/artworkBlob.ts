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

/**
 * Resolves a single protected `/api/...` artwork URL via authenticated fetch
 * into a local ObjectURL so <img> and <iframe> elements can display Cloud SQL
 * label artwork without placing auth tokens in query parameters.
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
    const controller = new AbortController();

    setLoading(true);
    setFailed(false);
    setResolvedUrl(null);

    optionalAuthFetch(url, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setResolvedUrl(objectUrl);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
        setFailed(true);
        setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [url, authKey]);

  return { resolvedUrl, loading, failed };
}

/**
 * Resolves an array of multi-panel artwork descriptors so both inline preview
 * and the zoomed Lightbox modal can display Cloud SQL images/PDFs seamlessly.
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
    const controller = new AbortController();
    const createdUrls: string[] = [];

    setResolved(
      panels.map((p) => ({
        ...p,
        resolvedSrc: p.src.startsWith('/api/') ? null : p.src,
        loading: p.src.startsWith('/api/'),
        failed: false,
      }))
    );

    panels.forEach((panel, index) => {
      if (!panel.src.startsWith('/api/')) return;

      optionalAuthFetch(panel.src, { signal: controller.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.blob();
        })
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
        .catch((err) => {
          if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
          setResolved((prev) =>
            prev.map((item, i) =>
              i === index ? { ...item, resolvedSrc: null, loading: false, failed: true } : item
            )
          );
        });
    });

    return () => {
      cancelled = true;
      controller.abort();
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, authKey]);

  return resolved;
}
