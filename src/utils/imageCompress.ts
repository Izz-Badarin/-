export function isSvgFallbackImage(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return true;
  const trimmed = url.trim().toLowerCase();
  if (!trimmed) return true;
  return trimmed.startsWith('data:image/svg+xml');
}

export function isSafeImageUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/assets/') || trimmed.startsWith('/src/assets/')) return true;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    return true;
  }
  if (
    lower.startsWith('data:image/jpeg;') ||
    lower.startsWith('data:image/jpg;') ||
    lower.startsWith('data:image/png;') ||
    lower.startsWith('data:image/webp;') ||
    lower.startsWith('data:image/gif;') ||
    lower.startsWith('data:image/svg+xml;')
  ) {
    return true;
  }
  return false;
}

export function sanitizeImageUrl(url?: string | null, maxChars = 140_000): string {
  if (!isSafeImageUrl(url)) return '';
  return String(url).trim().slice(0, maxChars);
}

export async function compressImageDataUrlToMaxLength(
  src: string,
  initialMaxDim = 560,
  maxChars = 85_000
): Promise<string> {
  if (!src.startsWith('data:image/')) {
    return sanitizeImageUrl(src, maxChars);
  }
  if (src.startsWith('data:image/svg+xml')) {
    return src.slice(0, maxChars);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(src.slice(0, maxChars));
    img.onload = () => {
      const dims = [initialMaxDim, Math.round(initialMaxDim * 0.75), 360, 240];
      const qualities = [0.84, 0.7, 0.56, 0.42];
      let best = src;

      for (const dim of dims) {
        const scale = Math.min(1, dim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(best.slice(0, maxChars));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);

        for (const q of qualities) {
          const webp = canvas.toDataURL('image/webp', q);
          if (webp.length < best.length) best = webp;
          if (webp.length <= maxChars) {
            resolve(webp);
            return;
          }
          const jpeg = canvas.toDataURL('image/jpeg', q);
          if (jpeg.length < best.length) best = jpeg;
          if (jpeg.length <= maxChars) {
            resolve(jpeg);
            return;
          }
        }
      }
      resolve(best.slice(0, maxChars));
    };
    img.src = src;
  });
}

export async function compressImageFileToDataUrl(
  file: File,
  maxDim = 640,
  maxChars = 110_000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.onload = () => {
      const src = String(reader.result || '');
      if (!src.startsWith('data:image/')) {
        reject(new Error('الملف المختار ليس صورة صالحة.'));
        return;
      }
      void compressImageDataUrlToMaxLength(src, maxDim, maxChars).then(resolve);
    };
    reader.readAsDataURL(file);
  });
}

export async function processImageWithThumbnail(
  input: File | string,
  maxDim = 600,
  maxChars = 85_000
): Promise<{ imageUrl: string; thumbnailUrl: string }> {
  const dataUrl =
    typeof input === 'string'
      ? await compressImageDataUrlToMaxLength(input, maxDim, maxChars)
      : await compressImageFileToDataUrl(input, maxDim, maxChars);

  if (dataUrl.startsWith('data:image/') && !dataUrl.startsWith('data:image/svg+xml')) {
    const thumbnailUrl = await compressImageDataUrlToMaxLength(dataUrl, 200, 18_000);
    return { imageUrl: dataUrl, thumbnailUrl };
  }

  return { imageUrl: dataUrl, thumbnailUrl: dataUrl };
}
