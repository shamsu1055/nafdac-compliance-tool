import { useEffect, useState } from 'react';

const PDF_PREVIEW_CACHE = new Map<string, string>();
const MAX_PDF_CACHE_ENTRIES = 16;

let workerConfigured = false;

async function getPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  if (!workerConfigured && typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
    workerConfigured = true;
  }
  return pdfjs;
}

async function renderPdfPageToCanvas(
  pdf: { getPage: (n: number) => Promise<any> },
  pageNumber: number,
  maxDimension = 2000
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const longestSide = Math.max(baseViewport.width, baseViewport.height, 1);
  const scale = Math.min(2.5, Math.max(1.25, maxDimension / longestSide));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  return canvas;
}

/**
 * Renders up to `maxPages` pages of an uploaded PDF label dieline into crisp
 * JPEG File objects so thumbnails, 300% zoom, rotation, Before/After diffs,
 * and AI box_2d pinpoint highlights work identically on PDF proofs.
 * Falls back gracefully to returning the original PDF file if rendering fails.
 */
export async function renderPdfFileToImages(file: File, maxPages = 4): Promise<File[]> {
  if (file.type !== 'application/pdf') return [file];

  try {
    const pdfjs = await getPdfJs();
    const buffer = await file.arrayBuffer();
    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;

    const totalToRender = Math.min(Math.max(1, pdf.numPages), Math.max(1, maxPages));
    const baseName = file.name.replace(/\.pdf$/i, '') || 'label-proof';
    const outputFiles: File[] = [];

    for (let pageNum = 1; pageNum <= totalToRender; pageNum++) {
      const canvas = await renderPdfPageToCanvas(pdf, pageNum, 2000);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.91)
      );
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) continue;

      const suffix = totalToRender > 1 ? `-p${pageNum}` : '';
      outputFiles.push(
        new File([blob], `${baseName}${suffix}.jpg`, {
          type: 'image/jpeg',
          lastModified: file.lastModified,
        })
      );
    }

    await loadingTask.destroy();
    return outputFiles.length > 0 ? outputFiles : [file];
  } catch (err) {
    console.warn('PDF visual rasterization fell back to raw PDF:', err);
    return [file];
  }
}

/**
 * Renders page 1 of a previously stored PDF URL (e.g., blob: URL) into a cached
 * JPEG data URL for visual preview, zoom, and pinpoint overlays.
 */
export async function renderPdfUrlToImage(url: string): Promise<string | null> {
  if (!url) return null;
  const cached = PDF_PREVIEW_CACHE.get(url);
  if (cached) return cached;

  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    const pdfjs = await getPdfJs();
    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const canvas = await renderPdfPageToCanvas(pdf, 1, 2000);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    canvas.width = 0;
    canvas.height = 0;
    await loadingTask.destroy();

    if (PDF_PREVIEW_CACHE.size >= MAX_PDF_CACHE_ENTRIES) {
      const oldestKey = PDF_PREVIEW_CACHE.keys().next().value;
      if (oldestKey) PDF_PREVIEW_CACHE.delete(oldestKey);
    }
    PDF_PREVIEW_CACHE.set(url, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

/**
 * React hook that converts a legacy raw PDF artwork URL into a crisp visual
 * preview image on demand. Non-PDF URLs pass through untouched.
 */
export function usePdfPreviewImage(
  url: string | null,
  mimeType: string
): { resolvedImageUrl: string | null; isPdfRendering: boolean; isRenderedPdf: boolean } {
  const isPdf = Boolean(url) && mimeType === 'application/pdf';
  const [renderedUrl, setRenderedUrl] = useState<string | null>(() =>
    isPdf && url ? PDF_PREVIEW_CACHE.get(url) ?? null : null
  );
  const [isPdfRendering, setIsPdfRendering] = useState<boolean>(
    () => isPdf && !(url && PDF_PREVIEW_CACHE.has(url))
  );

  useEffect(() => {
    if (!isPdf || !url) {
      setRenderedUrl(null);
      setIsPdfRendering(false);
      return;
    }

    const existing = PDF_PREVIEW_CACHE.get(url);
    if (existing) {
      setRenderedUrl(existing);
      setIsPdfRendering(false);
      return;
    }

    let cancelled = false;
    setIsPdfRendering(true);

    renderPdfUrlToImage(url)
      .then((img) => {
        if (!cancelled) {
          setRenderedUrl(img);
          setIsPdfRendering(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRenderedUrl(null);
          setIsPdfRendering(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isPdf, url]);

  if (!isPdf) {
    return { resolvedImageUrl: url, isPdfRendering: false, isRenderedPdf: false };
  }

  return {
    resolvedImageUrl: renderedUrl,
    isPdfRendering,
    isRenderedPdf: Boolean(renderedUrl),
  };
}

/**
 * Extracts image or PDF files from a browser ClipboardEvent (Ctrl+V / Cmd+V),
 * ignoring events while the user is focused inside a text input/textarea.
 */
export function extractClipboardMediaFiles(e: ClipboardEvent): File[] {
  const target = e.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable)
  ) {
    return [];
  }

  const dt = e.clipboardData;
  if (!dt) return [];

  const found: File[] = [];
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(11, 19);

  if (dt.items && dt.items.length > 0) {
    let idx = 1;
    for (const item of Array.from(dt.items)) {
      if (item.kind !== 'file') continue;
      const rawFile = item.getAsFile();
      if (!rawFile) continue;
      if (
        rawFile.type.startsWith('image/') ||
        rawFile.type === 'application/pdf'
      ) {
        const ext =
          rawFile.type === 'application/pdf'
            ? 'pdf'
            : rawFile.type === 'image/jpeg'
            ? 'jpg'
            : rawFile.type === 'image/webp'
            ? 'webp'
            : 'png';
        const needsName = !rawFile.name || /^image\.(png|jpe?g|webp)$/i.test(rawFile.name);
        const namedFile = needsName
          ? new File([rawFile], `pasted-label-${stamp}-${idx}.${ext}`, {
              type: rawFile.type || 'image/png',
              lastModified: Date.now(),
            })
          : rawFile;
        found.push(namedFile);
        idx++;
      }
    }
  } else if (dt.files && dt.files.length > 0) {
    for (const file of Array.from(dt.files)) {
      if (file.type.startsWith('image/') || file.type === 'application/pdf') {
        found.push(file);
      }
    }
  }

  return found;
}
