export function formatInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'FL'
  );
}

export function getDefaultAvatarUrl(seed: string): string {
  return `/api/profiles/avatar/${encodeURIComponent(seed || 'verifylog')}`;
}

export function getDefaultCoverUrl(seed: string): string {
  return `/api/profiles/cover/${encodeURIComponent(seed || 'verifylog')}`;
}

async function resizeImageFileToDataUrl(
  file: File,
  targetWidth: number,
  targetHeight: number,
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (PNG, JPG, or WebP).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image file must be 5 MB or smaller.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas image processing is unavailable in this browser.');
    }

    const targetRatio = targetWidth / targetHeight;
    const sourceRatio = img.width / img.height;
    let sx = 0;
    let sy = 0;
    let sWidth = img.width;
    let sHeight = img.height;

    if (sourceRatio > targetRatio) {
      sWidth = img.height * targetRatio;
      sx = (img.width - sWidth) / 2;
    } else {
      sHeight = img.width / targetRatio;
      sy = (img.height - sHeight) / 2;
    }

    ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, targetWidth, targetHeight);
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Resizes an uploaded profile photo to a square JPEG data URL (256x256).
 */
export async function readAvatarFileAsDataUrl(file: File): Promise<string> {
  return resizeImageFileToDataUrl(file, 256, 256);
}

/**
 * Resizes an uploaded profile background image to a wide 3:1 JPEG data URL (960x320).
 */
export async function readCoverFileAsDataUrl(file: File): Promise<string> {
  return resizeImageFileToDataUrl(file, 960, 320);
}
