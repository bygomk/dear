import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import type { AppTheme, LampMode } from '../types';

export type CarriageStrikeKind = 'key' | 'space' | 'backspace' | 'return';

export interface CarriageBarHandle {
  strike: (kind?: CarriageStrikeKind) => void;
}

interface CarriageBarProps {
  /** Normalized horizontal position along the rod (0.14 .. 0.86) */
  ratio: number;
  /** Sheet width in CSS px for GPU translate3d positioning */
  sheetWidth: number;
  lampMode: LampMode;
  liveBroadcast: boolean;
  isConnected: boolean;
  isMarginWarning?: boolean;
  theme?: AppTheme;
}

/**
 * Cute die-cut mini strawberry sticker SVG placed along the ruler in Farah pink world.
 */
const StrawberrySticker: React.FC<{
  className?: string;
  rotate?: number;
  size?: number;
}> = ({ className = '', rotate = 0, size = 18 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`drop-shadow-[0_2px_3px_rgba(92,28,48,0.38)] ${className}`}
    style={{ transform: `rotate(${rotate}deg)` }}
  >
    {/* White die-cut sticker backing silhouette */}
    <path
      d="M16 5.2C14.2 3.8 11.4 4.2 10.6 6.2C7.8 6.4 5.8 8.8 5.8 12C5.8 17.6 10.2 25.4 14.5 27.6C15.4 28.1 16.6 28.1 17.5 27.6C21.8 25.4 26.2 17.6 26.2 12C26.2 8.8 24.2 6.4 21.4 6.2C20.6 4.2 17.8 3.8 16 5.2Z"
      fill="#fff8fa"
      stroke="#fff8fa"
      strokeWidth="2.8"
      strokeLinejoin="round"
    />
    {/* Strawberry berry body */}
    <path
      d="M16 9.4C10.5 9.4 7.7 11.8 7.7 15.2C7.7 19.6 11.6 25.2 15.1 26.7C15.7 27 16.3 27 16.9 26.7C20.4 25.2 24.3 19.6 24.3 15.2C24.3 11.8 21.5 9.4 16 9.4Z"
      fill="#ea4c68"
    />
    {/* Soft glossy highlight on left cheek */}
    <ellipse cx="11.8" cy="14.5" rx="1.9" ry="3.2" transform="rotate(-14 11.8 14.5)" fill="#ff8ea3" opacity="0.72" />
    {/* Crown calyx leaves & short stem */}
    <path d="M16 5.4V8.8" stroke="#478b58" strokeWidth="1.8" strokeLinecap="round" />
    <path
      d="M10.2 9.4C11.7 7.8 14 7.8 16 9.2C18 7.8 20.3 7.8 21.8 9.4C20.1 10.8 18 11.1 16 10.2C14 11.1 11.9 10.8 10.2 9.4Z"
      fill="#59a96d"
    />
    <path d="M13 8.2L16 10.5L19 8.2" stroke="#418052" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
    {/* Tiny cream seeds */}
    <circle cx="12.5" cy="14.2" r="0.75" fill="#fff4d6" />
    <circle cx="16.2" cy="13.8" r="0.75" fill="#fff4d6" />
    <circle cx="19.6" cy="14.5" r="0.75" fill="#fff4d6" />
    <circle cx="14.1" cy="17.8" r="0.75" fill="#fff4d6" />
    <circle cx="18.1" cy="17.9" r="0.75" fill="#fff4d6" />
    <circle cx="16.0" cy="21.4" r="0.75" fill="#fff4d6" />
  </svg>
);

/**
 * Tactile horizontal typewriter carriage rod, sliding head with 3 indicator LEDs,
 * brass/crimson margin guide lip (or translucent rose-glass ruler with strawberry stickers),
 * and striking T-hammer.
 */
