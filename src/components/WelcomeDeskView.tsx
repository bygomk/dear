import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Mail,
  Menu,
  MoreHorizontal,
  NotebookPen,
  Search,
} from 'lucide-react';
import type {
  AppLanguage,
  AppTheme,
  InkColor,
  LampMode,
  LocalReadCursor,
  PaperStock,
  PartnerPublicProfile,
  RoomSummary,
  UserProfile,
} from '../types';
import { COPY } from '../utils/i18n';
import { soundEngine } from '../utils/soundEngine';
import {
  computeCarriagePosition,
  computeKeyAcousticProfile,
  computeRoomUnreadInfo,
  formatDraftPreview,
  formatStampDate,
  isValidHandleFormat,
  normalizeHandle,
  pickWelcomeGreeting,
  resolvePartnerDisplay,
  type RoomDraftMap,
} from '../utils/typewriter';
import { CarriageBar, type CarriageBarHandle } from './CarriageBar';
import { ProfileAvatar } from './ProfileAvatar';

interface WelcomeDeskViewProps {
  currentUser: UserProfile;
  rooms: RoomSummary[];
  partnerProfiles: Record<string, PartnerPublicProfile>;
  localReadState: Record<string, LocalReadCursor>;
  roomDrafts?: RoomDraftMap;
  totalUnread: number;
  language: AppLanguage;
  theme?: AppTheme;
  paper: PaperStock;
  lamp: LampMode;
  inkColor: InkColor;
  soundEnabled: boolean;
  isConnected: boolean;
  sessionKey: number;
  isKeyboardOpen?: boolean;
  onOpenNotes: () => void;
  onSelectRoom: (code: string) => void;
  onSearchByHandle: (handle: string) => Promise<UserProfile | null>;
  onStartDirect: (targetHandle: string) => Promise<void>;
  onOpenOptions: () => void;
  onOpenSidebar: () => void;
}

function getPaperBaseStyle(paper: PaperStock, theme: AppTheme = 'classic') {
  if (theme === 'farah-pink-world') {
    switch (paper) {
      case 'cream':
        return {
          bg: '#f7e6eb',
          metaText: 'rgba(92, 33, 52, 0.72)',
          hairline: 'rgba(130, 52, 76, 0.22)',
        };
      case 'obsidian':
        return {
          bg: '#381e28',
          metaText: 'rgba(255, 224, 234, 0.72)',
          hairline: 'rgba(255, 224, 234, 0.18)',
        };
      case 'kraft':
      default:
        return {
          bg: '#eccad3',
          metaText: 'rgba(86, 30, 48, 0.74)',
          hairline: 'rgba(130, 52, 76, 0.22)',
        };
    }
  }
  switch (paper) {
    case 'cream':
      return {
        bg: '#dfd5c0',
        metaText: 'rgba(42, 36, 28, 0.58)',
        hairline: 'rgba(28, 25, 21, 0.14)',
      };
    case 'obsidian':
      return {
        bg: '#262421',
        metaText: 'rgba(225, 214, 195, 0.58)',
        hairline: 'rgba(239, 228, 210, 0.14)',
      };
    case 'kraft':
    default:
      return {
        bg: '#bdb29d',
        metaText: 'rgba(28, 24, 18, 0.62)',
        hairline: 'rgba(28, 25, 21, 0.14)',
      };
  }
}

function getInkHex(ink: InkColor, paper: PaperStock, theme: AppTheme = 'classic'): string {
  if (theme === 'farah-pink-world') {
    if (paper === 'obsidian') {
      if (ink === 'cobalt') return '#a8c7fa';
      if (ink === 'crimson') return '#ff9cb4';
      return '#fff1f5';
    }
    if (ink === 'cobalt') return '#1c4f94';
    if (ink === 'crimson') return '#ab1c46';
    return '#3b1824';
  }
  if (paper === 'obsidian') {
    if (ink === 'cobalt') return '#8fb9f5';
    if (ink === 'crimson') return '#f08e82';
    return '#efe4d2';
  }
  if (ink === 'cobalt') return '#154c96';
  if (ink === 'crimson') return '#8c2118';
  return '#1c1915';
}

