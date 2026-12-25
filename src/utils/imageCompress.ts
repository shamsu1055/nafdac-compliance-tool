const MAX_DIMENSION = 2200;
const COMPRESS_SIZE_THRESHOLD = 1.4 * 1024 * 1024; // Only compress images larger than 1.4 MB

/**
 * Optimizes oversized phone photographs client-side before upload so label
 * text stays crisp while reducing bandwidth on mobile/office networks.
 * PDFs and already-compact images are returned untouched.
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
    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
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

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.88)
    );
    if (!blob || blob.size >= file.size) {
      return file;
    }

    const nextName = file.name.replace(/\.(png|webp|jpeg|jpg)$/i, '') + '.jpg';
    return new File([blob], nextName, { type: 'image/jpeg', lastModified: file.lastModified });
  } catch {
    return file;
  }
}
