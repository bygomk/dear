import React, { useEffect, useState } from 'react';
import type { AppTheme } from '../types';
import {
  computeSquareCropRect,
  getProfileInitial,
  isValidAvatarUrl,
  MAX_AVATAR_URL_CHARS,
  sanitizeAvatarUrl,
} from '../utils/typewriter';

interface ProfileAvatarProps {
  avatarUrl?: string;
  displayName: string;
  handle?: string;
  size?: 'sm' | 'md' | 'lg';
  theme?: AppTheme;
}

export const ProfileAvatar: React.FC<ProfileAvatarProps> = ({
  avatarUrl,
  displayName,
  handle,
  size = 'md',
  theme = 'classic',
}) => {
  const safeUrl = sanitizeAvatarUrl(avatarUrl);
  const [imgFailed, setImgFailed] = useState(false);
  const initial = getProfileInitial(displayName, handle);

  useEffect(() => {
    setImgFailed(false);
  }, [safeUrl]);

  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
        ? 'w-12 h-12 text-base'
        : 'w-9 h-9 text-sm';

  const avatarThemeClass =
    theme === 'farah-pink-world'
      ? 'border-white/45 bg-white/20 text-[#fff6f9]'
      : 'border-[#d7b679]/35 bg-[#d7b679]/15 text-[#d7b679]';

  return (
    <span
      data-testid="profile-avatar"
      className={`${dims} rounded-full border ${avatarThemeClass} flex items-center justify-center shrink-0 overflow-hidden select-none`}
    >
      {safeUrl && !imgFailed ? (
        <img
          src={safeUrl}
          alt={displayName || handle || 'Profile'}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className="font-semibold leading-none">{initial}</span>
      )}
    </span>
  );
};

export async function processAvatarImageFile(file: File): Promise<string> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('INVALID_IMAGE_FILE');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('IMAGE_DECODE_FAILED');
    }

    const crop = computeSquareCropRect(srcW, srcH);
    const canvas = document.createElement('canvas');
    const targetSize = 160;
    canvas.width = targetSize;
    canvas.height = targetSize;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('CANVAS_UNAVAILABLE');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      img,
      crop.sx,
      crop.sy,
      crop.size,
      crop.size,
      0,
      0,
      targetSize,
      targetSize
    );

    const qualities = [0.84, 0.7, 0.56, 0.42];
    for (const mime of ['image/webp', 'image/jpeg'] as const) {
      for (const q of qualities) {
        const dataUrl = canvas.toDataURL(mime, q);
        if (
          dataUrl.startsWith(`data:${mime};base64,`) &&
          dataUrl.length <= MAX_AVATAR_URL_CHARS &&
          isValidAvatarUrl(dataUrl)
        ) {
          return dataUrl;
        }
      }
    }

    throw new Error('IMAGE_TOO_LARGE');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