export const WelcomeDeskView: React.FC<WelcomeDeskViewProps> = ({
  currentUser,
  rooms,
  partnerProfiles,
  localReadState,
  roomDrafts = {},
  totalUnread,
  language,
  theme = 'classic',
  paper,
  lamp,
  inkColor,
  soundEnabled,
  isConnected,
  sessionKey,
  isKeyboardOpen = false,
  onOpenNotes,
  onSelectRoom,
  onSearchByHandle,
  onStartDirect,
  onOpenOptions,
  onOpenSidebar,
}) => {
  const t = COPY[language];
  const isRtl = language === 'ar';
  const isPink = theme === 'farah-pink-world';
  const paperStyle = getPaperBaseStyle(paper, theme);
  const inkHex = getInkHex(inkColor, paper, theme);

  const sheetRef = useRef<HTMLElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const searchPanelRef = useRef<HTMLDivElement | null>(null);
  const carriageRef = useRef<CarriageBarHandle | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [sheetWidth, setSheetWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [searchStatus, setSearchStatus] = useState<
    'idle' | 'searching' | 'found' | 'not_found' | 'self' | 'invalid'
  >('idle');
  const [foundUser, setFoundUser] = useState<UserProfile | null>(null);
  const [startingChat, setStartingChat] = useState(false);

  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0) setSheetWidth(el.clientWidth);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const greeting = useMemo(
    () => pickWelcomeGreeting(currentUser.displayName, language, Date.now(), sessionKey),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentUser.displayName, language, sessionKey]
  );

  const [typedCount, setTypedCount] = useState<number>(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return greeting.headline.length;
    }
    return 0;
  });

  useEffect(() => {
    void soundEngine.preloadBuffers();
    const unlockOnGesture = () => {
      soundEngine.unlock();
    };
    window.addEventListener('pointerdown', unlockOnGesture, { once: true });
    window.addEventListener('keydown', unlockOnGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
    };
  }, []);

  useEffect(() => {
    const fullText = greeting.headline;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setTypedCount(fullText.length);
      return;
    }

    setTypedCount(0);
    let idx = 0;
    let timerId: number | null = null;
    let cancelled = false;

    const step = () => {
      if (cancelled) return;
      idx += 1;
      setTypedCount(idx);
      const ch = fullText[idx - 1];
      carriageRef.current?.strike(ch === ' ' ? 'space' : 'key');
      if (soundEnabled && ch) {
        soundEngine.playWelcomeKeyStrike(
          ch === ' ',
          computeKeyAcousticProfile(ch, idx % 36)
        );
      }
      if (idx < fullText.length) {
        const isPauseChar = ch === '،' || ch === ',' || ch === '.' || ch === '؛';
        const delay = isPauseChar ? 175 : ch === ' ' ? 44 : 56;
        timerId = window.setTimeout(step, delay);
      }
    };

    timerId = window.setTimeout(step, 200);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [greeting.headline, sessionKey, soundEnabled]);

  const scrollSearchIntoView = () => {
    const scrollEl = scrollAreaRef.current;
    const panelEl = searchPanelRef.current;
    if (!scrollEl || !panelEl) return;
    const scrollRect = scrollEl.getBoundingClientRect();
    const panelRect = panelEl.getBoundingClientRect();
    const relativeTop = panelRect.top - scrollRect.top + scrollEl.scrollTop;
    const targetTop = Math.max(0, relativeTop - 16);
    scrollEl.scrollTo({ top: targetTop, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!searchOpen) return;
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus({ preventScroll: true });
      scrollSearchIntoView();
    }, 60);
    const settleTimer = window.setTimeout(scrollSearchIntoView, 280);
    return () => {
      window.clearTimeout(focusTimer);
      window.clearTimeout(settleTimer);
    };
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen || !isKeyboardOpen) return;
    const t1 = window.setTimeout(scrollSearchIntoView, 80);
    const t2 = window.setTimeout(scrollSearchIntoView, 260);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [searchOpen, isKeyboardOpen, searchStatus]);

  const notesRoom = rooms.find((r) => r.kind === 'notes');
  const directRooms = rooms.filter((r) => r.kind === 'direct').slice(0, 3);
  const revealedText = greeting.headline.slice(0, typedCount);
  const isTypingDone = typedCount >= greeting.headline.length;
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  // Drive the physical carriage bar in sync with the typewriter greeting
  const carriage = useMemo(
    () =>
      computeCarriagePosition(
        revealedText,
        36,
        isRtl ? 'rtl' : 'ltr'
      ),
    [revealedText, isRtl]
  );

  const effectiveRatio = useMemo(() => {
    const colWidth = Math.max(240, Math.min(sheetWidth - 40, 540));
    const normalized = (carriage.ratio - 0.5) / 0.36;
    const pxFromCenter = normalized * colWidth * 0.36;
    const ratio = 0.5 + pxFromCenter / Math.max(300, sheetWidth);
    return Math.max(0.18, Math.min(0.82, ratio));
  }, [carriage.ratio, sheetWidth]);

  const dimAlpha = lamp === 'daylight' ? 0 : lamp === 'cozy' ? (isPink ? 0.34 : 0.48) : (isPink ? 0.18 : 0.24);
  const glowAlpha =
    lamp === 'daylight'
      ? 0
      : paper === 'obsidian'
        ? lamp === 'cozy'
          ? 0.18
          : 0.1
        : lamp === 'cozy'
          ? 0.42
          : 0.22;
  const domeRx = Math.round(Math.min(sheetWidth * 0.96, 560));
  const filamentRx = Math.round(Math.min(sheetWidth * 0.62, 340));
  const shadeRgb = isPink ? '114,48,68' : '20,17,13';
  const glowCore = isPink ? '255, 242, 246' : '255, 248, 228';
  const glowMid = isPink ? '248, 205, 219' : '246, 222, 174';

  const todayStamp = useMemo(() => {
    const now = new Date();
    return now.toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  }, [language]);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeHandle(searchInput);
    if (!isValidHandleFormat(clean)) {
      setFoundUser(null);
      setSearchStatus('invalid');
      return;
    }
    if (clean === normalizeHandle(currentUser.handle)) {
      setFoundUser(null);
      setSearchStatus('self');
      return;
    }
    setSearchStatus('searching');
    try {
      const user = await onSearchByHandle(clean);
      if (!user) {
        setFoundUser(null);
        setSearchStatus('not_found');
      } else if (user.id === currentUser.id) {
        setFoundUser(null);
        setSearchStatus('self');
      } else {
        setFoundUser(user);
        setSearchStatus('found');
      }
    } catch {
      setFoundUser(null);
      setSearchStatus('not_found');
    }
  };

  const handleOpenFound = async () => {
    if (!foundUser || startingChat) return;
    setStartingChat(true);
    try {
      await onStartDirect(foundUser.handle);
    } finally {
      setStartingChat(false);
    }
  };

  return (
    <section
      ref={sheetRef}
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="welcome-desk"
      data-paper={paper}
      data-lamp={lamp}
      data-theme={theme}
      className="relative flex-1 h-full flex flex-col overflow-hidden select-text"
      style={{ backgroundColor: paperStyle.bg }}
    >
      {/* Tactile paper fibers & subtle vignette matching PlatenPaperSheet */}
      <div
        className={`pointer-events-none absolute inset-0 opacity-95 z-[6] transform-gpu ${
          isPink ? 'farah-paper-fibers' : 'paper-fibers'
        }`}
      />
      <div
        className="pointer-events-none absolute inset-0 z-[7] transform-gpu"
        style={{
          boxShadow: isPink
            ? 'inset 0 0 48px rgba(124, 46, 70, 0.14)'
            : 'inset 0 0 46px rgba(0, 0, 0, 0.14)',
        }}
      />

      {/* Top curved cylindrical platen roll + paper bail bar */}
      <div
        className={`relative z-20 shrink-0 pt-[env(safe-area-inset-top)] flex items-center justify-between px-3 sm:px-6 transition-all duration-300 ${
          isKeyboardOpen ? 'min-h-[2.75rem]' : 'min-h-[3.5rem]'
        }`}
        style={{
          background: isPink
            ? lamp === 'daylight'
              ? 'linear-gradient(180deg, rgba(186,112,134,0.34) 0%, rgba(186,112,134,0.12) 72%, rgba(186,112,134,0.02) 100%)'
              : 'linear-gradient(180deg, rgba(160,88,110,0.68) 0%, rgba(160,88,110,0.48) 100%)'
            : lamp === 'daylight'
              ? 'linear-gradient(180deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.08) 70%, rgba(0,0,0,0.02) 100%)'
              : lamp === 'cozy'
                ? 'linear-gradient(180deg, rgba(22,19,14,0.62) 0%, rgba(22,19,14,0.56) 100%)'
                : 'linear-gradient(180deg, rgba(22,19,14,0.38) 0%, rgba(22,19,14,0.3) 100%)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label={t.openSheets}
            data-testid="welcome-sidebar-btn"
            className={`relative min-h-[44px] min-w-[44px] lg:min-w-0 lg:px-3 flex items-center justify-center gap-2 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isPink
                ? 'farah-glass-btn'
                : lamp === 'daylight' && paper !== 'obsidian'
                  ? 'text-[#1e1b17]/85 hover:text-[#1e1b17] hover:bg-black/10'
                  : 'text-[#efe6d6]/90 hover:text-white hover:bg-white/10'
            }`}
          >
            <Menu className="w-4 h-4" />
            <span className="hidden lg:inline">{t.backToSheets}</span>
            {totalUnread > 0 && (
              <span
                data-testid="welcome-unread-badge"
                aria-label={`${totalUnread} ${t.unreadMessagesLabel}`}
                className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-typewriter-mono font-bold tabular-nums inline-flex items-center justify-center ${
                  isPink
                    ? 'bg-[#fff2f6] text-[#6d223b]'
                    : 'bg-[#d7b679] text-[#1d1b18]'
                }`}
              >
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            )}
          </button>

          <span
            dir="ltr"
            className="text-sm font-medium tracking-tight font-typewriter-en truncate"
            style={{
              color: isPink
                ? lamp === 'daylight' && paper !== 'obsidian'
                  ? '#4d1e2e'
                  : '#fff8fa'
                : lamp === 'daylight' && paper !== 'obsidian'
                  ? '#1e1b17'
                  : '#efe6d6',
            }}
          >
            {t.appName}
          </span>
        </div>

        <span
          dir="ltr"
          className="text-[11px] font-typewriter-mono tabular-nums px-1.5"
          style={{
            color: isPink
              ? lamp === 'daylight' && paper !== 'obsidian'
                ? 'rgba(77,30,46,0.75)'
                : 'rgba(255,244,248,0.88)'
              : lamp === 'daylight' && paper !== 'obsidian'
                ? 'rgba(30,27,23,0.68)'
                : 'rgba(239,230,214,0.78)',
          }}
        >
          @{currentUser.handle}
        </span>

        {/* Slender paper bail bar + twin rounded pinch rollers */}
        <div className="pointer-events-none absolute inset-x-0 -bottom-[4px] px-4 flex justify-center">
          <div className="w-full max-w-[600px] relative">
            <div
              className="h-[3px] w-full rounded-full opacity-65 shadow-[0_2px_5px_rgba(0,0,0,0.35)]"
              style={{
                background: isPink
                  ? 'linear-gradient(180deg, #fff5f8 0%, #dda2b2 52%, #a25b70 100%)'
                  : 'linear-gradient(180deg, #e5e0d5 0%, #8a8376 50%, #3d3933 100%)',
              }}
            />
            <div
              className={`absolute left-[22%] -top-[3px] w-4 h-2.5 rounded-full border shadow-sm ${
                isPink
                  ? 'bg-gradient-to-b from-[#d88aa0] to-[#873e55] border-white/40'
                  : 'bg-gradient-to-b from-[#2f2d29] to-[#11100e] border-white/10'
              }`}
            />
            <div
              className={`absolute right-[22%] -top-[3px] w-4 h-2.5 rounded-full border shadow-sm ${
                isPink
                  ? 'bg-gradient-to-b from-[#d88aa0] to-[#873e55] border-white/40'
                  : 'bg-gradient-to-b from-[#2f2d29] to-[#11100e] border-white/10'
              }`}
            />
          </div>
        </div>
      </div>

      {/* Illuminated Paper Sheet Body */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* Top platen roll shadow */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-20 z-10"
          style={{
            background: isPink
              ? lamp === 'daylight'
                ? 'linear-gradient(180deg, rgba(114,48,68,0.10) 0%, rgba(114,48,68,0.03) 48%, transparent 100%)'
                : lamp === 'cozy'
                  ? 'linear-gradient(180deg, rgba(114,48,68,0.40) 0%, rgba(114,48,68,0.14) 44%, rgba(255,244,248,0.08) 72%, transparent 100%)'
                  : 'linear-gradient(180deg, rgba(114,48,68,0.22) 0%, rgba(114,48,68,0.08) 44%, transparent 100%)'
              : lamp === 'daylight'
                ? 'linear-gradient(180deg, rgba(22,19,14,0.16) 0%, rgba(22,19,14,0.04) 48%, transparent 100%)'
                : lamp === 'cozy'
                  ? 'linear-gradient(180deg, rgba(22,19,14,0.56) 0%, rgba(22,19,14,0.22) 44%, rgba(255,248,230,0.03) 72%, transparent 100%)'
                  : 'linear-gradient(180deg, rgba(22,19,14,0.28) 0%, rgba(22,19,14,0.1) 44%, transparent 100%)',
          }}
        />

        {/* Bottom-centered lamp fan-dome matching PlatenPaperSheet */}
        {lamp !== 'daylight' && (
          <>
            <div
              className="pointer-events-none absolute inset-0 z-10 transform-gpu"
              style={{
                background: `radial-gradient(ellipse ${domeRx}px 440px at 50% 104%, rgba(${shadeRgb},0) 0%, rgba(${shadeRgb},${dimAlpha * 0.12}) 48%, rgba(${shadeRgb},${dimAlpha * 0.78}) 82%, rgba(${shadeRgb},${dimAlpha}) 100%)`,
              }}
            />
            <div
              className="pointer-events-none absolute inset-0 z-10 transform-gpu"
              style={{
                background: `radial-gradient(ellipse ${filamentRx}px 145px at 50% 100%, rgba(${glowCore}, ${glowAlpha}) 0%, rgba(${glowMid}, ${glowAlpha * 0.42}) 48%, transparent 88%)`,
              }}
            />
          </>
        )}

        {/* Scrollable stationery content */}
        <div
          ref={scrollAreaRef}
          className={`relative z-[12] flex-1 overflow-y-auto overscroll-y-contain touch-pan-y platen-scroll px-5 sm:px-10 md:px-14 flex flex-col items-center ${
            isKeyboardOpen ? 'py-4' : 'py-8 sm:py-10'
          }`}
        >
          <div className="w-full max-w-[580px] mx-auto my-auto space-y-6 sm:space-y-7">
            {/* Typewriter-Stamped Greeting Directly on the Paper */}
            <div className="space-y-3 text-center">
              <div
                className="text-[11px] font-typewriter-mono tabular-nums tracking-wide"
                style={{ color: paperStyle.metaText }}
              >
                {todayStamp} · @{currentUser.handle}
              </div>

              <div className="min-h-[4.25rem] sm:min-h-[4.75rem] flex items-center justify-center px-1">
                <h1
                  data-testid="welcome-typewriter-headline"
                  aria-label={greeting.headline}
                  className={`ink-stamp text-balance max-w-xl ${
                    isRtl
                      ? 'font-typewriter-ar !text-[19px] sm:!text-[23px] !leading-[1.75]'
                      : 'font-typewriter-en text-[20px] sm:text-[24px] leading-[1.55]'
                  }`}
                  style={{ color: inkHex }}
                >
                  <span>{revealedText}</span>
                  <span
                    aria-hidden="true"
                    className={`inline-block w-[2px] h-[1.05em] align-middle rounded-full ms-1 ${
                      isTypingDone ? 'animate-pulse opacity-65' : 'opacity-90'
                    }`}
                    style={{ backgroundColor: inkHex }}
                  />
                </h1>
              </div>

              <p
                className={`text-xs sm:text-[13px] leading-relaxed ${
                  isRtl ? 'font-typewriter-ar' : 'font-typewriter-en'
                }`}
                style={{ color: paperStyle.metaText }}
              >
                {greeting.prompt}
              </p>
            </div>

            {/* Subtle paper divider matching transcript day dividers */}
            <div className="flex items-center gap-3 px-4" aria-hidden="true">
              <span className="h-px flex-1" style={{ backgroundColor: paperStyle.hairline }} />
              <span className="w-1.5 h-1.5 rounded-full opacity-45" style={{ backgroundColor: inkHex }} />
              <span className="h-px flex-1" style={{ backgroundColor: paperStyle.hairline }} />
            </div>

            {/* Action Keys */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={onOpenNotes}
                data-testid="welcome-write-note-btn"
                className={`group text-start rounded-3xl p-5 transition-colors flex flex-col justify-between gap-3.5 focus-visible:outline-none ${
                  isPink
                    ? 'farah-glass-btn focus-visible:ring-2 focus-visible:ring-white/75'
                    : 'bg-[#1d1b18] text-[#efe6d6] border border-[#e7dcc7]/15 hover:bg-[#26231f] shadow-[0_14px_30px_rgba(0,0,0,0.28)] focus-visible:ring-2 focus-visible:ring-[#d7b679]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      isPink
                        ? 'bg-white/20 border border-white/40'
                        : 'bg-[#2b2722] border border-[#d7b679]/25'
                    }`}
                  >
                    <NotebookPen
                      className={`w-4 h-4 ${
                        isPink ? 'text-[#fff8fa]' : 'text-[#d7b679]'
                      }`}
                    />
                  </span>
                  <ArrowIcon
                    className={`w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 ${
                      isPink ? 'text-[#fff4f7]/85' : 'text-[#d7b679]/75'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <h2
                    className={`text-[15px] font-semibold ${
                      isPink ? 'text-[#fff9fb]' : 'text-[#f5ecdc]'
                    }`}
                  >
                    {t.welcomeWriteNoteTitle}
                  </h2>
                  <p
                    className={`text-xs leading-relaxed ${
                      isPink ? 'text-[#fff0f4]/85' : 'text-[#cbbda4]/85'
                    }`}
                  >
                    {t.welcomeWriteNoteDesc}
                  </p>
                </div>
                {(() => {
                  const notesDraft = notesRoom ? formatDraftPreview(roomDrafts[notesRoom.code] || '') : '';
                  if (notesDraft) {
                    return (
                      <div
                        data-testid="welcome-notes-draft"
                        className={`text-[11px] flex items-center gap-1.5 min-w-0 ${
                          isPink ? 'text-[#fff4f7]' : 'text-[#e4c385]'
                        }`}
                      >
                        <span
                          className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                            isPink
                              ? 'bg-white/25 text-white'
                              : 'bg-[#d7b679]/20 text-[#e4c385]'
                          }`}
                        >
                          {t.draftLabel}
                        </span>
                        <span className="truncate">{notesDraft}</span>
                      </div>
                    );
                  }
                  if (notesRoom && notesRoom.messageCount > 0) {
                    return (
                      <div
                        className={`text-[11px] font-typewriter-mono tabular-nums ${
                          isPink ? 'text-[#fff4f7]/90' : 'text-[#d7b679]/85'
                        }`}
                      >
                        {notesRoom.messageCount} · {t.notesBadge}
                      </div>
                    );
                  }
                  return null;
                })()}
              </button>

              <button
                type="button"
                onClick={() => setSearchOpen((prev) => !prev)}
                aria-expanded={searchOpen}
                data-testid="welcome-find-person-btn"
                className={`group text-start rounded-3xl p-5 transition-colors flex flex-col justify-between gap-3.5 focus-visible:outline-none ${
                  isPink
                    ? `${searchOpen ? 'ring-2 ring-white/65' : ''} farah-glass-btn focus-visible:ring-2 focus-visible:ring-white/75`
                    : `bg-[#2a2722] text-[#f0e6d2] border shadow-[0_14px_30px_rgba(0,0,0,0.22)] focus-visible:ring-2 focus-visible:ring-[#d7b679] ${
                        searchOpen
                          ? 'border-[#d7b679]/55 bg-[#2f2b25]'
                          : 'border-[#e7dcc7]/15 hover:bg-[#312d27]'
                      }`
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      isPink
                        ? 'bg-white/20 border border-white/40'
                        : 'bg-[#1f1c18] border border-white/10'
                    }`}
                  >
                    <Search
                      className={`w-4 h-4 ${
                        isPink ? 'text-[#fff8fa]' : 'text-[#d7b679]'
                      }`}
                    />
                  </span>
                  <ArrowIcon
                    className={`w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 ${
                      isPink ? 'text-[#fff4f7]/85' : 'text-[#cbbda4]/75'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <h2
                    className={`text-[15px] font-semibold ${
                      isPink ? 'text-[#fff9fb]' : 'text-[#f5ecdc]'
                    }`}
                  >
                    {t.welcomeFindPersonTitle}
                  </h2>
                  <p
                    className={`text-xs leading-relaxed ${
                      isPink ? 'text-[#fff0f4]/85' : 'text-[#cbbda4]/85'
                    }`}
                  >
                    {t.welcomeFindPersonDesc}
                  </p>
                </div>
              </button>
            </div>

            {/* Integrated Search Panel */}
            {searchOpen && (
              <div
                ref={searchPanelRef}
                data-testid="welcome-search-panel"
                className={`rounded-3xl p-4 sm:p-5 space-y-3 ${
                  isPink
                    ? 'farah-glass-panel border text-[#fff9fb]'
                    : 'bg-[#221f1b] text-[#f0e6d2] border border-[#e7dcc7]/15 shadow-[0_18px_36px_rgba(0,0,0,0.34)]'
                }`}
              >
                <form
                  onSubmit={(e) => void handleSearchSubmit(e)}
                  className="flex flex-col sm:flex-row gap-2.5"
                >
                  <div className="relative flex-1">
                    <Search
                      className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 start-4 ${
                        isPink ? 'text-[#fff0f5]/75' : 'text-[#cbbda4]/65'
                      }`}
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchInput}
                      onFocus={() => {
                        window.setTimeout(scrollSearchIntoView, 120);
                        window.setTimeout(scrollSearchIntoView, 300);
                      }}
                      onChange={(e) => {
                        setSearchInput(e.target.value);
                        if (searchStatus !== 'idle') setSearchStatus('idle');
                      }}
                      placeholder={t.searchHandlePlaceholder}
                      dir="ltr"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="search"
                      data-testid="welcome-search-input"
                      className={`w-full h-11 ps-10 pe-4 rounded-2xl text-base sm:text-sm font-typewriter-mono ${
                        isPink
                          ? 'farah-glass-input'
                          : 'bg-[#191714] border border-white/10 text-[#f0e6d2] placeholder:text-[#9c907b] focus:outline-none focus:border-[#d7b679]'
                      }`}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searchStatus === 'searching' || !searchInput.trim()}
                    data-testid="welcome-search-submit-btn"
                    className={`min-h-[44px] px-5 rounded-2xl text-xs font-semibold disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 ${
                      isPink
                        ? 'farah-glass-btn-active'
                        : 'bg-[#d7b679] text-[#1d1b18] hover:bg-[#e3c78f]'
                    }`}
                  >
                    {searchStatus === 'searching' ? t.searchingLabel : t.searchBtn}
                  </button>
                </form>

                {searchStatus === 'found' && foundUser && (
                  <div
                    data-testid="welcome-found-user-card"
                    className={`rounded-2xl p-3.5 flex items-center justify-between gap-3 ${
                      isPink
                        ? 'farah-glass-card'
                        : 'bg-[#1a1814] border border-[#d7b679]/35'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ProfileAvatar
                        avatarUrl={foundUser.avatarUrl}
                        displayName={foundUser.displayName}
                        handle={foundUser.handle}
                        size="md"
                        theme={theme}
                      />
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold truncate ${
                            isPink ? 'text-[#fff9fb]' : 'text-[#f5ecdc]'
                          }`}
                        >
                          {foundUser.displayName}
                        </div>
                        <div
                          dir="ltr"
                          className={`text-xs font-typewriter-mono truncate text-start ${
                            isPink ? 'text-[#ffeef3]/85' : 'text-[#cbbda4]/80'
                          }`}
                        >
                          @{foundUser.handle}
                        </div>
                        {foundUser.bio && (
                          <p
                            className={`text-[11px] truncate mt-0.5 ${
                              isPink ? 'text-[#ffeaf0]/75' : 'text-[#cbbda4]/70'
                            }`}
                          >
                            {foundUser.bio}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleOpenFound()}
                      disabled={startingChat}
                      data-testid="welcome-start-direct-btn"
                      className={`min-h-[40px] px-4 rounded-2xl text-xs font-semibold flex items-center gap-2 shrink-0 whitespace-nowrap ${
                        isPink
                          ? 'farah-glass-btn-active'
                          : 'bg-[#d7b679] text-[#1d1b18] hover:bg-[#e3c78f]'
                      }`}
                    >
                      <Mail className="w-4 h-4 shrink-0" />
                      <span>{t.startCorrespondence}</span>
                    </button>
                  </div>
                )}

                {searchStatus === 'not_found' && (
                  <p className={`text-xs px-1 ${isPink ? 'text-[#fff4f7]' : 'text-amber-300/90'}`}>
                    {t.userNotFound}
                  </p>
                )}
                {searchStatus === 'self' && (
                  <p className={`text-xs px-1 ${isPink ? 'text-[#ffeef3]' : 'text-[#cbbda4]/80'}`}>
                    {t.selfSearchNotice}
                  </p>
                )}
                {searchStatus === 'invalid' && (
                  <p className={`text-xs px-1 ${isPink ? 'text-[#fff4f7]' : 'text-amber-300/90'}`}>
                    {t.invalidHandleError}
                  </p>
                )}
              </div>
            )}

            {/* Quiet Recent Letters Strip */}
            {directRooms.length > 0 && (
              <div className="space-y-2 pt-1">
                <div
                  className="text-xs font-medium px-1"
                  style={{ color: paperStyle.metaText }}
                >
                  {t.welcomeRecentTitle}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {directRooms.map((room) => {
                    const partner = resolvePartnerDisplay(room, currentUser.id, partnerProfiles);
                    const { hasUnread, unreadCount } = computeRoomUnreadInfo(
                      room,
                      currentUser.id,
                      null,
                      localReadState
                    );
                    const roomDraft = formatDraftPreview(roomDrafts[room.code] || '');
                    return (
                      <button
                        key={room.code}
                        type="button"
                        data-testid={`welcome-room-${room.code}`}
                        onClick={() => onSelectRoom(room.code)}
                        className={`text-start rounded-2xl px-3.5 py-3 transition-colors flex items-center gap-2.5 ${
                          isPink
                            ? `farah-glass-btn ${hasUnread ? 'ring-1 ring-white/70' : ''}`
                            : `bg-[#221f1b]/90 hover:bg-[#2a2722] text-[#ede3d2] border ${
                                hasUnread ? 'border-[#d7b679]/45' : 'border-[#e7dcc7]/12'
                              }`
                        }`}
                      >
                        <ProfileAvatar
                          avatarUrl={partner.avatarUrl}
                          displayName={partner.displayName}
                          handle={partner.handle}
                          size="sm"
                          theme={theme}
                        />
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-semibold truncate">
                              {partner.displayName}
                            </span>
                            {hasUnread && (
                              <span
                                data-testid={`welcome-room-unread-${room.code}`}
                                aria-label={`${unreadCount} ${t.unreadMessagesLabel}`}
                                className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-typewriter-mono font-bold tabular-nums inline-flex items-center justify-center shrink-0 ${
                                  isPink
                                    ? 'bg-[#fff2f6] text-[#6d223b]'
                                    : 'bg-[#d7b679] text-[#1d1b18]'
                                }`}
                              >
                                {unreadCount > 99 ? '99+' : unreadCount}
                              </span>
                            )}
                          </div>
                          {roomDraft ? (
                            <div
                              data-testid={`welcome-room-draft-${room.code}`}
                              className={`text-[11px] flex items-center gap-1.5 min-w-0 ${
                                isPink ? 'text-[#fff7fa]' : 'text-[#e5cfa4]'
                              }`}
                            >
                              <span
                                className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                                  isPink
                                    ? 'bg-white/25 text-white'
                                    : 'bg-[#d7b679]/20 text-[#e4c385]'
                                }`}
                              >
                                {t.draftLabel}
                              </span>
                              <span className="truncate">{roomDraft}</span>
                            </div>
                          ) : (
                            <span
                              className={`block text-[11px] font-typewriter-mono tabular-nums truncate ${
                                isPink ? 'text-[#ffeef3]/80' : 'text-[#cbbda4]/70'
                              }`}
                            >
                              {room.messageCount} · {formatStampDate(room.updatedAt)}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Physical Carriage Rod driven live by the Welcome Typewriter */}
      <div
        className="relative z-20 shrink-0 -mb-1.5"
        style={{
          background:
            lamp === 'daylight'
              ? 'transparent'
              : isPink
                ? lamp === 'cozy'
                  ? `radial-gradient(ellipse 220px 52px at 50% 45%, rgba(255, 240, 245, ${paper === 'obsidian' ? 0.12 : 0.22}) 0%, rgba(114, 48, 68, 0.34) 76%)`
                  : `radial-gradient(ellipse 220px 52px at 50% 45%, rgba(255, 240, 245, ${paper === 'obsidian' ? 0.06 : 0.12}) 0%, rgba(114, 48, 68, 0.18) 76%)`
                : lamp === 'cozy'
                  ? `radial-gradient(ellipse 220px 52px at 50% 45%, rgba(255, 248, 228, ${paper === 'obsidian' ? 0.08 : 0.16}) 0%, rgba(20, 17, 13, 0.48) 76%)`
                  : `radial-gradient(ellipse 220px 52px at 50% 45%, rgba(255, 248, 228, ${paper === 'obsidian' ? 0.04 : 0.09}) 0%, rgba(20, 17, 13, 0.24) 76%)`,
        }}
      >
        <CarriageBar
          ref={carriageRef}
          ratio={effectiveRatio}
          sheetWidth={sheetWidth}
          lampMode={lamp}
          liveBroadcast={false}
          isConnected={isConnected}
          isMarginWarning={false}
          theme={theme}
        />
      </div>

      {/* Lower Paper Apron + Signature Circular Options Button */}
      <div
        className={`relative z-10 shrink-0 px-4 sm:px-8 flex flex-col transition-all duration-300 ${
          isKeyboardOpen
            ? 'min-h-[48px] justify-center py-1'
            : 'pt-2.5 pb-[max(0.625rem,calc(0.25rem+env(safe-area-inset-bottom)*0.5))] sm:pb-3 justify-end'
        }`}
        style={{
          background:
            lamp === 'daylight'
              ? 'transparent'
              : isPink
                ? lamp === 'cozy'
                  ? 'radial-gradient(ellipse 260px 88px at 50% 0%, rgba(255, 242, 246, 0.16) 0%, rgba(114, 48, 68, 0.32) 74%)'
                  : 'radial-gradient(ellipse 260px 88px at 50% 0%, rgba(255, 242, 246, 0.08) 0%, rgba(114, 48, 68, 0.16) 74%)'
                : lamp === 'cozy'
                  ? 'radial-gradient(ellipse 260px 88px at 50% 0%, rgba(255, 248, 228, 0.06) 0%, rgba(20, 17, 13, 0.48) 74%)'
                  : 'radial-gradient(ellipse 260px 88px at 50% 0%, rgba(255, 248, 228, 0.03) 0%, rgba(20, 17, 13, 0.24) 74%)',
        }}
      >
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-5"
          style={{
            background: isPink
              ? 'linear-gradient(180deg, rgba(114,48,68,0.22) 0%, transparent 100%)'
              : 'linear-gradient(180deg, rgba(0,0,0,0.3) 0%, transparent 100%)',
          }}
        />
        <div className="relative z-20 mx-auto w-full max-w-[560px] flex items-center justify-end">
          <button
            type="button"
            onClick={onOpenOptions}
            aria-label={t.optionsTitle}
            data-testid="options-menu-btn"
            className={`min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center transition-colors shrink-0 ${
              isPink
                ? 'farah-glass-btn'
                : 'border border-[#efe5d1]/35 bg-[#766e5e]/60 text-[#efe5d1] shadow-lg backdrop-blur-sm hover:bg-[#897f6e]/75'
            }`}
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      </div>
    </section>
  );
};
