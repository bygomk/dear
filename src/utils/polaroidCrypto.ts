import {
  computeContainedDimensions,
  MAX_PHOTO_BYTES,
  MAX_PHOTO_CIPHERTEXT_CHARS,
  MAX_PHOTO_DIMENSION,
} from './typewriter';

export interface ProcessedPolaroidImage {
  bytes: Uint8Array;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  previewUrl: string;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function canvasToEncodedBytes(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): Promise<Uint8Array | null> {
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((result) => resolve(result), mimeType, quality);
  });
  if (!blob || blob.type !== mimeType) {
    return null;
  }
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Draws the user-selected image onto an HTML canvas (which automatically applies
 * EXIF orientation and strips ALL EXIF/GPS/camera metadata) and compresses it
 * cleanly within Firestore's encrypted payload budget while preserving sharpness.
 */
export async function processPolaroidImageFile(file: File): Promise<ProcessedPolaroidImage> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('INVALID_IMAGE_FILE');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = window.setTimeout(() => reject(new Error('IMAGE_DECODE_TIMEOUT')), 15000);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('IMAGE_DECODE_FAILED'));
      };
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('IMAGE_DECODE_FAILED');
    }

    const passes: Array<{ maxDim: number; webpQ: number[]; jpegQ: number[] }> = [
      {
        maxDim: MAX_PHOTO_DIMENSION,
        webpQ: [0.84, 0.74, 0.62, 0.5],
        jpegQ: [0.82, 0.7, 0.58, 0.46],
      },
      {
        maxDim: 780,
        webpQ: [0.76, 0.62, 0.48],
        jpegQ: [0.74, 0.6, 0.46],
      },
    ];

    for (const pass of passes) {
      const { width, height } = computeContainedDimensions(srcW, srcH, pass.maxDim);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('CANVAS_UNAVAILABLE');
      }

      // Warm paper base under transparent PNGs so Polaroids never show black cutouts
      ctx.fillStyle = '#f8f5ef';
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);

      for (const q of pass.webpQ) {
        const bytes = await canvasToEncodedBytes(canvas, 'image/webp', q);
        if (bytes && bytes.byteLength <= MAX_PHOTO_BYTES) {
          const previewUrl = URL.createObjectURL(new Blob([toExactArrayBuffer(bytes)], { type: 'image/webp' }));
          return { bytes, mimeType: 'image/webp', width, height, previewUrl };
        }
      }

      for (const q of pass.jpegQ) {
        const bytes = await canvasToEncodedBytes(canvas, 'image/jpeg', q);
        if (bytes && bytes.byteLength <= MAX_PHOTO_BYTES) {
          const previewUrl = URL.createObjectURL(new Blob([toExactArrayBuffer(bytes)], { type: 'image/jpeg' }));
          return { bytes, mimeType: 'image/jpeg', width, height, previewUrl };
        }
      }
    }

    throw new Error('IMAGE_TOO_LARGE');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function generateRoomMediaKeyB64(): string {
  const raw = new Uint8Array(32);
  crypto.getRandomValues(raw);
  return uint8ToBase64(raw);
}

export async function importRoomMediaKey(keyB64: string): Promise<CryptoKey> {
  const raw = base64ToUint8(keyB64);
  if (raw.byteLength !== 32) {
    throw new Error('INVALID_MEDIA_KEY');
  }
  return crypto.subtle.importKey(
    'raw',
    toExactArrayBuffer(raw),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptPolaroidBytes(
  key: CryptoKey,
  plainBytes: Uint8Array
): Promise<{ ivB64: string; ciphertextB64: string }> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
    key,
    toExactArrayBuffer(plainBytes)
  );
  const ciphertextB64 = uint8ToBase64(new Uint8Array(encryptedBuf));
  if (ciphertextB64.length > MAX_PHOTO_CIPHERTEXT_CHARS) {
    throw new Error('ENCRYPTED_PHOTO_TOO_LARGE');
  }
  return {
    ivB64: uint8ToBase64(iv),
    ciphertextB64,
  };
}

export async function decryptPolaroidBytes(
  key: CryptoKey,
  ivB64: string,
  ciphertextB64: string
): Promise<Uint8Array> {
  const iv = base64ToUint8(ivB64);
  const cipherBytes = base64ToUint8(ciphertextB64);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
    key,
    toExactArrayBuffer(cipherBytes)
  );
  return new Uint8Array(plainBuf);
}
