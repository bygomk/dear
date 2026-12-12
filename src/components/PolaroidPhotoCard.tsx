import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, RefreshCw, RotateCcw, Smartphone, X } from 'lucide-react';
import type {
  AppLanguage,
  AppTheme,
  MessagePhotoRef,
  PaperStock,
  PhotoRevealMode,
} from '../types';
import { COPY } from '../utils/i18n';
import { soundEngine } from '../utils/soundEngine';
import {
  advanceShakeProgress,
  DEVELOPED_PHOTOS_STORAGE_KEY,
  markPhotoDeveloped,
  parseDevelopedPhotoIds,
} from '../utils/typewriter';

interface PolaroidPhotoCardProps {
  roomCode: string;
  photo: MessagePhotoRef;
  caption?: string;
  inkHex: string;
  paper: PaperStock;
  theme: AppTheme;
  language: AppLanguage;
  revealMode: PhotoRevealMode;
  soundEnabled: boolean;
  seed: number;
  isMine: boolean;
  onLoadPhoto: (roomCode: string, mediaId: string) => Promise<string>;
}

function readIsDeveloped(mediaId: string): boolean {
  try {
    const raw = localStorage.getItem(DEVELOPED_PHOTOS_STORAGE_KEY);
    return parseDevelopedPhotoIds(raw).includes(mediaId);
  } catch {
    return false;
  }
}

