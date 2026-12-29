const STANDARD_MAX_DIMENSION = 2200;
const WIDE_DIELINE_MAX_DIMENSION = 2800;
const WIDE_ASPECT_THRESHOLD = 1.8;
const COMPRESS_SIZE_THRESHOLD = 1.2 * 1024 * 1024; // Only compress images larger than 1.2 MB

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(resolve, mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Optimizes oversized phone photographs and wrap dielines client-side before upload
 * so fine INCI and regulatory text stays crisp while minimizing bandwidth.
 * - Uses 2800px cap for wide/tall wrap dielines (aspect >= 1.8:1), 2200px otherwise.
 * - Prefers WebP at 0.90 quality when supported by the browser, falling back to JPEG 0.90.
 * - PDFs and already-compact images are returned untouched.
 */
export async function optimizeLabelFile(file: File): Promise<File> {
  if (file.type === 'application/pdf' || !file.type.startsWith('image/')) {
    return file;
  }

  // Skip small files that are already lightweight
  if (file.size <= COMPRESS_SIZE_THRESHOLD) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    const aspect = width > 0 && height > 0 ? Math.max(width / height, height / width) : 1;
    const maxDim =
      aspect >= WIDE_ASPECT_THRESHOLD ? WIDE_DIELINE_MAX_DIMENSION : STANDARD_MAX_DIMENSION;
    const scale = Math.min(1, maxDim / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    bitmap.close();

    // Prefer WebP for sharper small packaging text at smaller byte sizes; fallback to JPEG
    let encoded = await canvasToBlob(canvas, 'image/webp', 0.9);
    let outMime = 'image/webp';
    let outExt = '.webp';

    if (!encoded || encoded.type !== 'image/webp') {
      encoded = await canvasToBlob(canvas, 'image/jpeg', 0.9);
      outMime = 'image/jpeg';
      outExt = '.jpg';
    }

    if (!encoded || encoded.size >= file.size) {
      return file;
    }

    const nextName = file.name.replace(/\.(png|webp|jpeg|jpg)$/i, '') + outExt;
    return new File([encoded], nextName, { type: outMime, lastModified: file.lastModified });
  } catch {
    return file;
  }
}