export const CarriageBar = React.memo(
  forwardRef<CarriageBarHandle, CarriageBarProps>(
    (
      {
        ratio,
        sheetWidth,
        lampMode,
        liveBroadcast,
        isConnected,
        isMarginWarning = false,
        theme = 'classic',
      },
      ref
    ) => {
      const clampedPercent = Math.max(12, Math.min(88, ratio * 100));
      const xPx = Math.round((clampedPercent / 100) * Math.max(300, sheetWidth));
      const hammerRef = useRef<HTMLDivElement | null>(null);
      const hammerHeadRef = useRef<HTMLDivElement | null>(null);
      const contactStripRef = useRef<HTMLDivElement | null>(null);
      const bodyRef = useRef<HTMLDivElement | null>(null);
      const activeAnimsRef = useRef<Animation[]>([]);
      const swingStepRef = useRef<number>(0);
      const reducedMotionRef = useRef<boolean>(
        typeof window !== 'undefined' &&
          !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      );
      const isPink = theme === 'farah-pink-world';

      useImperativeHandle(
        ref,
        () => ({
          strike(kind: CarriageStrikeKind = 'key') {
            const hammer = hammerRef.current;
            if (!hammer || reducedMotionRef.current || typeof hammer.animate !== 'function') {
              return;
            }

            // Cancel any in-flight strike so rapid typing stays snappy and responsive
            for (const anim of activeAnimsRef.current) {
              try {
                anim.cancel();
              } catch {
                // ignore
              }
            }
            activeAnimsRef.current = [];

            swingStepRef.current += 1;
            const altSign = swingStepRef.current % 2 === 0 ? -1 : 1;
            const anims: Animation[] = [];

            if (kind === 'return') {
              anims.push(
                hammer.animate(
                  [
                    { transform: 'translate3d(0, 0, 0) rotate(0deg) scale(1, 1)' },
                    {
                      offset: 0.22,
                      transform: 'translate3d(-3px, -16px, 0) rotate(-13deg) scale(1.07, 1.12)',
                    },
                    {
                      offset: 0.52,
                      transform: 'translate3d(2px, -4px, 0) rotate(6deg) scale(0.98, 0.96)',
                    },
                    {
                      offset: 0.78,
                      transform: 'translate3d(0, 2px, 0) rotate(-2deg) scale(1.01, 0.99)',
                    },
                    { transform: 'translate3d(0, 0, 0) rotate(0deg) scale(1, 1)' },
                  ],
                  { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
                )
              );
            } else if (kind === 'backspace') {
              anims.push(
                hammer.animate(
                  [
                    { transform: 'translate3d(0, 0, 0) rotate(0deg) scale(1, 1)' },
                    {
                      offset: 0.25,
                      transform: 'translate3d(3px, -8px, 0) rotate(9deg) scale(1.02, 1.05)',
                    },
                    {
                      offset: 0.62,
                      transform: 'translate3d(-1px, 1.5px, 0) rotate(-3deg) scale(0.99, 0.98)',
                    },
                    { transform: 'translate3d(0, 0, 0) rotate(0deg) scale(1, 1)' },
                  ],
                  { duration: 150, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
                )
              );
            } else if (kind === 'space') {
              anims.push(
                hammer.animate(
                  [
                    { transform: 'translate3d(0, 0, 0) scale(1, 1)' },
                    {
                      offset: 0.24,
                      transform: 'translate3d(0, -10px, 0) scale(1.05, 1.06)',
                    },
                    {
                      offset: 0.58,
                      transform: 'translate3d(0, 2px, 0) scale(0.98, 0.97)',
                    },
                    { transform: 'translate3d(0, 0, 0) scale(1, 1)' },
                  ],
                  { duration: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
                )
              );
            } else {
              // Alternating mechanical typebar swing up toward the paper with spring settle
              const tilt = altSign * 10.5;
              const drift = altSign * 2.4;
              anims.push(
                hammer.animate(
                  [
                    { transform: 'translate3d(0, 0, 0) rotate(0deg) scale(1, 1)' },
                    {
                      offset: 0.24,
                      transform: `translate3d(${drift}px, -13px, 0) rotate(${tilt}deg) scale(1.04, 1.09)`,
                    },
                    {
                      offset: 0.5,
                      transform: `translate3d(${-drift * 0.45}px, -3px, 0) rotate(${-tilt * 0.34}deg) scale(0.98, 0.96)`,
                    },
                    {
                      offset: 0.76,
                      transform: `translate3d(0, 1.6px, 0) rotate(${tilt * 0.14}deg) scale(1.01, 0.99)`,
                    },
                    { transform: 'translate3d(0, 0, 0) rotate(0deg) scale(1, 1)' },
                  ],
                  { duration: 175, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
                )
              );
            }

            if (hammerHeadRef.current?.animate) {
              const squashX = kind === 'return' ? 1.22 : 1.15;
              const squashY = kind === 'return' ? 0.78 : 0.85;
              anims.push(
                hammerHeadRef.current.animate(
                  [
                    { transform: 'scale(1, 1)' },
                    { offset: 0.24, transform: `scale(${squashX}, ${squashY})` },
                    { offset: 0.55, transform: 'scale(0.97, 1.04)' },
                    { transform: 'scale(1, 1)' },
                  ],
                  {
                    duration: kind === 'return' ? 230 : 165,
                    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                  }
                )
              );
            }

            if (contactStripRef.current?.animate) {
              anims.push(
                contactStripRef.current.animate(
                  [
                    { transform: 'scaleX(1)', filter: 'brightness(1)' },
                    {
                      offset: 0.24,
                      transform: `scaleX(${kind === 'return' ? 1.32 : 1.2})`,
                      filter: 'brightness(1.45)',
                    },
                    { transform: 'scaleX(1)', filter: 'brightness(1)' },
                  ],
                  {
                    duration: kind === 'return' ? 230 : 170,
                    easing: 'ease-out',
                  }
                )
              );
            }

            if (bodyRef.current?.animate) {
              const dipPx = kind === 'return' ? 2.5 : kind === 'backspace' ? 1 : 1.6;
              anims.push(
                bodyRef.current.animate(
                  [
                    { transform: 'translate3d(0, 0, 0)' },
                    { offset: 0.28, transform: `translate3d(0, ${dipPx}px, 0)` },
                    { offset: 0.65, transform: 'translate3d(0, -0.5px, 0)' },
                    { transform: 'translate3d(0, 0, 0)' },
                  ],
                  {
                    duration: kind === 'return' ? 220 : 160,
                    easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                  }
                )
              );
            }

            activeAnimsRef.current = anims;
          },
        }),
        []
      );

      return (
        <div
          className="relative w-full h-12 select-none pointer-events-none shrink-0"
          aria-hidden="true"
          data-testid="carriage-bar"
        >
          {/* Left & right machined rod end bushings */}
          <div
            className={`absolute left-0 top-1/2 -translate-y-1/2 w-5 h-7 rounded-r-lg shadow-md z-20 ${
              isPink
                ? 'border-r border-white/55 backdrop-blur-md'
                : 'bg-gradient-to-b from-[#5d6169] via-[#3d4047] to-[#26282c] border-r border-black/40'
            }`}
            style={
              isPink
                ? {
                    background:
                      'linear-gradient(180deg, rgba(255,235,241,0.75) 0%, rgba(206,132,154,0.78) 55%, rgba(166,90,113,0.85) 100%)',
                  }
                : undefined
            }
          />
          <div
            className={`absolute right-0 top-1/2 -translate-y-1/2 w-5 h-7 rounded-l-lg shadow-md z-20 ${
              isPink
                ? 'border-l border-white/55 backdrop-blur-md'
                : 'bg-gradient-to-b from-[#5d6169] via-[#3d4047] to-[#26282c] border-l border-black/40'
            }`}
            style={
              isPink
                ? {
                    background:
                      'linear-gradient(180deg, rgba(255,235,241,0.75) 0%, rgba(206,132,154,0.78) 55%, rgba(166,90,113,0.85) 100%)',
                  }
                : undefined
            }
          />

          {/* Horizontal carriage rod / rose-acrylic ruler */}
          <div
            className={`absolute inset-x-0 top-1/2 -translate-y-1/2 z-10 overflow-hidden ${
              isPink
                ? 'h-[15px] border-y border-white/50 shadow-[0_6px_16px_rgba(104,36,56,0.28)] backdrop-blur-md'
                : 'h-[12px] shadow-[0_4px_10px_rgba(0,0,0,0.45)]'
            }`}
            style={{
              background: isPink
                ? 'linear-gradient(180deg, rgba(255,241,245,0.68) 0%, rgba(226,158,178,0.72) 48%, rgba(184,104,128,0.76) 100%)'
                : 'linear-gradient(180deg, #a8adb5 0%, #686d75 26%, #454950 56%, #2b2e33 84%, #5e636b 100%)',
            }}
          >
            <div
              className={`absolute inset-x-6 top-[2px] ${isPink ? 'h-[4px] opacity-60' : 'h-[3px] opacity-35'}`}
              style={{
                backgroundImage: isPink
                  ? 'repeating-linear-gradient(90deg, rgba(255,255,255,0.92) 0px, rgba(255,255,255,0.92) 1px, transparent 1px, transparent 9px)'
                  : 'repeating-linear-gradient(90deg, rgba(255,255,255,0.85) 0px, rgba(255,255,255,0.85) 1px, transparent 1px, transparent 10px)',
              }}
            />
            {isPink ? (
              <>
                <div className="absolute left-[10.5%] top-[1.5px] bottom-[1.5px] w-[6px] rounded-full bg-gradient-to-b from-[#fff2f6] via-[#f08aa3] to-[#b53e5c] opacity-95" />
                <div className="absolute right-[10.5%] top-[1.5px] bottom-[1.5px] w-[6px] rounded-full bg-gradient-to-b from-[#ff9db3] via-[#d93f60] to-[#8f1f3a] opacity-95" />
              </>
            ) : (
              <>
                <div className="absolute left-[10.5%] top-[1px] bottom-[1px] w-[5px] rounded-full bg-gradient-to-b from-[#d8b87e] via-[#c9a76c] to-[#7a5d2e] opacity-90" />
                <div className="absolute right-[10.5%] top-[1px] bottom-[1px] w-[5px] rounded-full bg-gradient-to-b from-[#d96959] via-[#a83c2e] to-[#6e2118] opacity-90" />
              </>
            )}
          </div>

          {/* Mini die-cut strawberry stickers along the pink ruler */}
          {isPink && (
            <div
              className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-8 z-20"
              data-testid="ruler-strawberry-stickers"
            >
              <StrawberrySticker
                size={18}
                rotate={-11}
                className="absolute left-[14%] top-1/2 -translate-y-1/2"
              />
              <StrawberrySticker
                size={15}
                rotate={9}
                className="absolute left-[29%] top-1/2 -translate-y-[56%]"
              />
              <StrawberrySticker
                size={16}
                rotate={-8}
                className="absolute right-[28%] top-1/2 -translate-y-[44%]"
              />
              <StrawberrySticker
                size={19}
                rotate={12}
                className="absolute right-[13%] top-1/2 -translate-y-1/2"
              />
            </div>
          )}

          {/* Sliding carriage head + T-hammer (GPU translate3d, zero layout invalidation) */}
          <div
            className="absolute left-0 top-1/2 z-30 transition-transform duration-75 ease-out will-change-transform"
            style={{ transform: `translate3d(${xPx}px, -50%, 0)` }}
          >
            <div className="-translate-x-1/2">
              {/* Type-guide / hammer rising above the carriage */}
              <div
                ref={hammerRef}
                className="mx-auto flex flex-col items-center -mb-[2px] will-change-transform relative origin-bottom"
                data-testid="carriage-t-hammer"
              >
                <div
                  ref={hammerHeadRef}
                  className={`relative overflow-hidden will-change-transform w-[24px] h-[5px] rounded-full ${
                    isPink
                      ? 'border border-white/55 shadow-[0_2px_6px_rgba(102,34,54,0.38)]'
                      : 'bg-gradient-to-b from-[#2f3237] to-[#111214] shadow-[0_2px_4px_rgba(0,0,0,0.5)]'
                  }`}
                  style={
                    isPink
                      ? {
                          background:
                            'linear-gradient(180deg, rgba(255,244,247,0.92) 0%, rgba(196,118,142,0.88) 100%)',
                        }
                      : undefined
                  }
                >
                  {isMarginWarning && (
                    <div className="absolute inset-x-0 top-0 h-[2px] bg-[#d44638]" />
                  )}
                </div>
                <div
                  className={`w-[4.5px] h-[15px] shadow-sm relative ${
                    isPink ? 'bg-[#94445d]' : 'bg-[#16171a]'
                  }`}
                >
                  {isMarginWarning && (
                    <div className="absolute top-[1px] inset-x-0 h-[5px] bg-[#d44638]" />
                  )}
                </div>
                <div
                  className={`-mt-[1px] w-[14px] h-[3px] rounded-t-full ${
                    isPink
                      ? 'bg-gradient-to-b from-[#fff2f6] to-[#cf8c9f]'
                      : 'bg-gradient-to-b from-[#9ea4ae]/80 to-[#4e535b]/80'
                  }`}
                />
              </div>

              {/* Contact strip */}
              <div
                ref={contactStripRef}
                className={`mx-auto w-[28px] h-[2.5px] rounded-full mb-[2px] transition-all duration-150 will-change-transform ${
                  isMarginWarning
                    ? 'bg-[#d44638] shadow-[0_0_5px_rgba(212,70,56,0.65)]'
                    : isPink
                      ? 'bg-[#fff2f6]/95 shadow-[0_0_6px_rgba(255,232,240,0.75)]'
                      : lampMode === 'daylight'
                        ? 'bg-[#7f848d]/70'
                        : 'bg-[#c9a76c]/90 shadow-[0_0_5px_rgba(201,167,108,0.45)]'
                }`}
              />

              {/* Machined / translucent rose-glass sliding carriage body */}
              <div
                ref={bodyRef}
                className={`relative flex items-center justify-center w-[98px] h-[30px] rounded-full px-3.5 gap-2.5 will-change-transform ${
                  isPink
                    ? 'border border-white/60 backdrop-blur-md'
                    : 'border border-white/15'
                }`}
                style={{
                  background: isPink
                    ? 'linear-gradient(180deg, rgba(255,242,246,0.58) 0%, rgba(206,132,154,0.68) 54%, rgba(164,86,109,0.78) 100%)'
                    : 'linear-gradient(180deg, #2d2f34 0%, #1c1d20 52%, #111214 100%)',
                  boxShadow: isPink
                    ? '0 8px 18px rgba(96, 30, 50, 0.34), inset 0 1px 1px rgba(255, 255, 255, 0.72)'
                    : '0 8px 18px rgba(0, 0, 0, 0.55), inset 0 1px 1px rgba(255, 255, 255, 0.16)',
                }}
              >
                <span
                  className={`w-[6.5px] h-[6.5px] rounded-full transition-all ${
                    isConnected
                      ? 'bg-[#5dd47d]/95 shadow-[0_0_5px_rgba(93,212,125,0.65)]'
                      : isPink
                        ? 'bg-white/35'
                        : 'bg-[#3d4147]'
                  }`}
                />
                <span
                  className={`w-[6.5px] h-[6.5px] rounded-full transition-all ${
                    lampMode !== 'daylight'
                      ? isPink
                        ? 'bg-[#fff3f6] shadow-[0_0_5px_rgba(255,240,245,0.75)]'
                        : 'bg-[#c9a76c]/95 shadow-[0_0_5px_rgba(201,167,108,0.55)]'
                      : isPink
                        ? 'bg-white/35'
                        : 'bg-[#4f5259]'
                  }`}
                />
                <span
                  className={`w-[6.5px] h-[6.5px] rounded-full transition-all ${
                    liveBroadcast
                      ? 'bg-[#ff4d6d] shadow-[0_0_5px_rgba(255,77,109,0.7)]'
                      : isPink
                        ? 'bg-white/35'
                        : 'bg-[#2a2c30]'
                  }`}
                />
              </div>
            </div>
          </div>
        </div>
      );
    }
  )
);

CarriageBar.displayName = 'CarriageBar';