function persistDeveloped(mediaId: string) {
  try {
    const current = parseDevelopedPhotoIds(localStorage.getItem(DEVELOPED_PHOTOS_STORAGE_KEY));
    const next = markPhotoDeveloped(current, mediaId);
    localStorage.setItem(DEVELOPED_PHOTOS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

type MotionPermissionFn = () => Promise<'granted' | 'denied'>;

function getMotionRequestPermission(): MotionPermissionFn | null {
  if (typeof window === 'undefined' || typeof DeviceMotionEvent === 'undefined') return null;
  const candidate = (
    DeviceMotionEvent as unknown as { requestPermission?: MotionPermissionFn }
  ).requestPermission;
  return typeof candidate === 'function' ? candidate.bind(DeviceMotionEvent) : null;
}

function getOrientationRequestPermission(): MotionPermissionFn | null {
  if (typeof window === 'undefined' || typeof DeviceOrientationEvent === 'undefined') return null;
  const candidate = (
    DeviceOrientationEvent as unknown as { requestPermission?: MotionPermissionFn }
  ).requestPermission;
  return typeof candidate === 'function' ? candidate.bind(DeviceOrientationEvent) : null;
}

let sharedMotionGranted = false;
let motionPromptPromise: Promise<boolean> | null = null;
const MOTION_GRANTED_EVENT = 'dear:polaroid-motion-granted';

export async function requestPolaroidMotionPermission(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const reqMotion = getMotionRequestPermission();
  const reqOrient = getOrientationRequestPermission();
  if (!reqMotion && !reqOrient) {
    sharedMotionGranted = true;
    return true;
  }
  if (sharedMotionGranted) return true;
  if (motionPromptPromise) return motionPromptPromise;

  motionPromptPromise = (async () => {
    try {
      const results = await Promise.all([
        reqMotion ? reqMotion().catch(() => 'denied' as const) : Promise.resolve('granted' as const),
        reqOrient ? reqOrient().catch(() => 'granted' as const) : Promise.resolve('granted' as const),
      ]);
      if (results.includes('granted')) {
        sharedMotionGranted = true;
        window.dispatchEvent(new CustomEvent(MOTION_GRANTED_EVENT));
        return true;
      }
    } catch {
      // Ignore denied/unsupported errors and rely seamlessly on tap/rub
    }
    return false;
  })();

  return motionPromptPromise;
}

export const PolaroidPhotoCard: React.FC<PolaroidPhotoCardProps> = ({
  roomCode,
  photo,
  caption,
  inkHex,
  paper,
  theme,
  language,
  revealMode,
  soundEnabled,
  seed,
  isMine,
  onLoadPhoto,
}) => {
  const t = COPY[language];
  const isPink = theme === 'farah-pink-world';
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [developed, setDeveloped] = useState<boolean>(() => readIsDeveloped(photo.mediaId));
  const [shakeProgress, setShakeProgress] = useState<number>(() =>
    readIsDeveloped(photo.mediaId) ? 1 : 0
  );
  const [printProgress, setPrintProgress] = useState<number>(() =>
    readIsDeveloped(photo.mediaId) ? 1 : 0
  );
  const [motionListening, setMotionListening] = useState<boolean>(() => {
    return (
      typeof window !== 'undefined' &&
      ('DeviceMotionEvent' in window || 'DeviceOrientationEvent' in window) &&
      (!getMotionRequestPermission() || sharedMotionGranted)
    );
  });
  const [isShakingBump, setIsShakingBump] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const prevRevealModeRef = useRef<PhotoRevealMode>(revealMode);

  const isRubbingRef = useRef(false);
  const lastRubPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastAccelRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const lastOrientationRef = useRef<{ beta: number; gamma: number } | null>(null);
  const hasMotionReadingsRef = useRef(false);
  const lastSensorTriggerAtRef = useRef(0);
  const lastMilestoneRef = useRef<number>(0);
  const bumpTimerRef = useRef<number | null>(null);
  const printRafRef = useRef<number | null>(null);

  const loadDecrypted = useCallback(async () => {
    setLoadState('loading');
    try {
      const url = await onLoadPhoto(roomCode, photo.mediaId);
      setImgUrl(url);
      setLoadState('ready');
    } catch {
      setLoadState('error');
    }
  }, [onLoadPhoto, photo.mediaId, roomCode]);

  useEffect(() => {
    let active = true;
    setLoadState('loading');
    onLoadPhoto(roomCode, photo.mediaId)
      .then((url) => {
        if (!active) return;
        setImgUrl(url);
        setLoadState('ready');
      })
      .catch(() => {
        if (!active) return;
        setLoadState('error');
      });
    return () => {
      active = false;
    };
  }, [onLoadPhoto, photo.mediaId, roomCode]);

  // Sync persisted developed state when mediaId changes
  useEffect(() => {
    const already = readIsDeveloped(photo.mediaId);
    setDeveloped(already);
    setShakeProgress(already ? 1 : 0);
    setPrintProgress(already ? 1 : 0);
    lastMilestoneRef.current = already ? 4 : 0;
  }, [photo.mediaId]);

  // Listen for shared iOS DeviceMotion permission grants from Attach/Send button clicks
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onGranted = () => setMotionListening(true);
    window.addEventListener(MOTION_GRANTED_EVENT, onGranted);
    return () => window.removeEventListener(MOTION_GRANTED_EVENT, onGranted);
  }, []);

  // When user switches reveal mode in Settings, replay the new effect on screen so they can test it immediately
  useEffect(() => {
    if (prevRevealModeRef.current === revealMode) return;
    prevRevealModeRef.current = revealMode;
    lastMilestoneRef.current = 0;
    setDeveloped(false);
    setShakeProgress(0);
    setPrintProgress(0);
  }, [revealMode]);

  // Mark developed in localStorage when complete
  const markComplete = useCallback(() => {
    setDeveloped(true);
    persistDeveloped(photo.mediaId);
  }, [photo.mediaId]);

  // Trigger haptic/audio milestone feedback as Polaroid develops
  const triggerBumpFeedback = useCallback(
    (progress: number) => {
      const milestone = Math.floor(progress * 4);
      if (milestone > lastMilestoneRef.current) {
        lastMilestoneRef.current = milestone;
        if (soundEnabled) {
          soundEngine.playRulerTick();
        }
        try {
          navigator.vibrate?.(milestone >= 4 ? 12 : 5);
        } catch {
          // ignore vibration unsupported
        }
      }
      setIsShakingBump(true);
      if (bumpTimerRef.current !== null) {
        window.clearTimeout(bumpTimerRef.current);
      }
      bumpTimerRef.current = window.setTimeout(() => setIsShakingBump(false), 140);
    },
    [soundEnabled]
  );

  // Mode 2: Physical instant-printer roller extrusion out of an upper slot
  useEffect(() => {
    if (loadState !== 'ready' || !imgUrl || developed || revealMode !== 'print') return;

    setPrintProgress(0);
    const reduced = prefersReducedMotion();
    const durationMs = reduced ? 1200 : 2400;
    let startTs: number | null = null;
    let delayTimer: number | null = null;
    let lastSoundStep = 0;

    const startAnimation = () => {
      if (soundEnabled) {
        soundEngine.playRulerTick();
      }
      const step = (ts: number) => {
        if (startTs === null) startTs = ts;
        const elapsed = ts - startTs;
        const linear = Math.min(1, elapsed / durationMs);

        // Realistic instant-camera roller cadence: slight rhythmic stepper beats blended with smooth glide
        const beats = 16;
        const beatPos = linear * beats;
        const beatIdx = Math.floor(beatPos);
        const beatFrac = beatPos - beatIdx;
        const easedBeat = (beatIdx + (1 - Math.pow(1 - beatFrac, 2))) / beats;
        const progress = reduced ? linear : Math.min(1, easedBeat * 0.45 + linear * 0.55);

        setPrintProgress(progress);

        const soundTick = Math.floor(progress * 8);
        if (soundEnabled && soundTick > lastSoundStep && soundTick < 8) {
          lastSoundStep = soundTick;
          soundEngine.playRulerTick();
        }

        if (linear < 1) {
          printRafRef.current = window.requestAnimationFrame(step);
        } else {
          setPrintProgress(1);
          if (soundEnabled) {
            soundEngine.playRulerTick();
          }
          markComplete();
        }
      };
      printRafRef.current = window.requestAnimationFrame(step);
    };

    delayTimer = window.setTimeout(startAnimation, 180);

    return () => {
      if (delayTimer !== null) {
        window.clearTimeout(delayTimer);
      }
      if (printRafRef.current !== null) {
        window.cancelAnimationFrame(printRafRef.current);
        printRafRef.current = null;
      }
    };
  }, [developed, imgUrl, loadState, markComplete, revealMode, soundEnabled]);

  // Mode 1: Balanced DeviceMotion shake listener (~1.3-1.8s natural wrist shaking)
  useEffect(() => {
    if (
      loadState !== 'ready' ||
      !imgUrl ||
      developed ||
      revealMode !== 'shake' ||
      !motionListening ||
      typeof window === 'undefined'
    ) {
      return;
    }

    const applyShakeGain = (gain: number) => {
      if (gain <= 0) return;
      const now = performance.now();
      if (now - lastSensorTriggerAtRef.current < 75) return;
      lastSensorTriggerAtRef.current = now;

      setShakeProgress((cur) => {
        const next = advanceShakeProgress(cur, gain);
        if (next !== cur) {
          triggerBumpFeedback(next);
          if (next >= 1) {
            markComplete();
          }
        }
        return next;
      });
    };

    const handleDeviceMotion = (e: DeviceMotionEvent) => {
      const accel = e.acceleration ?? e.accelerationIncludingGravity;
      if (!accel) return;
      if (accel.x == null && accel.y == null && accel.z == null) return;
      hasMotionReadingsRef.current = true;
      const x = accel.x ?? 0;
      const y = accel.y ?? 0;
      const z = accel.z ?? 0;
      const prev = lastAccelRef.current;
      lastAccelRef.current = { x, y, z };
      if (!prev) return;

      const delta = Math.hypot(x - prev.x, y - prev.y, z - prev.z);
      if (delta < 2.15) return;

      applyShakeGain(Math.min(0.105, (delta - 1.75) * 0.013));
    };

    const handleDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (hasMotionReadingsRef.current) return;
      if (e.beta == null && e.gamma == null) return;
      const beta = e.beta ?? 0;
      const gamma = e.gamma ?? 0;
      const prev = lastOrientationRef.current;
      lastOrientationRef.current = { beta, gamma };
      if (!prev) return;

      const degDelta = Math.hypot(beta - prev.beta, gamma - prev.gamma);
      if (degDelta < 8) return;

      applyShakeGain(Math.min(0.085, (degDelta - 6.5) * 0.009));
    };

    window.addEventListener('devicemotion', handleDeviceMotion);
    window.addEventListener('deviceorientation', handleDeviceOrientation);
    return () => {
      window.removeEventListener('devicemotion', handleDeviceMotion);
      window.removeEventListener('deviceorientation', handleDeviceOrientation);
      lastAccelRef.current = null;
      lastOrientationRef.current = null;
      hasMotionReadingsRef.current = false;
    };
  }, [developed, imgUrl, loadState, markComplete, motionListening, revealMode, triggerBumpFeedback]);

  // Mode 1 passive ambient chemical development: drifts slowly on its own even without motion/taps
  useEffect(() => {
    if (
      loadState !== 'ready' ||
      !imgUrl ||
      developed ||
      revealMode !== 'shake' ||
      typeof window === 'undefined'
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setShakeProgress((cur) => {
        if (cur >= 1) return 1;
        return advanceShakeProgress(cur, 0.0105);
      });
    }, 140);

    return () => window.clearInterval(timer);
  }, [developed, imgUrl, loadState, revealMode]);

  useEffect(() => {
    if (!developed && revealMode === 'shake' && shakeProgress >= 1) {
      markComplete();
    }
  }, [developed, markComplete, revealMode, shakeProgress]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxOpen]);

  useEffect(() => {
    return () => {
      if (bumpTimerRef.current !== null) window.clearTimeout(bumpTimerRef.current);
      if (printRafRef.current !== null) window.cancelAnimationFrame(printRafRef.current);
    };
  }, []);

  const handleUndevelopedTap = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (loadState !== 'ready' || !imgUrl) return;
    if (developed) {
      setLightboxOpen(true);
      return;
    }
    if (revealMode === 'print') return;

    // Request iOS motion permission in parallel without blocking immediate tap progress
    if (!motionListening) {
      void requestPolaroidMotionPermission();
    }

    setShakeProgress((cur) => {
      const next = advanceShakeProgress(cur, 0.26);
      triggerBumpFeedback(next);
      if (next >= 1) {
        markComplete();
      }
      return next;
    });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (developed || revealMode !== 'shake' || loadState !== 'ready') return;
    isRubbingRef.current = true;
    lastRubPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isRubbingRef.current || developed || revealMode !== 'shake' || loadState !== 'ready') {
      return;
    }
    const prev = lastRubPosRef.current;
    lastRubPosRef.current = { x: e.clientX, y: e.clientY };
    if (!prev) return;
    const dist = Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
    if (dist < 6) return;

    const gain = Math.min(0.085, dist * 0.0036);
    setShakeProgress((cur) => {
      const next = advanceShakeProgress(cur, gain);
      if (next !== cur) {
        triggerBumpFeedback(next);
        if (next >= 1) {
          markComplete();
        }
      }
      return next;
    });
  };

  const stopRubbing = () => {
    isRubbingRef.current = false;
    lastRubPosRef.current = null;
  };

  const handleReplay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (loadState !== 'ready' || !imgUrl) return;
    lastMilestoneRef.current = 0;
    setDeveloped(false);
    if (revealMode === 'shake') {
      setShakeProgress(0);
    } else {
      setPrintProgress(0);
    }
  };

  const isPrintMode = revealMode === 'print';
  const effectiveProgress = developed
    ? 1
    : isPrintMode
      ? printProgress
      : shakeProgress;

  // Subtle deterministic paper Polaroid tilt
  const tiltDeg = seed % 2 === 0 ? (isMine ? -1.1 : 1.0) : isMine ? 0.9 : -1.0;

  const frameBg = isPink
    ? paper === 'cream'
      ? '#f3c6d4'
      : paper === 'obsidian'
        ? '#f5cdd9'
        : '#f7d3df'
    : paper === 'obsidian'
      ? '#ebe3d5'
      : '#f7f2e8';
  const frameBorder = isPink
    ? 'rgba(136, 56, 82, 0.34)'
    : paper === 'obsidian'
      ? 'rgba(255, 248, 232, 0.22)'
      : 'rgba(40, 32, 22, 0.16)';
  const frameText = isPink ? '#5c2235' : '#2a2219';

  const aspectRatio = `${photo.width} / ${photo.height}`;

  const isActivelyPrinting = isPrintMode && !developed && loadState === 'ready';
  const ejectOffsetPct = isActivelyPrinting ? (1 - effectiveProgress) * 100 : 0;

  return (
    <>
      <div className="relative mt-1 mb-1.5 w-[152px] sm:w-[178px] max-w-full">
        {/* Vintage Instant Photo Printer Hood & Roller Slit (shown while card ejects) */}
        {isActivelyPrinting && (
          <div
            data-testid={`polaroid-printer-hood-${photo.mediaId}`}
            dir={language === 'ar' ? 'rtl' : 'ltr'}
            className={`relative z-20 rounded-t-xl rounded-b-sm px-2.5 pt-1.5 pb-1 border shadow-lg ${
              isPink
                ? 'bg-gradient-to-b from-[#9c5369] to-[#743448] border-[#ffd8e4]/40 text-[#fff6f9]'
                : 'bg-gradient-to-b from-[#2f2b24] to-[#1a1713] border-[#d7b679]/35 text-[#efe6d6]'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5 text-[9.5px]">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 animate-pulse ${
                    isPink ? 'bg-[#ffe6ef]' : 'bg-[#e4c385]'
                  }`}
                />
                <span className="truncate opacity-90">{t.photoPrintingLabel}</span>
              </div>
              <span dir="ltr" className="font-typewriter-mono tabular-nums opacity-85 shrink-0">
                {Math.round(effectiveProgress * 100)}%
              </span>
            </div>
            {/* Printer slot mouth shadow */}
            <div
              aria-hidden="true"
              className="mt-1 h-[4px] w-full rounded-full bg-black/75 shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)]"
            />
          </div>
        )}

        {/* Masked Ejection Chute when printing; natural flow once landed */}
        <div
          className={
            isActivelyPrinting
              ? 'relative overflow-hidden px-1.5 -mx-1.5 pt-0 pb-3 -mb-3'
              : 'relative'
          }
        >
          {/* Delicate roller-exit shadow & thermal prism glint directly beneath printer slit */}
          {isActivelyPrinting && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 inset-x-1.5 h-3.5 z-10"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0.12) 48%, transparent 100%)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[1px] inset-x-2 h-[2px] z-10 opacity-75"
                style={{
                  background: isPink
                    ? 'linear-gradient(90deg, rgba(255,188,210,0.2), rgba(255,244,248,0.9), rgba(215,182,121,0.5), rgba(255,188,210,0.2))'
                    : 'linear-gradient(90deg, rgba(120,190,220,0.25), rgba(235,198,130,0.85), rgba(220,130,150,0.35), rgba(120,190,220,0.25))',
                }}
              />
            </>
          )}

          <div
            data-testid={`polaroid-card-${photo.mediaId}`}
            data-reveal-mode={revealMode}
            data-developed={developed ? 'true' : 'false'}
            onClick={handleUndevelopedTap}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={stopRubbing}
            onPointerCancel={stopRubbing}
            onPointerLeave={stopRubbing}
            style={{
              backgroundColor: frameBg,
              borderColor: frameBorder,
              transform: isShakingBump
                ? `rotate(${(tiltDeg * -1.4).toFixed(2)}deg) scale(1.018)`
                : isActivelyPrinting
                  ? `translateY(-${ejectOffsetPct.toFixed(2)}%)`
                  : `rotate(${tiltDeg}deg)`,
            }}
            className={`group/polaroid relative w-full rounded-[4px] border p-1.5 pb-2 shadow-[0_8px_20px_rgba(0,0,0,0.22)] hover:rotate-0 select-none cursor-pointer touch-pan-y ${
              isActivelyPrinting ? 'mt-0 rounded-t-[2px]' : 'transition-transform duration-300 ease-out'
            }`}
          >
            {/* Photo Emulsion Well */}
            <div
              className="relative w-full overflow-hidden rounded-[2px] bg-[#141210]"
              style={{
                aspectRatio,
                maxHeight: '205px',
                boxShadow: 'inset 0 1px 4px rgba(0,0,0,0.38)',
              }}
            >
              {loadState === 'loading' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center bg-[#181512] text-[#e7dcc7]/75">
                  <div className="w-6 h-6 rounded-full border-2 border-[#d7b679]/35 border-t-[#d7b679] animate-spin" />
                  <span className="text-[11px] font-typewriter-mono">{t.photoDecryptingLabel}</span>
                </div>
              )}

              {loadState === 'error' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center bg-[#1b1714] text-[#e7dcc7]/85">
                  <span className="text-[11px]">{t.photoLoadErrorLabel}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void loadDecrypted();
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{t.photoRetryLabel}</span>
                  </button>
                </div>
              )}

              {loadState === 'ready' && imgUrl && (
                <>
                  <img
                    src={imgUrl}
                    alt={caption?.trim() || t.photoPreviewLabel}
                    draggable={false}
                    className="w-full h-full object-cover block relative"
                    style={
                      isPrintMode
                        ? {
                            filter: isActivelyPrinting
                              ? `contrast(${(1.06 - 0.06 * effectiveProgress).toFixed(3)}) saturate(${(0.86 + 0.14 * effectiveProgress).toFixed(3)})`
                              : undefined,
                          }
                        : {
                            filter: `brightness(${(0.24 + 0.76 * effectiveProgress).toFixed(3)}) contrast(${(1.24 - 0.24 * effectiveProgress).toFixed(3)}) saturate(${(0.2 + 0.8 * effectiveProgress).toFixed(3)}) blur(${((1 - effectiveProgress) * 3.8).toFixed(2)}px)`,
                            transition: 'filter 180ms ease-out',
                          }
                    }
                  />

                  {/* Mode 1: Darkroom unexposed film overlay before shaking */}
                  {!isPrintMode && !developed && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        opacity: Math.pow(Math.max(0, 1 - effectiveProgress), 1.35),
                        background:
                          'radial-gradient(circle at 35% 30%, rgba(44,38,34,0.86) 0%, rgba(16,14,12,0.96) 68%, rgba(10,9,8,1) 100%)',
                        transition: 'opacity 180ms ease-out',
                      }}
                    />
                  )}

                  {/* Interactive prompt badge while developing in Shake mode */}
                  {!developed && !isPrintMode && (
                    <div
                      data-testid={`polaroid-shake-overlay-${photo.mediaId}`}
                      className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center justify-center"
                    >
                      <div className="inline-flex items-center gap-1.5 rounded-full bg-black/65 backdrop-blur-sm border border-white/20 px-2.5 py-1 text-[10px] text-[#f5ecdc] shadow-md">
                        <Smartphone className="w-3 h-3 shrink-0 text-[#e4c385]" />
                        <span>{t.photoShakeHint}</span>
                      </div>
                    </div>
                  )}

                  {/* Zoom cue on hover once developed */}
                  {developed && (
                    <div className="pointer-events-none absolute top-2 end-2 opacity-0 group-hover/polaroid:opacity-90 transition-opacity">
                      <span className="w-7 h-7 rounded-full bg-black/50 backdrop-blur-sm text-white flex items-center justify-center">
                        <Maximize2 className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Classic Lower Polaroid Cardstock Chin */}
            <div
              dir={language === 'ar' ? 'rtl' : 'ltr'}
              className="mt-2 flex items-center justify-between gap-1.5 px-0.5 text-[10px]"
              style={{ color: frameText }}
            >
              {!developed && !isPrintMode && loadState === 'ready' ? (
                <div className="w-full space-y-1">
                  <div className="flex items-center justify-between gap-1.5 opacity-80">
                    <span className="truncate">{t.photoShakeTapHint}</span>
                    <span dir="ltr" className="font-typewriter-mono tabular-nums shrink-0">
                      {Math.round(effectiveProgress * 100)}%
                    </span>
                  </div>
                  <div className="h-[2.5px] w-full rounded-full bg-black/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-150"
                      style={{
                        width: `${Math.round(effectiveProgress * 100)}%`,
                        backgroundColor: inkHex,
                      }}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <span className="font-typewriter-mono text-[9px] opacity-55 tracking-wide shrink-0">
                    POLAROID
                  </span>
                  {loadState === 'ready' && !isActivelyPrinting && (
                    <button
                      type="button"
                      data-testid={`polaroid-replay-btn-${photo.mediaId}`}
                      onClick={handleReplay}
                      aria-label={t.photoReplayLabel}
                      title={t.photoReplayLabel}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 -me-1 rounded hover:bg-black/5 opacity-70 hover:opacity-100 transition-opacity shrink-0"
                      style={{ color: frameText }}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{t.photoReplayLabel}</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Lightbox Modal (portaled to body so transform-gpu containers never clip it) */}
      {lightboxOpen &&
        imgUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            data-testid="polaroid-lightbox"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxOpen(false);
            }}
            className={`fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-8 backdrop-blur-md ${
              isPink ? 'bg-[#3b1522]/80' : 'bg-black/85'
            }`}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-[92vw] max-h-[88vh] flex flex-col items-center rounded-[6px] p-3 pb-4 shadow-2xl border"
              style={{ backgroundColor: frameBg, borderColor: frameBorder }}
            >
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                aria-label={t.close}
                className={`absolute -top-3.5 -end-3.5 w-9 h-9 rounded-full border shadow-lg flex items-center justify-center transition-colors ${
                  isPink
                    ? 'bg-[#6b2b40] text-[#fff6f9] border-[#ffd8e4]/35 hover:bg-[#80364e]'
                    : 'bg-[#1f1c18] text-[#f5ecdc] border-white/20 hover:bg-[#322d26]'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
              <img
                src={imgUrl}
                alt={caption?.trim() || t.photoPreviewLabel}
                className="max-w-full max-h-[72vh] object-contain rounded-[2px]"
              />
              {caption?.trim() && (
                <p
                  dir={language === 'ar' ? 'rtl' : 'ltr'}
                  className="mt-3 max-w-md text-center text-sm leading-relaxed break-words"
                  style={{ color: frameText }}
                >
                  {caption}
                </p>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
