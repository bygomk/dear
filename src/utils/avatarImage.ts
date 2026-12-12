const MAX_AVATAR_DATA_URL_LENGTH = 28000;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('INVALID_IMAGE'));
    img.src = src;
  });
}

/**
 * Center-crops and compresses a user-selected image into a lightweight
 * square JPEG data URL (< 28 KB) suitable for Firestore storage.
 */
export async function compressProfileImage(file: File): Promise<string> {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('INVALID_IMAGE');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      throw new Error('INVALID_IMAGE');
    }

    const side = Math.min(width, height);
    const sx = Math.floor((width - side) / 2);
    const sy = Math.floor((height - side) / 2);

    const attempts: ReadonlyArray<{ size: number; quality: number }> = [
      { size: 160, quality: 0.8 },
      { size: 160, quality: 0.65 },
      { size: 128, quality: 0.6 },
      { size: 96, quality: 0.55 },
    ];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('INVALID_IMAGE');
    }

    for (const attempt of attempts) {
      canvas.width = attempt.size;
      canvas.height = attempt.size;
      ctx.clearRect(0, 0, attempt.size, attempt.size);
      // Fill warm dark base in case source image has alpha transparency
      ctx.fillStyle = '#1b1815';
      ctx.fillRect(0, 0, attempt.size, attempt.size);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, attempt.size, attempt.size);
      const dataUrl = canvas.toDataURL('image/jpeg', attempt.quality);
      if (dataUrl.length <= MAX_AVATAR_DATA_URL_LENGTH) {
        return dataUrl;
      }
    }

    throw new Error('INVALID_IMAGE');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
