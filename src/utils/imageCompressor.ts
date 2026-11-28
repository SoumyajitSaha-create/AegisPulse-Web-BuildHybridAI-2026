/**
 * Compress an uploaded image File, Blob, or video frame onto an HTML Canvas
 * to a maximum dimension of 1024px as JPEG, returning raw base64 (without data URI prefix)
 * plus a preview data URL for safe rendering.
 */
export async function compressImageToJpegBase64(
  source: File | Blob | HTMLVideoElement,
  maxDimension = 1024,
  quality = 0.85
): Promise<{ base64: string; dataUrl: string; width: number; height: number; sizeKb: number }> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas for image compression.');
  }

  let naturalWidth = 0;
  let naturalHeight = 0;
  let drawSource: CanvasImageSource;
  let objectUrlToRevoke: string | null = null;

  if (source instanceof HTMLVideoElement) {
    naturalWidth = source.videoWidth || 640;
    naturalHeight = source.videoHeight || 480;
    drawSource = source;
  } else {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const imageEl = new Image();
      const url = URL.createObjectURL(source);
      objectUrlToRevoke = url;
      imageEl.onload = () => resolve(imageEl);
      imageEl.onerror = () => reject(new Error('Failed to decode selected image file.'));
      imageEl.src = url;
    });
    naturalWidth = img.naturalWidth || img.width;
    naturalHeight = img.naturalHeight || img.height;
    drawSource = img;
  }

  try {
    const scale = Math.min(1, maxDimension / Math.max(naturalWidth, naturalHeight));
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));

    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#0D1117';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(drawSource, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
    const sizeKb = Math.round((base64.length * 3) / 4 / 1024);

    return { base64, dataUrl, width, height, sizeKb };
  } finally {
    if (objectUrlToRevoke) {
      URL.revokeObjectURL(objectUrlToRevoke);
    }
  }
}
