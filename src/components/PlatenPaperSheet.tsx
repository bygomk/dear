import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsLeft,
  ChevronsRight,
  CornerDownLeft,
  Home,
  Loader2,
  Menu,
  MoreHorizontal,
  Reply,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  AppTheme,
  InkColor,
  LampMode,
  MessageReplySnapshot,
  PaperStock,
  PartnerPublicProfile,
  PhotoRevealMode,
  RemoteTypingState,
  RoomDetail,
  RoomPresenceUser,
  StampedMessage,
  UserProfile,
} from '../types';
import { COPY } from '../utils/i18n';
import {
  processPolaroidImageFile,
  type ProcessedPolaroidImage,
} from '../utils/polaroidCrypto';
import { soundEngine } from '../utils/soundEngine';
import {
  buildReplySnapshot,
  clampCaretPosition,
  computeCarriagePosition,
  computeInkImpression,
  computeKeyAcousticProfile,
  detectTextDirection,
  findLastReadMessageId,
  findSearchMatchMessageIds,
  formatCharCounter,
  formatDayDividerLabel,
  formatStampTime,
  getLiveTypingInkColors,
  getMessageDayKey,
  getVisualCaretDelta,
  isTypingCursorFresh,
  MAX_MESSAGE_CHARS,
  normalizeSearchQuery,
  resolveParticipantInk,
  resolvePartnerDisplay,
  splitSearchHighlightParts,
  stepCaretByChar,
  stepCaretByWord,
  TYPING_CURSOR_STALE_MS,
} from '../utils/typewriter';
import { CarriageBar, type CarriageBarHandle } from './CarriageBar';
import { PolaroidPhotoCard } from './PolaroidPhotoCard';
import { ProfileAvatar } from './ProfileAvatar';

interface PlatenPaperSheetProps {
  room: RoomDetail;
  currentUser: UserProfile;
  partnerProfiles: Record<string, PartnerPublicProfile>;
  totalUnread: number;
  onSendMessage: (
    text: string,
    replyTo?: MessageReplySnapshot,
    photo?: ProcessedPolaroidImage
  ) => Promise<void> | void;
  onDraftBroadcast: (next: string) => void;
  savedDraft?: string;
  onSaveDraft?: (roomCode: string, next: string) => void;
  remoteTypings: RemoteTypingState[];
  presenceUsers: RoomPresenceUser[];
  participantInks: Record<string, InkColor>;
  paper: PaperStock;
  lamp: LampMode;
  inkColor: InkColor;
  soundEnabled: boolean;
  liveBroadcast: boolean;
  readReceiptsEnabled: boolean;
  photoRevealMode: PhotoRevealMode;
  onLoadPhoto: (roomCode: string, mediaId: string) => Promise<string>;
  language: AppLanguage;
  theme?: AppTheme;
  isConnected: boolean;
  onOpenOptions: () => void;
  onOpenSidebar: () => void;
  onGoHome: () => void;
  onDeleteMessage: (msg: StampedMessage) => void;
  onToggleHeartLike: (msg: StampedMessage) => void;
  onTogglePinMessage: (msg: StampedMessage) => void;
  onUnpinMessage: () => void;
  hasMoreMessages?: boolean;
  loadingOlderMessages?: boolean;
  onLoadOlderMessages?: () => void;
  onLoadAllMessages?: () => void;
  isKeyboardOpen: boolean;
}

function getPaperBaseStyle(paper: PaperStock, theme: AppTheme = 'classic') {
  if (theme === 'farah-pink-world') {
    switch (paper) {
      case 'cream':
        return {
          bg: '#f7e6eb',
          rollRim: '#d7a1b0',
          outerBg: '#b36f82',
          metaText: 'rgba(92, 33, 52, 0.72)',
          hudText: '#fff8fa',
        };
      case 'obsidian':
        return {
          bg: '#381e28',
          rollRim: '#27131b',
          outerBg: '#231017',
          metaText: 'rgba(255, 224, 234, 0.72)',
          hudText: '#fff4f7',
        };
      case 'kraft':
      default:
        return {
          bg: '#eccad3',
          rollRim: '#c68d9d',
          outerBg: '#a66276',
          metaText: 'rgba(86, 30, 48, 0.74)',
          hudText: '#fff8fa',
        };
    }
  }
  switch (paper) {
    case 'cream':
      return {
        bg: '#dfd5c0',
        rollRim: '#c7bca6',
        outerBg: '#23201b',
        metaText: 'rgba(42, 36, 28, 0.58)',
        hudText: '#ece3d3',
      };
    case 'obsidian':
      return {
        bg: '#262421',
        rollRim: '#1b1a17',
        outerBg: '#121110',
        metaText: 'rgba(225, 214, 195, 0.52)',
        hudText: '#e6dcc9',
      };
    case 'kraft':
    default:
      return {
        bg: '#bdb29d',
        rollRim: '#938977',
        outerBg: '#23201b',
        metaText: 'rgba(28, 24, 18, 0.62)',
        hudText: '#efe6d6',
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

const WaxHeartSealIcon: React.FC<{
  filled?: boolean;
  isPink?: boolean;
  size?: number;
}> = ({ filled = false, isPink = false, size = 15 }) => {
  if (!filled) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M12 2.4c1.3 0 2 .9 3.1 1.1 1.2.2 2.2-.3 3.2.5s.9 1.9 1.6 2.9c.7 1 1.8 1.5 1.8 2.8s-.9 2-1.1 3.1c-.2 1.2.3 2.2-.5 3.2s-1.9.9-2.9 1.6c-1 .7-1.5 1.8-2.8 1.8s-2-.9-3.1-1.1c-1.2-.2-2.2.3-3.2-.5s-.9-1.9-1.6-2.9c-.7-1-1.8-1.5-1.8-2.8s.9-2 1.1-3.1c.2-1.2-.3-2.2.5-3.2s1.9-.9 2.9-1.6c1-.7 1.5-1.8 2.8-1.8Z"
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinejoin="round"
        />
        <path
          d="M12 16.4s-4-2.55-4-5.15a2.25 2.25 0 0 1 4-1.38 2.25 2.25 0 0 1 4 1.38c0 2.6-4 5.15-4 5.15Z"
          stroke="currentColor"
          strokeWidth="1.45"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  const waxOuter = isPink ? '#b82553' : '#8b1a23';
  const waxInner = isPink ? '#d93f6f' : '#a8232f';
  const waxRim = isPink ? 'rgba(255, 232, 240, 0.45)' : 'rgba(247, 212, 198, 0.34)';
  const heartFill = isPink ? '#fff2f6' : '#f7dfd7';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_1.5px_2.5px_rgba(0,0,0,0.34)]"
    >
      <path
        d="M14 1.9c1.55 0 2.4 1.05 3.7 1.3 1.4.28 2.65-.35 3.8.65 1.15.95.95 2.25 1.85 3.4.85 1.15 2.15 1.7 2.15 3.25 0 1.5-1.05 2.4-1.3 3.7-.28 1.4.35 2.65-.65 3.8-.95 1.15-2.25.95-3.4 1.85-1.15.85-1.7 2.15-3.25 2.15-1.5 0-2.4-1.05-3.7-1.3-1.4-.28-2.65.35-3.8-.65-1.15-.95-.95-2.25-1.85-3.4-.85-1.15-2.15-1.7-2.15-3.25 0-1.5 1.05-2.4 1.3-3.7.28-1.4-.35-2.65.65-3.8.95-1.15 2.25-.95 3.4-1.85C11.75 3.05 12.45 1.9 14 1.9Z"
        fill={waxOuter}
      />
      <circle
        cx="14"
        cy="13.8"
        r="8.4"
        fill={waxInner}
        stroke={waxRim}
        strokeWidth="1.05"
      />
      <path
        d="M14 19.15s-4.55-2.85-4.55-5.75a2.52 2.52 0 0 1 4.55-1.5 2.52 2.52 0 0 1 4.55 1.5c0 2.9-4.55 5.75-4.55 5.75Z"
        fill={heartFill}
      />
    </svg>
  );
};

const PaperclipPinIcon: React.FC<{
  pinned?: boolean;
  size?: number;
}> = ({ pinned = false, size = 14 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 transition-transform ${pinned ? '-rotate-12 scale-105' : ''}`}
  >
    <path
      d="M15.75 6.75v9.25a3.75 3.75 0 0 1-7.5 0V6.5a2.5 2.5 0 0 1 5 0v8.75a1.25 1.25 0 0 1-2.5 0V7.5"
      stroke="currentColor"
      strokeWidth={pinned ? '2.05' : '1.65'}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

function renderHighlightedSegments(
  text: string,
  searchQuery: string,
  isPink: boolean,
  paper: PaperStock
): React.ReactNode {
  const parts = splitSearchHighlightParts(text, searchQuery);
  const markClass = isPink
    ? 'bg-white/45 text-inherit rounded-[2px] px-[1.5px] shadow-[0_0_0_1px_rgba(255,255,255,0.35)]'
    : paper === 'obsidian'
      ? 'bg-[#d7b679]/35 text-inherit rounded-[2px] px-[1.5px]'
      : 'bg-[#d7b679]/55 text-inherit rounded-[2px] px-[1.5px]';

  return parts.map((part, idx) =>
    part.match ? (
      <mark key={idx} className={markClass}>
        {part.text}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part.text}</React.Fragment>
    )
  );
}

const InkText: React.FC<{
  text: string;
  seed: number;
  color: string;
  align?: 'left' | 'right';
  showCursor?: boolean;
  live?: boolean;
  searchQuery?: string;
  isPink?: boolean;
  paper?: PaperStock;
}> = React.memo(
  ({
    text,
    seed,
    color,
    align,
    showCursor = false,
    live = false,
    searchQuery = '',
    isPink = false,
    paper = 'kraft',
  }) => {
    const lines = text.split('\n');
    const cleanSearch = normalizeSearchQuery(searchQuery);
    const useStrikeJitter = !live && !cleanSearch && text.length <= 420;
    const alignClass = align === 'right' ? 'text-right' : align === 'left' ? 'text-left' : '';
    const stampClass = live ? 'ink-stamp-live' : 'ink-stamp';

    return (
      <div className="space-y-0.5">
        {lines.map((line, lineIdx) => {
          const dir = detectTextDirection(line);
          const fontClass =
            dir === 'rtl'
              ? 'font-typewriter-ar'
              : 'font-typewriter-en text-[13.5px] leading-[1.46]';
          const isLastLine = lineIdx === lines.length - 1;

          if (!line) {
            const emptyJustify =
              align === 'right' ? 'justify-end' : align === 'left' ? 'justify-start' : '';
            return (
              <div
                key={lineIdx}
                className={`h-5 flex items-center ${emptyJustify}`}
                dir={align ? 'ltr' : dir}
              >
                {showCursor && isLastLine && (
                  <span
                    className="inline-block w-[2px] h-[14px] animate-pulse"
                    style={{ backgroundColor: color }}
                  />
                )}
              </div>
            );
          }

          const tokens = useStrikeJitter ? line.split(/(\s+)/) : [];
          let charOffset = lineIdx * 40;

          return (
            <p
              key={lineIdx}
              dir={dir}
              className={`${fontClass} ${alignClass} ${stampClass} break-words whitespace-pre-wrap`}
              style={{ color }}
            >
              {cleanSearch
                ? renderHighlightedSegments(line, cleanSearch, isPink, paper)
                : useStrikeJitter && dir === 'ltr'
                  ? tokens.map((token, tIdx) => {
                      const startOffset = charOffset;
                      charOffset += token.length;
                      if (/^\s+$/.test(token)) {
                        return <span key={tIdx}>{token}</span>;
                      }
                      const chars = Array.from(token);
                      return (
                        <span key={tIdx} className="inline-block whitespace-nowrap">
                          {chars.map((ch, cIdx) => {
                            const imp = computeInkImpression(startOffset + cIdx, seed);
                            return (
                              <span
                                key={cIdx}
                                style={{
                                  opacity: imp.opacity,
                                  display: 'inline-block',
                                  transform: `translateY(${imp.offsetY}px)`,
                                }}
                              >
                                {ch}
                              </span>
                            );
                          })}
                        </span>
                      );
                    })
                  : useStrikeJitter && dir === 'rtl'
                    ? tokens.map((token, tIdx) => {
                        const startOffset = charOffset;
                        charOffset += token.length;
                        if (/^\s+$/.test(token)) {
                          return <span key={tIdx}>{token}</span>;
                        }
                        const imp = computeInkImpression(startOffset + tIdx, seed);
                        return (
                          <span
                            key={tIdx}
                            className="inline-block"
                            style={{
                              opacity: imp.opacity,
                              transform: `translateY(${imp.offsetY}px)`,
                            }}
                          >
                            {token}
                          </span>
                        );
                      })
                    : line}
              {showCursor && isLastLine && (
                <span
                  className="inline-block w-[2px] h-[13.5px] align-middle animate-pulse ms-0.5"
                  style={{ backgroundColor: color }}
                />
              )}
            </p>
          );
        })}
      </div>
    );
  }
);

InkText.displayName = 'InkText';

const StampedMessageView: React.FC<{
  msg: StampedMessage;
  resolvedInk: InkColor;
  paper: PaperStock;
  theme: AppTheme;
  idx: number;
  currentUserId: string;
  isMine: boolean;
  isTwoSided: boolean;
  isLastRead: boolean;
  isHighlighted: boolean;
  isPinned: boolean;
  isMorphingFromTyping: boolean;
  searchQuery: string;
  language: AppLanguage;
  photoRevealMode: PhotoRevealMode;
  soundEnabled: boolean;
  onLoadPhoto: (roomCode: string, mediaId: string) => Promise<string>;
  onReplyMessage: (msg: StampedMessage) => void;
  onJumpToMessage: (messageId: string) => void;
  onDeleteMessage: (msg: StampedMessage) => void;
  onToggleHeartLike: (msg: StampedMessage) => void;
  onTogglePinMessage: (msg: StampedMessage) => void;
  registerMessageEl: (messageId: string, el: HTMLElement | null) => void;
}> = React.memo(({
  msg,
  resolvedInk,
  paper,
  theme,
  idx,
  currentUserId,
  isMine,
  isTwoSided,
  isLastRead,
  isHighlighted,
  isPinned,
  isMorphingFromTyping,
  searchQuery,
  language,
  photoRevealMode,
  soundEnabled,
  onLoadPhoto,
  onReplyMessage,
  onJumpToMessage,
  onDeleteMessage,
  onToggleHeartLike,
  onTogglePinMessage,
  registerMessageEl,
}) => {
  const base = getPaperBaseStyle(paper, theme);
  const isPink = theme === 'farah-pink-world';
  const inkHex = getInkHex(resolvedInk, paper, theme);
  const msgDir = msg.text.trim()
    ? detectTextDirection(msg.text)
    : language === 'ar'
      ? 'rtl'
      : 'ltr';
  const t = COPY[language];
  const lastTapAtRef = useRef<number>(0);

  const likedBy = msg.likedBy ?? [];
  const likeCount = likedBy.length;
  const isLikedByMe = likedBy.includes(currentUserId);
  const heartActionLabel = isLikedByMe ? t.unlikeMessageLabel : t.likeMessageLabel;
  const pinActionLabel = isPinned ? t.unpinMessageLabel : t.pinMessageLabel;
  const pinActiveColor = isPink
    ? '#b82553'
    : paper === 'obsidian'
      ? '#e2c284'
      : '#856028';

  const handlePinClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (soundEnabled) {
      soundEngine.playRulerTick();
    }
    onTogglePinMessage(msg);
  };

  const triggerHeartToggle = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (soundEnabled) {
      soundEngine.playRulerTick();
    }
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(6);
      }
    } catch {
      // ignore unsupported vibration errors
    }
    onToggleHeartLike(msg);
  };

  const handleMessageCardClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        'button, a, input, textarea, [data-testid="polaroid-photo-card"], [data-testid="quoted-reply-preview"]'
      )
    ) {
      return;
    }
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    if (sel && sel.toString().trim().length > 0) {
      return;
    }
    const now = Date.now();
    if (now - lastTapAtRef.current <= 300) {
      lastTapAtRef.current = 0;
      e.stopPropagation();
      triggerHeartToggle();
    } else {
      lastTapAtRef.current = now;
    }
  };

  const quoteDir = msg.replyTo ? detectTextDirection(msg.replyTo.text) : msgDir;
  const quoteBgClass = isPink
    ? 'bg-white/25'
    : paper === 'obsidian'
      ? 'bg-white/[0.06]'
      : 'bg-black/[0.05]';
  const highlightRing = isHighlighted
    ? isPink
      ? 'ring-2 ring-white/75 bg-white/20 rounded-xl px-2 py-1 -mx-2 -my-1'
      : paper === 'obsidian'
        ? 'ring-2 ring-[#d7b679]/65 bg-[#d7b679]/10 rounded-xl px-2 py-1 -mx-2 -my-1'
        : 'ring-2 ring-[#8a652d]/50 bg-[#d7b679]/20 rounded-xl px-2 py-1 -mx-2 -my-1'
    : '';

  const waxSealBadge = likeCount > 0 ? (
    <div
      dir="ltr"
      className={`mt-1 flex items-center ${
        !isTwoSided
          ? 'justify-start'
          : isMine
            ? 'justify-end'
            : 'justify-start'
      }`}
    >
      <button
        type="button"
        data-testid={`wax-heart-seal-${msg.id}`}
        aria-label={heartActionLabel}
        title={heartActionLabel}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => triggerHeartToggle(e)}
        className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 transition-transform active:scale-90 hover:scale-105 ${
          isPink
            ? 'bg-white/30 border border-white/45'
            : paper === 'obsidian'
              ? 'bg-black/35 border border-[#f2c8cc]/20'
              : 'bg-[#fff7f4]/60 border border-[#7d1822]/20'
        }`}
      >
        <WaxHeartSealIcon filled isPink={isPink} size={18} />
        {likeCount > 1 && (
          <span
            className="text-[10.5px] font-typewriter-mono font-bold tabular-nums leading-none pe-0.5"
            style={{
              color: isPink ? '#80173a' : paper === 'obsidian' ? '#f7d8d2' : '#7b1922',
            }}
          >
            {likeCount}
          </span>
        )}
      </button>
    </div>
  ) : null;

  const quotedBlock = msg.replyTo ? (
    <button
      type="button"
      data-testid="quoted-reply-preview"
      aria-label={t.jumpToQuotedLabel}
      title={t.jumpToQuotedLabel}
      dir={quoteDir}
      onClick={(e) => {
        e.stopPropagation();
        if (msg.replyTo?.messageId) {
          onJumpToMessage(msg.replyTo.messageId);
        }
      }}
      className={`mb-1.5 w-full max-w-full rounded-lg border-s-2 px-2 py-1 text-start transition-colors hover:opacity-100 ${quoteBgClass}`}
      style={{ borderColor: `${inkHex}66` }}
    >
      <div
        className="text-[10.5px] font-typewriter-mono font-semibold truncate opacity-85"
        style={{ color: inkHex }}
      >
        {msg.replyTo.senderName}
      </div>
      <p
        className={`text-[12px] leading-snug line-clamp-2 opacity-80 ${
          quoteDir === 'rtl' ? 'font-typewriter-ar !text-[12px] !leading-snug' : 'font-typewriter-en'
        }`}
        style={{ color: inkHex }}
      >
        {searchQuery
          ? renderHighlightedSegments(msg.replyTo.text, searchQuery, isPink, paper)
          : msg.replyTo.text}
      </p>
    </button>
  ) : null;

  if (!isTwoSided) {
    return (
      <div className="group flex w-full py-1.5" dir={msgDir}>
        <article
          ref={(el) => registerMessageEl(msg.id, el)}
          onClick={handleMessageCardClick}
          className={`relative w-full border-s-[1.5px] ps-2.5 transition-all duration-300 ${highlightRing}`}
          style={{ borderColor: `${inkHex}48` }}
          dir={msgDir}
          data-testid="stamped-message"
          data-side="notes"
          data-ink={resolvedInk}
        >
          <div
            className="mb-0.5 flex items-center justify-between gap-2 text-[11px] font-typewriter-mono tabular-nums select-none"
            style={{ color: base.metaText }}
          >
            <span>{formatStampTime(msg.createdAt)}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid={`pin-msg-btn-${msg.id}`}
                aria-label={pinActionLabel}
                aria-pressed={isPinned}
                title={pinActionLabel}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handlePinClick}
                className={`p-1 -m-1 rounded-lg transition-all active:scale-90 ${
                  isPinned
                    ? 'opacity-100'
                    : 'opacity-55 lg:opacity-35 lg:group-hover:opacity-85 hover:!opacity-100 focus:!opacity-100'
                }`}
                style={{ color: isPinned ? pinActiveColor : base.metaText }}
              >
                <PaperclipPinIcon pinned={isPinned} size={14} />
              </button>
              <button
                type="button"
                data-testid={`like-msg-btn-${msg.id}`}
                aria-label={heartActionLabel}
                aria-pressed={isLikedByMe}
                title={heartActionLabel}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => triggerHeartToggle(e)}
                className={`p-1 -m-1 rounded-lg transition-all active:scale-90 ${
                  isLikedByMe
                    ? 'opacity-100'
                    : 'opacity-55 lg:opacity-35 lg:group-hover:opacity-85 hover:!opacity-100 focus:!opacity-100'
                }`}
                style={{
                  color: isLikedByMe
                    ? isPink
                      ? '#c42655'
                      : '#9a202b'
                    : base.metaText,
                }}
              >
                <WaxHeartSealIcon filled={isLikedByMe} isPink={isPink} size={15} />
              </button>
              <button
                type="button"
                data-testid={`reply-msg-btn-${msg.id}`}
                aria-label={t.replyMessageLabel}
                title={t.replyMessageLabel}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  onReplyMessage(msg);
                }}
                className="p-1 -m-1 rounded-lg opacity-55 lg:opacity-35 lg:group-hover:opacity-85 hover:!opacity-100 focus:!opacity-100 transition-opacity"
                style={{ color: base.metaText }}
              >
                <Reply className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                data-testid={`delete-msg-btn-${msg.id}`}
                aria-label={t.deleteMessageLabel}
                title={t.deleteMessageLabel}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteMessage(msg);
                }}
                className="p-1 -m-1 rounded-lg opacity-55 lg:opacity-35 lg:group-hover:opacity-85 hover:!opacity-100 focus:!opacity-100 transition-opacity"
                style={{ color: base.metaText }}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {quotedBlock}
          {msg.photo && (
            <div className="flex w-full justify-start">
              <PolaroidPhotoCard
                roomCode={msg.roomCode}
                photo={msg.photo}
                caption={msg.text}
                inkHex={inkHex}
                paper={paper}
                theme={theme}
                language={language}
                revealMode={photoRevealMode}
                soundEnabled={soundEnabled}
                seed={idx + 17}
                isMine={isMine}
                onLoadPhoto={onLoadPhoto}
              />
            </div>
          )}
          {msg.text.trim().length > 0 && (
            <InkText
              text={msg.text}
              seed={idx + 17}
              color={inkHex}
              searchQuery={searchQuery}
              isPink={isPink}
              paper={paper}
            />
          )}
          {waxSealBadge}
        </article>
      </div>
    );
  }

  const rowGutterClass = isMine
    ? 'justify-end pl-20 sm:pl-28'
    : 'justify-start pr-20 sm:pr-28';
  const marginRuleClass = isMine
    ? 'border-r-[1.5px] pr-2.5'
    : 'border-l-[1.5px] pl-2.5';

  return (
    <div className={`group flex w-full py-1.5 ${rowGutterClass}`} dir="ltr">
      <article
        ref={(el) => registerMessageEl(msg.id, el)}
        onClick={handleMessageCardClick}
        className={`relative w-fit max-w-full transition-all duration-300 ${marginRuleClass} ${highlightRing} ${
          isMorphingFromTyping ? 'animate-typing-to-message' : ''
        }`}
        style={{ borderColor: `${inkHex}48` }}
        dir={msgDir}
        data-testid="stamped-message"
        data-side={isMine ? 'mine' : 'partner'}
        data-ink={resolvedInk}
      >
        <div
          className={`mb-0.5 flex items-center gap-1.5 text-[11px] font-typewriter-mono tabular-nums select-none ${
            isMine ? 'justify-end' : 'justify-start'
          }`}
          dir="ltr"
          style={{ color: base.metaText }}
        >
          <button
            type="button"
            data-testid={`pin-msg-btn-${msg.id}`}
            aria-label={pinActionLabel}
            aria-pressed={isPinned}
            title={pinActionLabel}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handlePinClick}
            className={`p-1 -m-0.5 rounded-lg transition-all active:scale-90 ${
              isPinned
                ? 'opacity-100'
                : 'opacity-55 lg:opacity-35 lg:group-hover:opacity-85 hover:!opacity-100 focus:!opacity-100'
            }`}
            style={{ color: isPinned ? pinActiveColor : base.metaText }}
          >
            <PaperclipPinIcon pinned={isPinned} size={13} />
          </button>
          <button
            type="button"
            data-testid={`like-msg-btn-${msg.id}`}
            aria-label={heartActionLabel}
            aria-pressed={isLikedByMe}
            title={heartActionLabel}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => triggerHeartToggle(e)}
            className={`p-1 -m-0.5 rounded-lg transition-all active:scale-90 ${
              isLikedByMe
                ? 'opacity-100'
                : 'opacity-55 lg:opacity-35 lg:group-hover:opacity-85 hover:!opacity-100 focus:!opacity-100'
            }`}
            style={{
              color: isLikedByMe
                ? isPink
                  ? '#c42655'
                  : '#9a202b'
                : base.metaText,
            }}
          >
            <WaxHeartSealIcon filled={isLikedByMe} isPink={isPink} size={14} />
          </button>
          <button
            type="button"
            data-testid={`reply-msg-btn-${msg.id}`}
            aria-label={t.replyMessageLabel}
            title={t.replyMessageLabel}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              onReplyMessage(msg);
            }}
            className="p-1 -m-0.5 rounded-lg opacity-55 lg:opacity-35 lg:group-hover:opacity-85 hover:!opacity-100 focus:!opacity-100 transition-opacity"
            style={{ color: base.metaText }}
          >
            <Reply className="w-3 h-3" />
          </button>
          {isMine && (
            <button
              type="button"
              data-testid={`delete-msg-btn-${msg.id}`}
              aria-label={t.deleteMessageLabel}
              title={t.deleteMessageLabel}
              onClick={(e) => {
                e.stopPropagation();
                onDeleteMessage(msg);
              }}
              className="p-1 -m-0.5 me-0.5 rounded-lg opacity-55 lg:opacity-35 lg:group-hover:opacity-85 hover:!opacity-100 focus:!opacity-100 transition-opacity"
              style={{ color: base.metaText }}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
          {isMine && (
            <span className="opacity-70">{language === 'ar' ? '(أنت)' : '(You)'}</span>
          )}
          <span className="font-semibold" style={{ color: inkHex, opacity: 0.88 }}>
            {msg.senderName}
          </span>
          <span aria-hidden="true">·</span>
          <span>{formatStampTime(msg.createdAt)}</span>
        </div>
        {quotedBlock}
        {msg.photo && (
          <div dir="ltr" className={`flex w-full ${isMine ? 'justify-end' : 'justify-start'}`}>
            <PolaroidPhotoCard
              roomCode={msg.roomCode}
              photo={msg.photo}
              caption={msg.text}
              inkHex={inkHex}
              paper={paper}
              theme={theme}
              language={language}
              revealMode={photoRevealMode}
              soundEnabled={soundEnabled}
              seed={idx + 17}
              isMine={isMine}
              onLoadPhoto={onLoadPhoto}
            />
          </div>
        )}
        {msg.text.trim().length > 0 && (
          <InkText
            text={msg.text}
            seed={idx + 17}
            color={inkHex}
            align={isMine ? 'right' : 'left'}
            searchQuery={searchQuery}
            isPink={isPink}
            paper={paper}
          />
        )}
        {waxSealBadge}
        {isLastRead && (
          <div
            data-testid="read-receipt-badge"
            dir={language === 'ar' ? 'rtl' : 'ltr'}
            className="mt-0.5 text-right text-[10.5px] font-typewriter-mono opacity-80 select-none"
            style={{ color: base.metaText }}
          >
            {t.readReceiptSeen}
          </div>
        )}
      </article>
    </div>
  );
});

StampedMessageView.displayName = 'StampedMessageView';

const MessageTranscript: React.FC<{
  messages: StampedMessage[];
  participantInks: Record<string, InkColor>;
  paper: PaperStock;
  theme: AppTheme;
  currentUserId: string;
  isTwoSided: boolean;
  lastReadMessageId: string | null;
  highlightedMessageId: string | null;
  pinnedMessageId: string | null;
  morphingMessageId: string | null;
  searchQuery: string;
  language: AppLanguage;
  photoRevealMode: PhotoRevealMode;
  soundEnabled: boolean;
  onLoadPhoto: (roomCode: string, mediaId: string) => Promise<string>;
  onReplyMessage: (msg: StampedMessage) => void;
  onJumpToMessage: (messageId: string) => void;
  onDeleteMessage: (msg: StampedMessage) => void;
  onToggleHeartLike: (msg: StampedMessage) => void;
  onTogglePinMessage: (msg: StampedMessage) => void;
  registerMessageEl: (messageId: string, el: HTMLElement | null) => void;
}> = React.memo(({
  messages,
  participantInks,
  paper,
  theme,
  currentUserId,
  isTwoSided,
  lastReadMessageId,
  highlightedMessageId,
  pinnedMessageId,
  morphingMessageId,
  searchQuery,
  language,
  photoRevealMode,
  soundEnabled,
  onLoadPhoto,
  onReplyMessage,
  onJumpToMessage,
  onDeleteMessage,
  onToggleHeartLike,
  onTogglePinMessage,
  registerMessageEl,
}) => {
  const base = getPaperBaseStyle(paper, theme);
  return (
    <div className="space-y-3.5">
      {messages.map((msg, idx) => {
        const dayKey = getMessageDayKey(msg.createdAt);
        const prevDayKey = idx > 0 ? getMessageDayKey(messages[idx - 1].createdAt) : null;
        const showDayDivider = dayKey !== prevDayKey;
        const dayLabel = showDayDivider ? formatDayDividerLabel(msg.createdAt, language) : '';
        const resolvedInk = resolveParticipantInk(
          msg.senderId,
          msg.inkColor,
          participantInks
        );
        return (
          <React.Fragment key={msg.id}>
            {showDayDivider && (
              <div
                role="separator"
                aria-label={dayLabel}
                data-testid="day-divider"
                data-day={dayKey}
                dir={language === 'ar' ? 'rtl' : 'ltr'}
                className="flex items-center gap-3 pt-2 pb-1 select-none"
              >
                <span
                  className="h-px flex-1 opacity-35"
                  style={{ backgroundColor: base.metaText }}
                />
                <span
                  className="text-[11px] font-typewriter-mono tabular-nums tracking-wide shrink-0"
                  style={{ color: base.metaText }}
                >
                  {dayLabel}
                </span>
                <span
                  className="h-px flex-1 opacity-35"
                  style={{ backgroundColor: base.metaText }}
                />
              </div>
            )}
            <StampedMessageView
              msg={msg}
              resolvedInk={resolvedInk}
              paper={paper}
              theme={theme}
              idx={idx}
              currentUserId={currentUserId}
              isMine={msg.senderId === currentUserId}
              isTwoSided={isTwoSided}
              isLastRead={lastReadMessageId === msg.id}
              isHighlighted={highlightedMessageId === msg.id}
              isPinned={pinnedMessageId === msg.id}
              isMorphingFromTyping={morphingMessageId === msg.id}
              searchQuery={searchQuery}
              language={language}
              photoRevealMode={photoRevealMode}
              soundEnabled={soundEnabled}
              onLoadPhoto={onLoadPhoto}
              onReplyMessage={onReplyMessage}
              onJumpToMessage={onJumpToMessage}
              onDeleteMessage={onDeleteMessage}
              onToggleHeartLike={onToggleHeartLike}
              onTogglePinMessage={onTogglePinMessage}
              registerMessageEl={registerMessageEl}
            />
          </React.Fragment>
        );
      })}
    </div>
  );
});

MessageTranscript.displayName = 'MessageTranscript';

const PaperBackdropEffects: React.FC<{ isPink?: boolean }> = React.memo(({ isPink = false }) => (
  <>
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
  </>
));

PaperBackdropEffects.displayName = 'PaperBackdropEffects';

const LampSpreadOverlays: React.FC<{
  lamp: LampMode;
  paper: PaperStock;
  theme: AppTheme;
  sheetWidth: number;
  isKeyboardOpen: boolean;
}> = React.memo(({ lamp, paper, theme, sheetWidth, isKeyboardOpen }) => {
  if (lamp === 'daylight') return null;
  const isPink = theme === 'farah-pink-world';
  const dimAlpha = lamp === 'cozy' ? (isPink ? 0.34 : 0.48) : (isPink ? 0.18 : 0.24);
  const glowAlpha =
    paper === 'obsidian'
      ? lamp === 'cozy'
        ? 0.18
        : 0.1
      : lamp === 'cozy'
        ? 0.44
        : 0.24;
  const domeRx = Math.round(Math.min(sheetWidth * 0.96, 540));
  const domeRy = isKeyboardOpen ? 310 : 440;
  const filamentRx = Math.round(Math.min(sheetWidth * 0.62, 320));
  const shadeRgb = isPink ? '114,48,68' : '20,17,13';
  const glowCore = isPink ? '255, 242, 246' : '255, 248, 228';
  const glowMid = isPink ? '248, 205, 219' : '246, 222, 174';

  return (
    <>
      <div
        className="pointer-events-none absolute inset-0 z-10 transform-gpu"
        style={{
          background: `radial-gradient(ellipse ${domeRx}px ${domeRy}px at 50% 104%, rgba(${shadeRgb},0) 0%, rgba(${shadeRgb},${dimAlpha * 0.12}) 48%, rgba(${shadeRgb},${dimAlpha * 0.78}) 82%, rgba(${shadeRgb},${dimAlpha}) 100%)`,
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 z-10 transform-gpu"
        style={{
          background: `conic-gradient(from 290deg at 50% 106%, rgba(${shadeRgb},${dimAlpha * 0.52}) 0deg, rgba(${shadeRgb},${dimAlpha * 0.22}) 22deg, rgba(${shadeRgb},${dimAlpha * 0.04}) 48deg, rgba(${shadeRgb},0) 70deg, rgba(${shadeRgb},${dimAlpha * 0.04}) 92deg, rgba(${shadeRgb},${dimAlpha * 0.22}) 118deg, rgba(${shadeRgb},${dimAlpha * 0.52}) 140deg, rgba(${shadeRgb},${dimAlpha * 0.52}) 360deg)`,
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 z-10 transform-gpu"
        style={{
          background: `radial-gradient(ellipse ${filamentRx}px 145px at 50% 100%, rgba(${glowCore}, ${glowAlpha}) 0%, rgba(${glowMid}, ${glowAlpha * 0.42}) 48%, transparent 88%)`,
        }}
      />
    </>
  );
});

LampSpreadOverlays.displayName = 'LampSpreadOverlays';

export const PlatenPaperSheet: React.FC<PlatenPaperSheetProps> = ({
  room,
  currentUser,
  partnerProfiles,
  totalUnread,
  onSendMessage,
  onDraftBroadcast,
  savedDraft = '',
  onSaveDraft,
  remoteTypings,
  presenceUsers,
  participantInks,
  paper,
  lamp,
  inkColor,
  soundEnabled,
  liveBroadcast,
  readReceiptsEnabled,
  photoRevealMode,
  onLoadPhoto,
  language,
  theme = 'classic',
  isConnected,
  onOpenOptions,
  onOpenSidebar,
  onGoHome,
  onDeleteMessage,
  onToggleHeartLike,
  onTogglePinMessage,
  onUnpinMessage,
  hasMoreMessages = false,
  loadingOlderMessages = false,
  onLoadOlderMessages,
  onLoadAllMessages,
  isKeyboardOpen,
}) => {
  const t = COPY[language];
  const isPink = theme === 'farah-pink-world';
  const [draft, setDraft] = useState(() => savedDraft);
  const [caretPos, setCaretPos] = useState(() => savedDraft.length);
  const [replyingTo, setReplyingTo] = useState<MessageReplySnapshot | null>(null);
  const [pendingPhoto, setPendingPhoto] = useState<ProcessedPolaroidImage | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [sendingPhoto, setSendingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [morphingMessageId, setMorphingMessageId] = useState<string | null>(null);
  const [partnerTypingObservedAt, setPartnerTypingObservedAt] = useState<number>(0);
  const [typingExpiryTick, setTypingExpiryTick] = useState<number>(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLElement | null>(null);
  const carriageRef = useRef<CarriageBarHandle | null>(null);
  const messageElRefs = useRef<Record<string, HTMLElement | null>>({});
  const highlightTimerRef = useRef<number | null>(null);
  const scrollSettleTimersRef = useRef<number[]>([]);
  const initialSettleUntilRef = useRef<number>(Date.now() + 650);
  const prevTranscriptMetricsRef = useRef<{
    roomCode: string;
    firstMsgId: string | null;
    count: number;
    scrollHeight: number;
  }>({
    roomCode: room.code,
    firstMsgId: room.messages[0]?.id ?? null,
    count: room.messages.length,
    scrollHeight: 0,
  });
  const bellLineRef = useRef<number>(-1);
  const lastStrikeAtRef = useRef<number>(0);
  const keyDownHandledAtRef = useRef<number>(0);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const caretRepeatTimeoutRef = useRef<number | null>(null);
  const caretRepeatIntervalRef = useRef<number | null>(null);
  const pendingPhotoUrlRef = useRef<string | null>(null);
  const draftStateRef = useRef<{ draft: string; caretPos: number }>({
    draft: savedDraft,
    caretPos: savedDraft.length,
  });
  const savedDraftRef = useRef<string>(savedDraft);
  savedDraftRef.current = savedDraft;
  const activeRoomCodeRef = useRef<string>(room.code);
  const userEditedRoomRef = useRef<boolean>(false);
  const prevKeyboardOpenRef = useRef<boolean>(isKeyboardOpen);
  const lastSeenPartnerTypingTsRef = useRef<number>(0);
  const partnerWasTypingAtRef = useRef<number>(0);
  const prevLatestMsgTrackRef = useRef<{ roomCode: string; id: string }>({
    roomCode: room.code,
    id: room.messages[room.messages.length - 1]?.id ?? '',
  });
  const morphTimerRef = useRef<number | null>(null);
  const pendingJumpMessageIdRef = useRef<string | null>(null);
  const [isPaperFolded, setIsPaperFolded] = useState<boolean>(isKeyboardOpen);
  const [sheetWidth, setSheetWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390
  );
  const paperStyle = getPaperBaseStyle(paper, theme);
  const activeInkHex = getInkHex(inkColor, paper, theme);

  const clearPendingPhoto = useCallback(() => {
    setPendingPhoto((prev) => {
      if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      pendingPhotoUrlRef.current = null;
      return null;
    });
    setPhotoError(null);
  }, []);

  useEffect(() => {
    activeRoomCodeRef.current = room.code;
    userEditedRoomRef.current = false;
    initialSettleUntilRef.current = Date.now() + 650;
    const restored = savedDraftRef.current;
    setDraft(restored);
    setCaretPos(restored.length);
    setReplyingTo(null);
    clearPendingPhoto();
    setHighlightedMessageId(null);
    setMorphingMessageId(null);
    setPartnerTypingObservedAt(0);
    lastSeenPartnerTypingTsRef.current = 0;
    partnerWasTypingAtRef.current = 0;
    pendingJumpMessageIdRef.current = null;
    if (morphTimerRef.current !== null) {
      window.clearTimeout(morphTimerRef.current);
      morphTimerRef.current = null;
    }
    setSearchOpen(false);
    setSearchQuery('');
    setActiveMatchIdx(0);
    bellLineRef.current = -1;
    setIsPaperFolded(false);
  }, [room.code, clearPendingPhoto]);

  useEffect(() => {
    if (!userEditedRoomRef.current && draft === '' && savedDraft !== '') {
      setDraft(savedDraft);
      setCaretPos(savedDraft.length);
    }
  }, [savedDraft, draft]);

  useEffect(() => {
    const wasOpen = prevKeyboardOpenRef.current;
    prevKeyboardOpenRef.current = isKeyboardOpen;
    if (!wasOpen && isKeyboardOpen) {
      setIsPaperFolded(true);
    } else if (wasOpen && !isKeyboardOpen) {
      setIsPaperFolded(false);
      textareaRef.current?.blur();
    }
  }, [isKeyboardOpen]);

  useEffect(() => {
    void soundEngine.preloadBuffers();
  }, []);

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

  const isNotes = room.kind === 'notes';
  const isTwoSided = !isNotes;
  const resolvedPartner = isNotes
    ? null
    : resolvePartnerDisplay(room, currentUser.id, partnerProfiles);
  const partnerId = resolvedPartner?.partnerId || undefined;
  const partnerName = isNotes
    ? t.notesTitle
    : resolvedPartner?.displayName ||
      (language === 'ar' && room.titleAr ? room.titleAr : room.title);
  const partnerHandle = resolvedPartner?.handle || undefined;
  const partnerAvatarUrl = resolvedPartner?.avatarUrl || '';
  const partnerReadAt = partnerId ? (room.readCursors?.[partnerId] ?? 0) : 0;
  const lastReadMessageId = useMemo(
    () =>
      findLastReadMessageId(
        room.messages,
        currentUser.id,
        partnerReadAt,
        readReceiptsEnabled && isTwoSided
      ),
    [room.messages, currentUser.id, partnerReadAt, readReceiptsEnabled, isTwoSided]
  );

  // If local user hasn't typed yet and a remote partner is typing live,
  // follow the remote writer's carriage across the paper.
  const activeRemote = remoteTypings[0];
  const partnerTypingCloudMs = isTwoSided && partnerId ? (room.typingCursors?.[partnerId] ?? 0) : 0;

  useEffect(() => {
    if (!isTwoSided || !partnerId || partnerTypingCloudMs <= 0) {
      lastSeenPartnerTypingTsRef.current = 0;
      setPartnerTypingObservedAt(0);
      return;
    }
    if (partnerTypingCloudMs !== lastSeenPartnerTypingTsRef.current) {
      lastSeenPartnerTypingTsRef.current = partnerTypingCloudMs;
      const now = Date.now();
      partnerWasTypingAtRef.current = now;
      setPartnerTypingObservedAt(now);
    }
  }, [isTwoSided, partnerId, partnerTypingCloudMs]);

  useEffect(() => {
    if (activeRemote) {
      partnerWasTypingAtRef.current = Date.now();
    }
  }, [activeRemote]);

  useEffect(() => {
    if (partnerTypingObservedAt <= 0) return;
    const elapsed = Date.now() - partnerTypingObservedAt;
    const remaining = Math.max(80, TYPING_CURSOR_STALE_MS - elapsed + 40);
    const timer = window.setTimeout(() => {
      setTypingExpiryTick((n) => n + 1);
      setPartnerTypingObservedAt(0);
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [partnerTypingObservedAt]);

  void typingExpiryTick;
  const isPartnerTypingCloud =
    isTwoSided && partnerTypingObservedAt > 0 && isTypingCursorFresh(partnerTypingObservedAt);
  const isPartnerTyping = isTwoSided && (Boolean(activeRemote) || isPartnerTypingCloud);

  const clampedCaret = clampCaretPosition(draft, caretPos);
  const trackingText =
    draft.length > 0 ? draft.slice(0, clampedCaret) : activeRemote?.text ?? '';
  const carriage = useMemo(
    () =>
      computeCarriagePosition(
        trackingText,
        34,
        language === 'ar' && trackingText.length === 0 ? 'rtl' : 'ltr'
      ),
    [trackingText, language]
  );

  const isMarginWarning = draft.length > 0 && carriage.col >= 29;

  useEffect(() => {
    if (!soundEnabled || draft.length === 0) {
      if (draft.length === 0) bellLineRef.current = -1;
      return;
    }
    if (carriage.col >= 29 && bellLineRef.current !== carriage.lineIndex) {
      bellLineRef.current = carriage.lineIndex;
      soundEngine.playBell();
    }
  }, [carriage.col, carriage.lineIndex, draft.length, soundEnabled]);

  // Deterministic carriage alignment computed in pure math (zero forced DOM layout)
  const effectiveRatio = useMemo(() => {
    const colWidth = Math.max(240, Math.min(sheetWidth - 40, 540));
    const normalized = (carriage.ratio - 0.5) / 0.36; // -1 .. +1
    const spanScale = trackingText.length === 0 ? 0.28 : 0.38;
    const pxFromCenter = normalized * colWidth * spanScale;
    const ratio = 0.5 + pxFromCenter / Math.max(300, sheetWidth);
    return Math.max(0.18, Math.min(0.82, ratio));
  }, [carriage.ratio, sheetWidth, trackingText.length]);

  const clearScrollSettleTimers = useCallback(() => {
    while (scrollSettleTimersRef.current.length > 0) {
      const id = scrollSettleTimersRef.current.pop();
      if (id !== undefined) window.clearTimeout(id);
    }
  }, []);

  const scrollComposerToBottom = useCallback((force = false) => {
    const scrollEl = scrollAreaRef.current;
    if (!scrollEl) return;
    const distFromBottom = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight;
    if (force || distFromBottom > 4) {
      scrollEl.scrollTop = scrollEl.scrollHeight;
    }
  }, []);

  const scheduleComposerScrollToBottom = useCallback(
    (force = false) => {
      clearScrollSettleTimers();
      window.requestAnimationFrame(() => scrollComposerToBottom(force));
      for (const delay of [80, 200, 360, 540]) {
        scrollSettleTimersRef.current.push(
          window.setTimeout(() => scrollComposerToBottom(force), delay)
        );
      }
    },
    [clearScrollSettleTimers, scrollComposerToBottom]
  );

  const latestMessageId = room.messages[room.messages.length - 1]?.id ?? '';

  // Preserve visual scroll anchor when older messages prepend at the top of the sheet
  useLayoutEffect(() => {
    const scrollEl = scrollAreaRef.current;
    const prev = prevTranscriptMetricsRef.current;
    const nextFirstId = room.messages[0]?.id ?? null;

    if (
      scrollEl &&
      prev.roomCode === room.code &&
      prev.firstMsgId &&
      nextFirstId &&
      nextFirstId !== prev.firstMsgId &&
      room.messages.length > prev.count &&
      room.messages.some((m) => m.id === prev.firstMsgId)
    ) {
      const delta = scrollEl.scrollHeight - prev.scrollHeight;
      if (delta > 0) {
        scrollEl.scrollTop += delta;
      }
    }

    prevTranscriptMetricsRef.current = {
      roomCode: room.code,
      firstMsgId: nextFirstId,
      count: room.messages.length,
      scrollHeight: scrollEl?.scrollHeight ?? 0,
    };
  }, [room.code, room.messages]);

  // Morph typing indicator directly into newly arrived partner message
  useEffect(() => {
    const latestMsg = room.messages[room.messages.length - 1];
    const prev = prevLatestMsgTrackRef.current;
    if (
      prev.roomCode === room.code &&
      latestMsg &&
      latestMsg.id !== prev.id &&
      latestMsg.senderId !== currentUser.id
    ) {
      setPartnerTypingObservedAt(0);
      const wasRecentlyTyping =
        Boolean(activeRemote) ||
        (partnerWasTypingAtRef.current > 0 && Date.now() - partnerWasTypingAtRef.current <= 9000);
      if (wasRecentlyTyping) {
        partnerWasTypingAtRef.current = 0;
        setMorphingMessageId(latestMsg.id);
        if (morphTimerRef.current !== null) {
          window.clearTimeout(morphTimerRef.current);
        }
        morphTimerRef.current = window.setTimeout(() => {
          setMorphingMessageId((cur) => (cur === latestMsg.id ? null : cur));
          morphTimerRef.current = null;
        }, 650);
      }
    }
    prevLatestMsgTrackRef.current = {
      roomCode: room.code,
      id: latestMsg?.id ?? '',
    };
  }, [room.code, room.messages, currentUser.id, activeRemote]);

  // Keep latest draft / reply banner / Polaroid preview / incoming line scrolled cleanly without yanking scroll when editing an earlier word or prepending older history
  useEffect(() => {
    const isEditingMiddle = draft.length > 0 && clampedCaret < Math.max(0, draft.length - 2);
    if (isEditingMiddle && !replyingTo && !pendingPhoto) return;
    const rafId = window.requestAnimationFrame(() => {
      scrollComposerToBottom(Boolean(replyingTo || pendingPhoto));
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    draft.length,
    clampedCaret,
    activeRemote?.text,
    isPartnerTyping,
    latestMessageId,
    room.code,
    isKeyboardOpen,
    isPaperFolded,
    replyingTo,
    pendingPhoto,
    scrollComposerToBottom,
  ]);

  // Keep bottom composer pinned as scrollAreaRef shrinks during iOS keyboard animation
  useEffect(() => {
    const scrollEl = scrollAreaRef.current;
    if (!scrollEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const el = textareaRef.current;
      const isFocused = !!el && document.activeElement === el;
      const isEditingMiddle = draftStateRef.current.draft.length > 0 &&
        draftStateRef.current.caretPos < Math.max(0, draftStateRef.current.draft.length - 2);
      if ((isFocused || isKeyboardOpen) && !isEditingMiddle) {
        scrollComposerToBottom(false);
      }
    });
    ro.observe(scrollEl);
    return () => ro.disconnect();
  }, [isKeyboardOpen, scrollComposerToBottom]);

  const focusTypewriter = () => {
    if (soundEnabled) {
      soundEngine.unlock();
    } else {
      void soundEngine.preloadBuffers();
    }
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    if (sel && sel.toString().length > 0) return;
    setIsPaperFolded(true);
    const el = textareaRef.current;
    if (el && document.activeElement !== el) {
      el.focus();
    }
  };

  const unfoldPaper = () => {
    setIsPaperFolded(false);
    const el = textareaRef.current;
    if (el && document.activeElement === el) {
      el.blur();
    }
  };

  const handlePaperPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (soundEnabled) {
      soundEngine.unlock();
    }
    pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleEmptyPaperClick = (e: React.PointerEvent<HTMLElement> | React.MouseEvent<HTMLElement>) => {
    const downPos = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    if (downPos) {
      const dx = Math.abs(e.clientX - downPos.x);
      const dy = Math.abs(e.clientY - downPos.y);
      if (dx > 8 || dy > 8) return;
    }

    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    if (sel && sel.toString().trim().length > 0) return;

    if (isPaperFolded) {
      unfoldPaper();
      return;
    }

    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-testid="stamped-message"]')) {
      return;
    }
    focusTypewriter();
  };

  const pulseHaptic = (ms: number) => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch {
      // ignore unsupported vibration errors
    }
  };

  const triggerStrikeFeedback = (key: string, code?: string) => {
    const now = performance.now();
    lastStrikeAtRef.current = now;
    keyDownHandledAtRef.current = now;
    setIsPaperFolded(true);
    const strikeKind =
      key === 'Backspace'
        ? 'backspace'
        : key === 'Enter'
          ? 'return'
          : key === ' '
            ? 'space'
            : 'key';
    carriageRef.current?.strike(strikeKind);
    if (!soundEnabled) return;
    if (key === 'Backspace') {
      soundEngine.playBackspace();
      pulseHaptic(4);
    } else if (key === 'Enter') {
      soundEngine.playCarriageReturn();
      pulseHaptic(10);
    } else {
      const keySource = code && code !== 'Unidentified' ? code : key;
      const acoustic = computeKeyAcousticProfile(keySource, carriage.col);
      soundEngine.playKeyStrike(key === ' ', acoustic);
      pulseHaptic(4);
    }
  };

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || photoBusy || sendingPhoto) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const processed = await processPolaroidImageFile(file);
      if (pendingPhotoUrlRef.current) {
        URL.revokeObjectURL(pendingPhotoUrlRef.current);
      }
      pendingPhotoUrlRef.current = processed.previewUrl;
      setPendingPhoto(processed);
      if (soundEnabled) {
        soundEngine.playRulerTick();
      }
      scheduleComposerScrollToBottom(true);
    } catch {
      setPhotoError(t.photoError);
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSendDraft = async () => {
    if (photoBusy || sendingPhoto) return;
    const hasText = draft.trim().length > 0;
    if (!hasText && !pendingPhoto) return;

    const textToSend = draft;
    const replySnapshot = replyingTo ?? undefined;
    const photoToSend = pendingPhoto ?? undefined;

    if (soundEnabled) {
      soundEngine.playCarriageReturn();
      pulseHaptic(10);
    }
    carriageRef.current?.strike('return');

    if (photoToSend) {
      setSendingPhoto(true);
      setPhotoError(null);
      try {
        await onSendMessage(textToSend, replySnapshot, photoToSend);
        userEditedRoomRef.current = true;
        setDraft('');
        setCaretPos(0);
        setReplyingTo(null);
        clearPendingPhoto();
        onSaveDraft?.(room.code, '');
        scheduleComposerScrollToBottom(true);
      } catch {
        setPhotoError(t.photoError);
      } finally {
        setSendingPhoto(false);
      }
      return;
    }

    userEditedRoomRef.current = true;
    setDraft('');
    setCaretPos(0);
    setReplyingTo(null);
    onSaveDraft?.(room.code, '');
    void onSendMessage(textToSend, replySnapshot);
  };

  const syncCaretFromDom = () => {
    const el = textareaRef.current;
    if (!el) return;
    const nextPos = clampCaretPosition(el.value, el.selectionStart ?? el.value.length);
    setCaretPos(nextPos);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSendDraft();
      return;
    }
    if (
      e.key === 'Backspace' ||
      e.keyCode === 8 ||
      e.key === ' ' ||
      e.key === 'Enter' ||
      e.key.length === 1
    ) {
      triggerStrikeFeedback(e.keyCode === 8 ? 'Backspace' : e.key, e.code);
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const raw = e.target.value;
    const next = raw.length > MAX_MESSAGE_CHARS ? raw.slice(0, MAX_MESSAGE_CHARS) : raw;
    const nextCaret = clampCaretPosition(next, e.target.selectionStart ?? next.length);
    const now = performance.now();
    const handledByKeyDown =
      keyDownHandledAtRef.current > 0 && now - keyDownHandledAtRef.current <= 24;
    keyDownHandledAtRef.current = 0;

    if (next !== draft && !handledByKeyDown) {
      lastStrikeAtRef.current = now;
      if (next.length < draft.length) {
        carriageRef.current?.strike('backspace');
      } else {
        const cursor = Math.max(1, e.target.selectionStart ?? next.length);
        const addedChar = next[cursor - 1] ?? next.slice(-1);
        carriageRef.current?.strike(
          addedChar === '\n' ? 'return' : addedChar === ' ' ? 'space' : 'key'
        );
      }
      if (soundEnabled) {
        if (next.length < draft.length) {
          soundEngine.playBackspace();
          pulseHaptic(4);
        } else {
          const cursor = Math.max(1, e.target.selectionStart ?? next.length);
          const addedChar = next[cursor - 1] ?? next.slice(-1);
          const acoustic = computeKeyAcousticProfile(addedChar, carriage.col);
          soundEngine.playKeyStrike(addedChar === ' ', acoustic);
          pulseHaptic(4);
        }
      }
    }
    userEditedRoomRef.current = true;
    setDraft(next);
    setCaretPos(nextCaret);
    onSaveDraft?.(room.code, next);
    onDraftBroadcast(next);
  };

  const otherOnlineCount = presenceUsers.filter((u) => u.userId !== currentUser.id).length;
  const BackIcon = language === 'ar' ? ArrowRight : ArrowLeft;
  const draftDir = draft.length > 0 ? detectTextDirection(draft) : language === 'ar' ? 'rtl' : 'ltr';
  draftStateRef.current = { draft, caretPos: clampedCaret };

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.max(28, el.scrollHeight)}px`;
  }, [draft, sheetWidth, draftDir]);

  const stopCaretRepeat = () => {
    if (caretRepeatTimeoutRef.current !== null) {
      window.clearTimeout(caretRepeatTimeoutRef.current);
      caretRepeatTimeoutRef.current = null;
    }
    if (caretRepeatIntervalRef.current !== null) {
      window.clearInterval(caretRepeatIntervalRef.current);
      caretRepeatIntervalRef.current = null;
    }
  };

  useEffect(
    () => () => {
      stopCaretRepeat();
      clearScrollSettleTimers();
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (morphTimerRef.current !== null) {
        window.clearTimeout(morphTimerRef.current);
      }
      if (pendingPhotoUrlRef.current) {
        URL.revokeObjectURL(pendingPhotoUrlRef.current);
        pendingPhotoUrlRef.current = null;
      }
    },
    [clearScrollSettleTimers]
  );

  const registerMessageEl = useCallback((messageId: string, el: HTMLElement | null) => {
    if (el) {
      messageElRefs.current[messageId] = el;
    } else {
      delete messageElRefs.current[messageId];
    }
  }, []);

  const handleReplyMessage = useCallback(
    (msg: StampedMessage) => {
      const snap = buildReplySnapshot(msg);
      if (!snap) return;
      setReplyingTo(snap);
      if (soundEnabled) {
        soundEngine.playRulerTick();
      }
      setIsPaperFolded(true);
      const el = textareaRef.current;
      if (el && document.activeElement !== el) {
        el.focus();
      }
      scheduleComposerScrollToBottom(true);
    },
    [scheduleComposerScrollToBottom, soundEnabled]
  );

  const handleJumpToMessage = useCallback(
    (messageId: string, playSound: boolean = true) => {
      const targetEl = messageElRefs.current[messageId];
      if (!targetEl) return;
      if (soundEnabled && playSound) {
        soundEngine.playRulerTick();
      }
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMessageId(messageId);
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedMessageId((cur) => (cur === messageId ? null : cur));
      }, 1400);
    },
    [soundEnabled]
  );

  useEffect(() => {
    const pendingId = pendingJumpMessageIdRef.current;
    if (!pendingId) return;
    if (messageElRefs.current[pendingId]) {
      pendingJumpMessageIdRef.current = null;
      window.requestAnimationFrame(() => {
        handleJumpToMessage(pendingId, true);
      });
    } else if (!hasMoreMessages && !loadingOlderMessages) {
      pendingJumpMessageIdRef.current = null;
    }
  }, [room.messages, hasMoreMessages, loadingOlderMessages, handleJumpToMessage]);

  const handleJumpToPinnedMessage = () => {
    const pinnedId = room.pinnedMessage?.messageId;
    if (!pinnedId) return;
    if (messageElRefs.current[pinnedId]) {
      handleJumpToMessage(pinnedId, true);
      return;
    }
    if (hasMoreMessages && onLoadAllMessages) {
      if (soundEnabled) {
        soundEngine.playRulerTick();
      }
      pendingJumpMessageIdRef.current = pinnedId;
      onLoadAllMessages();
    }
  };

  const activeSearchQuery = useMemo(
    () => (searchOpen ? normalizeSearchQuery(searchQuery) : ''),
    [searchOpen, searchQuery]
  );

  const searchMatchIds = useMemo(
    () =>
      activeSearchQuery
        ? findSearchMatchMessageIds(room.messages, activeSearchQuery)
        : [],
    [room.messages, activeSearchQuery]
  );

  useEffect(() => {
    if (!activeSearchQuery || searchMatchIds.length === 0) {
      setActiveMatchIdx(0);
      return;
    }
    setActiveMatchIdx(searchMatchIds.length - 1);
  }, [activeSearchQuery, searchMatchIds.length]);

  const clampedMatchIdx =
    searchMatchIds.length > 0
      ? Math.min(Math.max(0, activeMatchIdx), searchMatchIds.length - 1)
      : 0;
  const activeSearchMatchId = searchMatchIds[clampedMatchIdx] ?? null;

  useEffect(() => {
    if (!searchOpen || !activeSearchMatchId) return;
    const rafId = window.requestAnimationFrame(() => {
      handleJumpToMessage(activeSearchMatchId, false);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [searchOpen, activeSearchMatchId, clampedMatchIdx, handleJumpToMessage]);

  const handleToggleSearch = () => {
    if (soundEnabled) {
      soundEngine.playRulerTick();
    }
    if (searchOpen) {
      setSearchOpen(false);
      setSearchQuery('');
      setActiveMatchIdx(0);
      setHighlightedMessageId(null);
      return;
    }
    setSearchOpen(true);
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  };

  const handleStepSearchMatch = (direction: 'prev' | 'next') => {
    if (searchMatchIds.length === 0) return;
    if (soundEnabled) {
      soundEngine.playRulerTick();
    }
    setActiveMatchIdx((cur) => {
      const len = searchMatchIds.length;
      if (direction === 'prev') {
        return cur <= 0 ? len - 1 : cur - 1;
      }
      return cur >= len - 1 ? 0 : cur + 1;
    });
  };

  const handleTranscriptScroll = useCallback(() => {
    const scrollEl = scrollAreaRef.current;
    if (!scrollEl) return;
    prevTranscriptMetricsRef.current.scrollHeight = scrollEl.scrollHeight;
    if (!hasMoreMessages || loadingOlderMessages || !onLoadOlderMessages) return;
    if (Date.now() < initialSettleUntilRef.current) return;
    if (scrollEl.scrollTop <= 72 && scrollEl.scrollHeight > scrollEl.clientHeight + 40) {
      onLoadOlderMessages();
    }
  }, [hasMoreMessages, loadingOlderMessages, onLoadOlderMessages]);

  const moveCaret = (mode: 'char' | 'word', visualMove: 'left' | 'right') => {
    const el = textareaRef.current;
    const { draft: curDraft, caretPos: curPos } = draftStateRef.current;
    if (!el || curDraft.length === 0) return;

    const livePos =
      document.activeElement === el
        ? clampCaretPosition(curDraft, el.selectionStart ?? curPos)
        : curPos;
    const delta = getVisualCaretDelta(draftDir, visualMove);
    const nextPos =
      mode === 'word'
        ? stepCaretByWord(curDraft, livePos, delta)
        : stepCaretByChar(curDraft, livePos, delta);

    setIsPaperFolded(true);
    if (document.activeElement !== el) {
      el.focus({ preventScroll: true });
    }
    el.setSelectionRange(nextPos, nextPos);
    draftStateRef.current = { draft: curDraft, caretPos: nextPos };
    setCaretPos(nextPos);
    if (nextPos !== livePos && soundEnabled) {
      soundEngine.playRulerTick();
    }
  };

  const startCaretRepeat = (mode: 'char' | 'word', visualMove: 'left' | 'right') => {
    stopCaretRepeat();
    moveCaret(mode, visualMove);
    caretRepeatTimeoutRef.current = window.setTimeout(() => {
      caretRepeatIntervalRef.current = window.setInterval(() => {
        moveCaret(mode, visualMove);
      }, mode === 'word' ? 140 : 68);
    }, 320);
  };

  const isDaylightHeaderLight = !isPaperFolded && lamp === 'daylight' && paper !== 'obsidian';

  return (
    <section
      ref={sheetRef}
      className="relative flex-1 min-h-0 h-full flex flex-col overflow-hidden select-text transition-colors duration-500"
      style={{ backgroundColor: isPaperFolded ? paperStyle.outerBg : paperStyle.bg }}
      data-testid="platen-sheet"
      data-paper={paper}
      data-lamp={lamp}
      data-theme={theme}
      data-folded={isPaperFolded ? 'true' : 'false'}
    >
      {/* Top HUD Bar */}
      <div
        className={`relative z-30 shrink-0 pt-[env(safe-area-inset-top)] flex items-center justify-between px-3 sm:px-6 transition-all duration-300 ${
          isKeyboardOpen ? 'min-h-[2.75rem]' : 'min-h-[3.5rem]'
        }`}
        style={{
          background: isPink
            ? isPaperFolded
              ? 'linear-gradient(180deg, rgba(160,88,110,0.88) 0%, rgba(160,88,110,0.58) 72%, rgba(160,88,110,0) 100%)'
              : lamp === 'daylight'
                ? 'linear-gradient(180deg, rgba(186,112,134,0.34) 0%, rgba(186,112,134,0.12) 72%, transparent 100%)'
                : 'linear-gradient(180deg, rgba(160,88,110,0.68) 0%, rgba(160,88,110,0.40) 100%)'
            : isPaperFolded
              ? 'linear-gradient(180deg, rgba(16,14,11,0.92) 0%, rgba(16,14,11,0.68) 72%, rgba(16,14,11,0.0) 100%)'
              : lamp === 'daylight'
                ? 'linear-gradient(180deg, rgba(0,0,0,0.14) 0%, rgba(0,0,0,0.04) 70%, transparent 100%)'
                : lamp === 'cozy'
                  ? 'linear-gradient(180deg, rgba(22,19,14,0.62) 0%, rgba(22,19,14,0.48) 100%)'
                  : 'linear-gradient(180deg, rgba(22,19,14,0.38) 0%, rgba(22,19,14,0.24) 100%)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label={t.openSheets}
            className={`relative min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center rounded-full transition-colors lg:hidden ${
              isPink
                ? 'farah-glass-btn'
                : isDaylightHeaderLight
                  ? 'text-[#1e1b17] hover:bg-black/10'
                  : 'text-[#efe6d6]/90 hover:text-white hover:bg-white/10'
            }`}
          >
            <BackIcon className="w-5 h-5" />
            {totalUnread > 0 && (
              <span
                data-testid="sheet-unread-badge-mobile"
                aria-label={`${totalUnread} ${t.unreadMessagesLabel}`}
                className={`absolute top-1.5 end-1 min-w-[16px] h-[16px] px-1 rounded-full text-[10px] font-typewriter-mono font-bold tabular-nums inline-flex items-center justify-center ${
                  isPink ? 'bg-[#fff2f6] text-[#6d223b]' : 'bg-[#d7b679] text-[#1d1b18]'
                }`}
              >
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label={t.openSheets}
            className={`hidden lg:flex min-h-[40px] items-center gap-2 px-3 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isPink
                ? 'farah-glass-btn'
                : isDaylightHeaderLight
                  ? 'text-[#1e1b17]/85 hover:text-[#1e1b17] hover:bg-black/10'
                  : 'text-[#efe6d6]/80 hover:text-white hover:bg-white/10'
            }`}
          >
            <Menu className="w-4 h-4" />
            <span>{t.backToSheets}</span>
            {totalUnread > 0 && (
              <span
                data-testid="sheet-unread-badge"
                aria-label={`${totalUnread} ${t.unreadMessagesLabel}`}
                className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-typewriter-mono font-bold tabular-nums inline-flex items-center justify-center ${
                  isPink ? 'bg-[#fff2f6] text-[#6d223b]' : 'bg-[#d7b679] text-[#1d1b18]'
                }`}
              >
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onGoHome}
            aria-label={t.homeDeskLabel}
            data-testid="sheet-home-btn"
            className={`min-h-[40px] px-2.5 sm:px-3 rounded-full flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isPink
                ? 'farah-glass-btn'
                : isDaylightHeaderLight
                  ? 'text-[#1e1b17] bg-black/[0.08] hover:bg-black/[0.14]'
                  : 'text-[#efe6d6]/90 bg-white/[0.08] hover:bg-white/[0.15] hover:text-white'
            }`}
          >
            <Home
              className={`w-3.5 h-3.5 shrink-0 ${
                isPink
                  ? 'text-[#fff7fa]'
                  : isDaylightHeaderLight
                    ? 'text-[#6e5222]'
                    : 'text-[#d7b679]'
              }`}
            />
            <span>{t.homeBtn}</span>
          </button>

          <div className="min-w-0 flex items-center gap-2">
            {!isNotes && (
              <ProfileAvatar
                avatarUrl={partnerAvatarUrl}
                displayName={partnerName}
                handle={partnerHandle}
                size="sm"
              />
            )}
            <h1
              data-testid="sheet-partner-name"
              className="text-sm font-medium truncate max-w-[115px] sm:max-w-[220px]"
              style={{
                color: isPink
                  ? isDaylightHeaderLight
                    ? '#4d1e2e'
                    : '#fff8fa'
                  : isDaylightHeaderLight
                    ? '#1e1b17'
                    : '#efe6d6',
              }}
            >
              {partnerName}
            </h1>
            {partnerHandle && (
              <span
                dir="ltr"
                className="hidden sm:inline text-[11px] font-typewriter-mono truncate"
                style={{
                  color: isPink
                    ? isDaylightHeaderLight
                      ? 'rgba(77,30,46,0.72)'
                      : 'rgba(255,238,244,0.85)'
                    : isDaylightHeaderLight
                      ? 'rgba(30,27,23,0.62)'
                      : 'rgba(216,199,168,0.72)',
                }}
              >
                @{partnerHandle}
              </span>
            )}
            {otherOnlineCount > 0 && (
              <span
                className="text-[11px] font-typewriter-mono tabular-nums whitespace-nowrap shrink-0"
                style={{
                  color: isPink
                    ? isDaylightHeaderLight
                      ? 'rgba(77,30,46,0.82)'
                      : 'rgba(255,244,248,0.9)'
                    : isDaylightHeaderLight
                      ? 'rgba(30,27,23,0.75)'
                      : 'rgba(216,199,168,0.85)',
                }}
                title={t.onlineCount}
              >
                · {t.onlineCount}
              </span>
            )}
          </div>
        </div>

        {/* Right HUD: Search Toggle & Character Counter */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleSearch}
            aria-label={t.searchSheetBtn}
            aria-expanded={searchOpen}
            title={t.searchSheetBtn}
            data-testid="sheet-search-toggle-btn"
            className={`min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center transition-colors ${
              searchOpen
                ? isPink
                  ? 'farah-glass-btn-active'
                  : isDaylightHeaderLight
                    ? 'bg-black/15 text-[#1e1b17]'
                    : 'bg-[#d7b679]/25 text-[#f0d8a8]'
                : isPink
                  ? 'farah-glass-btn'
                  : isDaylightHeaderLight
                    ? 'text-[#1e1b17]/80 hover:bg-black/10'
                    : 'text-[#efe6d6]/85 hover:text-white hover:bg-white/10'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>
          <span
            dir="ltr"
            data-testid="char-counter"
            className="text-xs font-typewriter-mono tabular-nums tracking-tight px-1"
            style={{
              color: isPink
                ? isDaylightHeaderLight
                  ? 'rgba(77,30,46,0.85)'
                  : 'rgba(255,245,248,0.92)'
                : isDaylightHeaderLight
                  ? 'rgba(30,27,23,0.8)'
                  : 'rgba(239,230,214,0.9)',
            }}
          >
            {formatCharCounter(draft.length, MAX_MESSAGE_CHARS)}
          </span>
        </div>
      </div>

      {/* Collapsible In-Sheet Search Strip */}
      {searchOpen && (
        <div
          role="search"
          data-testid="sheet-search-bar"
          dir={language === 'ar' ? 'rtl' : 'ltr'}
          onClick={(e) => e.stopPropagation()}
          className={`relative z-30 shrink-0 px-3 sm:px-6 py-2 border-b backdrop-blur-md transition-all ${
            isPink
              ? 'bg-[#a4576d]/75 border-white/25 text-[#fff8fa]'
              : paper === 'obsidian'
                ? 'bg-[#1a1815]/92 border-[#efe5d1]/12 text-[#efe6d6]'
                : 'bg-[#211d17]/90 border-[#d7b679]/20 text-[#efe6d6]'
          }`}
        >
          <div className="mx-auto max-w-[540px] flex items-center gap-1.5 sm:gap-2">
            <Search className="w-3.5 h-3.5 shrink-0 opacity-75" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  handleToggleSearch();
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  handleStepSearchMatch(e.shiftKey ? 'prev' : 'next');
                }
              }}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              data-testid="sheet-search-input"
              dir="auto"
              className={`min-w-0 flex-1 bg-transparent text-xs sm:text-[13px] py-1 focus:outline-none ${
                isPink
                  ? 'placeholder:text-[#ffeef4]/65 text-white'
                  : 'placeholder:text-[#cbbda4]/55 text-[#f5ecdc]'
              }`}
            />
            {activeSearchQuery && (
              <span
                dir="ltr"
                data-testid="sheet-search-count"
                className="text-[11px] font-typewriter-mono tabular-nums whitespace-nowrap opacity-85 px-1"
              >
                {searchMatchIds.length > 0
                  ? `${clampedMatchIdx + 1} / ${searchMatchIds.length}`
                  : t.searchNoMatches}
              </span>
            )}
            {activeSearchQuery && hasMoreMessages && onLoadAllMessages && (
              <button
                type="button"
                data-testid="search-load-older-btn"
                disabled={loadingOlderMessages}
                onClick={onLoadAllMessages}
                className={`px-2 py-1 rounded-full text-[10.5px] font-medium whitespace-nowrap transition-colors disabled:opacity-50 ${
                  isPink
                    ? 'bg-white/20 hover:bg-white/30 text-white'
                    : 'bg-[#d7b679]/20 hover:bg-[#d7b679]/30 text-[#f0d8a8]'
                }`}
              >
                {loadingOlderMessages ? t.loadingOlderMessagesLabel : t.searchOlderBtn}
              </button>
            )}
            <button
              type="button"
              data-testid="search-prev-btn"
              onClick={() => handleStepSearchMatch('prev')}
              disabled={searchMatchIds.length === 0}
              aria-label={t.searchPrevMatch}
              title={t.searchPrevMatch}
              className="p-1.5 rounded-full hover:bg-white/15 disabled:opacity-35 transition-colors"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="search-next-btn"
              onClick={() => handleStepSearchMatch('next')}
              disabled={searchMatchIds.length === 0}
              aria-label={t.searchNextMatch}
              title={t.searchNextMatch}
              className="p-1.5 rounded-full hover:bg-white/15 disabled:opacity-35 transition-colors"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="sheet-search-close-btn"
              onClick={handleToggleSearch}
              aria-label={t.closeSearchLabel}
              title={t.closeSearchLabel}
              className="p-1.5 rounded-full hover:bg-white/15 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Upper Desk Frame & Smooth Folding/Rolling Paper Sheet */}
      <div
        className={`relative flex-1 min-h-0 flex flex-col overflow-hidden transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isPaperFolded
            ? 'px-2 sm:px-6 md:px-10 pt-3 sm:pt-5'
            : 'px-0 pt-0'
        }`}
        onPointerDown={handlePaperPointerDown}
        onClick={handleEmptyPaperClick}
      >
        {/* Subtle rolled-under paper lip peeking behind the curved top fold when typing */}
        <div
          aria-hidden="true"
          className={`pointer-events-none mx-3 sm:mx-8 md:mx-12 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] overflow-hidden ${
            isPaperFolded
              ? 'h-3 sm:h-4 opacity-100 rounded-t-[34px] sm:rounded-t-[48px]'
              : 'h-0 opacity-0'
          }`}
          style={{
            background:
              paper === 'obsidian'
                ? 'linear-gradient(180deg, #100f0e 0%, #1c1a17 100%)'
                : `linear-gradient(180deg, ${paperStyle.rollRim} 0%, rgba(20,17,13,0.72) 100%)`,
            boxShadow: 'inset 0 6px 14px rgba(0,0,0,0.45)',
          }}
        />

        {/* Animated Paper Surface (flat/straight at rest -> curved cylindrical platen fold while typing) */}
        <div
          data-testid="paper-empty-canvas"
          className={`relative flex-1 min-h-0 flex flex-col overflow-hidden cursor-text transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isPaperFolded
              ? 'rounded-t-[36px] sm:rounded-t-[52px]'
              : 'rounded-none'
          }`}
          style={{
            backgroundColor: paperStyle.bg,
            boxShadow: isPaperFolded
              ? '0 -10px 28px rgba(0,0,0,0.52), inset 22px 0 30px -16px rgba(0,0,0,0.42), inset -22px 0 30px -16px rgba(0,0,0,0.42)'
              : 'none',
          }}
        >
          {/* Clean tactile stationery fibers & subtle edge depth */}
          <PaperBackdropEffects isPink={isPink} />

          {/* Slender paper bail + twin pinch rollers pinned over the curved paper fold */}
          <div
            className={`pointer-events-none absolute inset-x-0 top-6 sm:top-7 z-20 px-8 sm:px-12 flex justify-center transition-all duration-500 ${
              isPaperFolded ? 'opacity-85 translate-y-0' : 'opacity-0 -translate-y-2'
            }`}
          >
            <div className="w-full max-w-[520px] relative">
              <div
                className="h-[2.5px] w-full rounded-full opacity-65 shadow-[0_2px_6px_rgba(0,0,0,0.35)]"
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

          {/* 3D Cylindrical platen paper roll curve lighting at the top */}
          <div
            className={`pointer-events-none absolute inset-x-0 top-0 z-10 transition-all duration-500 ${
              isPaperFolded ? 'h-24 sm:h-28 opacity-100' : 'h-14 opacity-45'
            }`}
            style={{
              background: isPink
                ? isPaperFolded
                  ? 'linear-gradient(180deg, rgba(114,48,68,0.62) 0%, rgba(114,48,68,0.28) 28%, rgba(255,244,248,0.28) 54%, rgba(114,48,68,0.06) 80%, transparent 100%)'
                  : lamp === 'daylight'
                    ? 'linear-gradient(180deg, rgba(132,58,80,0.08) 0%, transparent 100%)'
                    : lamp === 'cozy'
                      ? 'linear-gradient(180deg, rgba(114,48,68,0.34) 0%, rgba(114,48,68,0.08) 55%, transparent 100%)'
                      : 'linear-gradient(180deg, rgba(114,48,68,0.18) 0%, transparent 100%)'
                : isPaperFolded
                  ? paper === 'obsidian'
                    ? 'linear-gradient(180deg, rgba(6,6,5,0.82) 0%, rgba(12,11,9,0.46) 28%, rgba(255,248,230,0.07) 56%, rgba(12,11,9,0.12) 82%, transparent 100%)'
                    : 'linear-gradient(180deg, rgba(16,13,10,0.74) 0%, rgba(16,13,10,0.34) 26%, rgba(255,250,238,0.2) 52%, rgba(16,13,10,0.08) 78%, transparent 100%)'
                  : lamp === 'daylight'
                    ? 'linear-gradient(180deg, rgba(22,19,14,0.08) 0%, transparent 100%)'
                    : lamp === 'cozy'
                      ? 'linear-gradient(180deg, rgba(22,19,14,0.42) 0%, rgba(22,19,14,0.12) 55%, transparent 100%)'
                      : 'linear-gradient(180deg, rgba(22,19,14,0.22) 0%, transparent 100%)',
            }}
          />

          {/* Balanced bottom-centered lamp fan-dome */}
          <LampSpreadOverlays
            lamp={lamp}
            paper={paper}
            theme={theme}
            sheetWidth={sheetWidth}
            isKeyboardOpen={isKeyboardOpen}
          />

          {/* Pinned message paperclip strip */}
          {room.pinnedMessage && (() => {
            const pinned = room.pinnedMessage;
            const pinnedInkHex = getInkHex(
              resolveParticipantInk(pinned.senderId, pinned.inkColor, participantInks),
              paper,
              theme
            );
            const pinnedDir = detectTextDirection(pinned.text);
            return (
              <div
                data-testid="pinned-message-banner"
                dir={language === 'ar' ? 'rtl' : 'ltr'}
                onClick={(e) => e.stopPropagation()}
                className={`relative z-[15] shrink-0 px-3 sm:px-8 transition-all duration-500 ${
                  isPaperFolded ? 'pt-10 sm:pt-11 pb-1.5' : 'pt-2.5 pb-1.5'
                }`}
              >
                <div
                  className={`mx-auto max-w-[540px] flex items-center gap-2 rounded-xl border px-2.5 py-1.5 backdrop-blur-sm shadow-sm transition-colors ${
                    isPink
                      ? 'bg-white/40 border-white/55 text-[#5a1f33]'
                      : paper === 'obsidian'
                        ? 'bg-[#1c1a17]/80 border-[#d7b679]/25 text-[#efe5d2]'
                        : 'bg-[#f4ebd9]/75 border-[#5a4526]/20 text-[#261f16]'
                  }`}
                >
                  <button
                    type="button"
                    data-testid="pinned-message-jump-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleJumpToPinnedMessage();
                    }}
                    aria-label={t.jumpToPinnedLabel}
                    title={t.jumpToPinnedLabel}
                    className="min-w-0 flex-1 flex items-center gap-2 text-start rounded-lg focus:outline-none"
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                        isPink
                          ? 'bg-[#c42655]/15 text-[#b82553]'
                          : paper === 'obsidian'
                            ? 'bg-[#d7b679]/18 text-[#e2c284]'
                            : 'bg-[#856028]/12 text-[#856028]'
                      }`}
                    >
                      <PaperclipPinIcon pinned size={13} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[10px] font-typewriter-mono opacity-80">
                        <span className="font-semibold">{t.pinnedPaperLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate font-semibold" style={{ color: pinnedInkHex }}>
                          {pinned.senderName}
                        </span>
                      </div>
                      <p
                        dir={pinnedDir}
                        className={`truncate text-[12px] leading-snug ${
                          pinnedDir === 'rtl'
                            ? 'font-typewriter-ar !text-[12px] !leading-snug'
                            : 'font-typewriter-en'
                        }`}
                      >
                        {pinned.text}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    data-testid="unpin-message-btn"
                    aria-label={t.unpinMessageLabel}
                    title={t.unpinMessageLabel}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (soundEnabled) {
                        soundEngine.playRulerTick();
                      }
                      onUnpinMessage();
                    }}
                    className="p-1.5 rounded-full shrink-0 opacity-70 hover:opacity-100 hover:bg-black/10 transition-all"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Scrollable correspondence transcript + active typing line (GPU layer isolated) */}
          <div
            ref={scrollAreaRef}
            onScroll={handleTranscriptScroll}
            className={`relative z-[5] flex-1 overflow-y-auto overscroll-y-contain touch-pan-y platen-scroll px-5 sm:px-10 md:px-14 pb-5 transform-gpu ${
              room.pinnedMessage ? 'pt-2' : 'pt-12'
            }`}
          >
          <div
            className={`mx-auto max-w-[540px] flex flex-col justify-end px-1 sm:px-3 ${
              isKeyboardOpen || replyingTo || pendingPhoto ? 'min-h-full' : 'min-h-[calc(100%+56px)]'
            }`}
          >
            {hasMoreMessages && onLoadOlderMessages && (
              <div
                dir={language === 'ar' ? 'rtl' : 'ltr'}
                className="flex justify-center pt-1 pb-4"
              >
                <button
                  type="button"
                  data-testid="load-older-messages-btn"
                  disabled={loadingOlderMessages}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (scrollAreaRef.current) {
                      prevTranscriptMetricsRef.current.scrollHeight =
                        scrollAreaRef.current.scrollHeight;
                    }
                    onLoadOlderMessages();
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-medium border transition-colors disabled:opacity-60 ${
                    isPink
                      ? 'bg-white/30 border-white/45 text-[#612136] hover:bg-white/45'
                      : paper === 'obsidian'
                        ? 'bg-white/[0.06] border-white/15 text-[#e6dac4] hover:bg-white/10'
                        : 'bg-black/[0.06] border-black/15 text-[#2d251b] hover:bg-black/10'
                  }`}
                >
                  {loadingOlderMessages ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t.loadingOlderMessagesLabel}</span>
                    </>
                  ) : (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>{t.loadOlderMessagesBtn}</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {room.messages.length === 0 &&
              draft.length === 0 &&
              !pendingPhoto &&
              !isPartnerTyping && (
              <p
                dir={language === 'ar' ? 'rtl' : 'ltr'}
                className={`my-auto py-8 text-center opacity-65 ${
                  language === 'ar' ? 'font-typewriter-ar' : 'font-typewriter-en text-[13px]'
                }`}
                style={{ color: activeInkHex }}
              >
                {isNotes ? t.emptyNotesHint : t.emptySheetHint}
              </p>
            )}

            {/* Stamped persisted messages */}
            <MessageTranscript
              messages={room.messages}
              participantInks={participantInks}
              paper={paper}
              theme={theme}
              currentUserId={currentUser.id}
              isTwoSided={isTwoSided}
              lastReadMessageId={lastReadMessageId}
              highlightedMessageId={highlightedMessageId}
              pinnedMessageId={room.pinnedMessage?.messageId ?? null}
              morphingMessageId={morphingMessageId}
              searchQuery={activeSearchQuery}
              language={language}
              photoRevealMode={photoRevealMode}
              soundEnabled={soundEnabled}
              onLoadPhoto={onLoadPhoto}
              onReplyMessage={handleReplyMessage}
              onJumpToMessage={handleJumpToMessage}
              onDeleteMessage={onDeleteMessage}
              onToggleHeartLike={onToggleHeartLike}
              onTogglePinMessage={onTogglePinMessage}
              registerMessageEl={registerMessageEl}
            />

            {/* Live incoming partner typing indicator (bottom left next to partner's name, morphs cleanly into arrived message) */}
            {isPartnerTyping && (() => {
              const typingInk = getLiveTypingInkColors(paper, theme);
              const displayPartner = activeRemote?.displayName || partnerName;
              const liveText = activeRemote?.text || '';
              const rDir = liveText
                ? detectTextDirection(liveText)
                : language === 'ar'
                  ? 'rtl'
                  : 'ltr';
              return (
                <div
                  key={partnerId || activeRemote?.userId || 'partner-typing'}
                  data-testid="remote-live-typing"
                  dir="ltr"
                  className="flex w-full justify-start pr-20 sm:pr-28 pt-2.5 pb-0.5 transition-all duration-200"
                >
                  <div
                    dir={rDir}
                    className="w-fit max-w-full border-l-[1.5px] pl-2.5"
                    style={{ borderColor: typingInk.borderColor }}
                  >
                    <div
                      dir="ltr"
                      className="mb-0.5 flex items-center justify-start gap-1.5 text-[11px] font-typewriter-mono"
                      style={{ color: typingInk.statusColor }}
                    >
                      <span className="font-semibold" style={{ color: typingInk.nameColor }}>
                        {displayPartner}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span dir={language === 'ar' ? 'rtl' : 'ltr'}>
                        {liveText ? t.liveTypingRemote : t.typingNowStatus}
                      </span>
                    </div>
                    {liveText ? (
                      <InkText
                        text={liveText}
                        seed={99}
                        color={typingInk.textColor}
                        align="left"
                        showCursor
                        live
                      />
                    ) : (
                      <div
                        className="h-5 flex items-center gap-1.5"
                        dir="ltr"
                        aria-hidden="true"
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full animate-typing-dot"
                          style={{ backgroundColor: typingInk.dotColor, animationDelay: '0ms' }}
                        />
                        <span
                          className="w-1.5 h-1.5 rounded-full animate-typing-dot"
                          style={{ backgroundColor: typingInk.dotColor, animationDelay: '180ms' }}
                        />
                        <span
                          className="w-1.5 h-1.5 rounded-full animate-typing-dot"
                          style={{ backgroundColor: typingInk.dotColor, animationDelay: '360ms' }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Local active composing buffer + in-flow textarea positioned tightly above the T-hammer */}
            <div
              dir={isTwoSided ? 'ltr' : draftDir}
              data-testid="typewriter-compose-zone"
              onClick={(e) => {
                e.stopPropagation();
                focusTypewriter();
              }}
              className={`flex w-full pt-2.5 pb-0 cursor-text ${
                isTwoSided ? 'justify-end pl-20 sm:pl-28' : ''
              }`}
            >
              <div
                className={`relative min-h-[28px] w-full ${
                  isTwoSided ? 'border-r-[1.5px] pr-2.5' : 'border-s-[1.5px] ps-2.5'
                }`}
                style={{ borderColor: `${activeInkHex}48` }}
                dir={draftDir}
              >
                {replyingTo && (
                  <div
                    data-testid="compose-reply-banner"
                    dir={language === 'ar' ? 'rtl' : 'ltr'}
                    onClick={(e) => e.stopPropagation()}
                    className={`mb-1.5 flex items-center justify-between gap-2 rounded-lg border-s-2 px-2 py-1 text-start ${
                      isPink
                        ? 'bg-white/30'
                        : paper === 'obsidian'
                          ? 'bg-white/[0.07]'
                          : 'bg-black/[0.06]'
                    }`}
                    style={{ borderColor: `${activeInkHex}88` }}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className="text-[10.5px] font-typewriter-mono font-semibold truncate"
                        style={{ color: activeInkHex }}
                      >
                        {t.replyingToLabel} {replyingTo.senderName}
                      </div>
                      <p
                        dir={detectTextDirection(replyingTo.text)}
                        className={`text-[11.5px] truncate opacity-80 ${
                          detectTextDirection(replyingTo.text) === 'rtl'
                            ? 'font-typewriter-ar !text-[11.5px] !leading-snug'
                            : 'font-typewriter-en'
                        }`}
                        style={{ color: activeInkHex }}
                      >
                        {replyingTo.text}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="cancel-reply-btn"
                      aria-label={t.cancelReplyLabel}
                      title={t.cancelReplyLabel}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setReplyingTo(null);
                      }}
                      className="p-1 rounded-full shrink-0 opacity-75 hover:opacity-100 transition-opacity"
                      style={{ color: activeInkHex }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {(pendingPhoto || photoBusy || photoError) && (
                  <div
                    data-testid="compose-photo-draft"
                    dir="ltr"
                    onClick={(e) => e.stopPropagation()}
                    className={`mb-2 flex w-full flex-col gap-1.5 ${
                      isTwoSided || draftDir === 'rtl' ? 'items-end' : 'items-start'
                    }`}
                  >
                    {photoBusy && (
                      <div
                        dir={language === 'ar' ? 'rtl' : 'ltr'}
                        className="inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs bg-black/10"
                        style={{ color: activeInkHex }}
                      >
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{t.photoProcessingLabel}</span>
                      </div>
                    )}
                    {pendingPhoto && (
                      <div
                        className="relative w-[140px] sm:w-[162px] rounded-[4px] border p-1.5 pb-2 shadow-md"
                        style={{
                          backgroundColor: isPink
                            ? paper === 'cream'
                              ? '#f3c6d4'
                              : paper === 'obsidian'
                                ? '#f5cdd9'
                                : '#f7d3df'
                            : paper === 'obsidian'
                              ? '#ebe3d5'
                              : '#f7f2e8',
                          borderColor: isPink
                            ? 'rgba(136, 56, 82, 0.34)'
                            : 'rgba(40, 32, 22, 0.18)',
                        }}
                      >
                        <button
                          type="button"
                          data-testid="remove-draft-photo-btn"
                          aria-label={t.photoRemoveBtn}
                          title={t.photoRemoveBtn}
                          disabled={sendingPhoto}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) => {
                            e.stopPropagation();
                            clearPendingPhoto();
                          }}
                          className={`absolute -top-2 -end-2 z-10 w-6 h-6 rounded-full border shadow flex items-center justify-center disabled:opacity-50 ${
                            isPink
                              ? 'bg-[#6b2b40] text-[#fff6f9] border-[#ffd8e4]/35 hover:bg-[#80364e]'
                              : 'bg-[#1f1c18] text-[#f5ecdc] border-white/25 hover:bg-[#342f29]'
                          }`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <div
                          className="relative w-full overflow-hidden rounded-[2px] bg-[#141210]"
                          style={{
                            aspectRatio: `${pendingPhoto.width} / ${pendingPhoto.height}`,
                            maxHeight: '175px',
                          }}
                        >
                          <img
                            src={pendingPhoto.previewUrl}
                            alt={t.photoPreviewLabel}
                            className="w-full h-full object-cover block"
                          />
                          {sendingPhoto && (
                            <div
                              dir={language === 'ar' ? 'rtl' : 'ltr'}
                              className="absolute inset-0 bg-black/55 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5 text-white text-[11px]"
                            >
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>{t.photoSendingLabel}</span>
                            </div>
                          )}
                        </div>
                        <div
                          className="mt-1.5 text-[9.5px] font-typewriter-mono tracking-wide opacity-60 text-center"
                          style={{ color: isPink ? '#5c2235' : '#2a2219' }}
                        >
                          POLAROID · READY
                        </div>
                      </div>
                    )}
                    {photoError && (
                      <p
                        dir={language === 'ar' ? 'rtl' : 'ltr'}
                        data-testid="compose-photo-error"
                        className="text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-500/10 rounded-lg px-2.5 py-1"
                      >
                        {photoError}
                      </p>
                    )}
                  </div>
                )}
                <textarea
                  ref={textareaRef}
                  value={draft}
                  onChange={handleTextareaChange}
                  onKeyDown={handleKeyDown}
                  onKeyUp={syncCaretFromDom}
                  onSelect={syncCaretFromDom}
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsPaperFolded(true);
                    syncCaretFromDom();
                  }}
                  onFocus={() => {
                    setIsPaperFolded(true);
                    syncCaretFromDom();
                    if (soundEnabled) {
                      soundEngine.unlock();
                    } else {
                      void soundEngine.preloadBuffers();
                    }
                    const el = textareaRef.current;
                    const pos = el ? (el.selectionStart ?? el.value.length) : 0;
                    const len = el ? el.value.length : 0;
                    if (pos >= Math.max(0, len - 2)) {
                      scheduleComposerScrollToBottom(false);
                    }
                  }}
                  placeholder={pendingPhoto ? t.photoCaptionPlaceholder : t.typingPlaceholder}
                  aria-label={pendingPhoto ? t.photoCaptionPlaceholder : t.typingPlaceholder}
                  data-testid="typewriter-input"
                  dir={draftDir}
                  lang={draftDir === 'rtl' ? 'ar' : 'en'}
                  inputMode="text"
                  rows={1}
                  autoComplete="on"
                  autoCorrect="on"
                  autoCapitalize="sentences"
                  spellCheck={true}
                  enterKeyHint="enter"
                  style={
                    {
                      color: activeInkHex,
                      caretColor: activeInkHex,
                      fontSize: '16px',
                      lineHeight: draftDir === 'rtl' ? 1.68 : 1.5,
                      '--ink-placeholder': `${activeInkHex}73`,
                    } as React.CSSProperties
                  }
                  className={`relative z-10 block w-full min-h-[28px] overflow-hidden resize-none border-0 bg-transparent ink-stamp-live break-words placeholder:text-[var(--ink-placeholder)] focus:outline-none ${
                    draftDir === 'rtl' ? 'font-typewriter-ar' : 'font-typewriter-en'
                  } ${isTwoSided ? 'text-right' : 'text-start'} ${
                    isPink
                      ? 'selection:bg-rose-400/35'
                      : 'selection:bg-[#c9a76c]/30'
                  }`}
                />
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Mechanical Carriage Bar with sliding head & T-hammer */}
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
          liveBroadcast={isNotes ? false : liveBroadcast}
          isConnected={isConnected}
          isMarginWarning={isMarginWarning}
          theme={theme}
        />
      </div>

      {/* Minimal Lower Paper Apron (below carriage rod) + quiet circular Send & "..." buttons */}
      <div
        className={`relative z-10 shrink-0 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isPaperFolded ? 'px-2 sm:px-6 md:px-10' : 'px-0'
        }`}
        onPointerDown={handlePaperPointerDown}
        onClick={handleEmptyPaperClick}
      >
        <div
          className={`relative flex flex-col px-4 sm:px-8 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isKeyboardOpen
              ? 'min-h-[50px] justify-center py-1'
              : 'justify-end pt-3 pb-[max(0.625rem,calc(0.25rem+env(safe-area-inset-bottom)*0.5))] sm:pb-3'
          }`}
          style={{
            backgroundColor: paperStyle.bg,
            backgroundImage:
              lamp === 'daylight'
                ? undefined
                : isPink
                  ? lamp === 'cozy'
                    ? 'radial-gradient(ellipse 260px 88px at 50% 0%, rgba(255, 242, 246, 0.16) 0%, rgba(114, 48, 68, 0.32) 74%)'
                    : 'radial-gradient(ellipse 260px 88px at 50% 0%, rgba(255, 242, 246, 0.08) 0%, rgba(114, 48, 68, 0.16) 74%)'
                  : lamp === 'cozy'
                    ? 'radial-gradient(ellipse 260px 88px at 50% 0%, rgba(255, 248, 228, 0.06) 0%, rgba(20, 17, 13, 0.48) 74%)'
                    : 'radial-gradient(ellipse 260px 88px at 50% 0%, rgba(255, 248, 228, 0.03) 0%, rgba(20, 17, 13, 0.24) 74%)',
            boxShadow: isPaperFolded
              ? 'inset 22px 0 30px -16px rgba(0,0,0,0.42), inset -22px 0 30px -16px rgba(0,0,0,0.42)'
              : 'none',
          }}
        >
          {/* Top shadow cast by the carriage rod onto lower paper */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-5"
            style={{
              background: isPink
                ? 'linear-gradient(180deg, rgba(114,48,68,0.22) 0%, transparent 100%)'
                : 'linear-gradient(180deg, rgba(0,0,0,0.3) 0%, transparent 100%)',
            }}
          />

          {/* Quiet corner utility & circular send controls matching Platen */}
          <div
            className="relative z-20 mx-auto w-full max-w-[560px] flex items-center justify-between gap-2.5"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Tactile cursor-stepping capsule when drafting so users can glide cleanly to any word */}
            <div className="min-w-0 flex items-center">
              {draft.length > 0 && (
                <div
                  dir="ltr"
                  data-testid="caret-nudge-controls"
                  className={`inline-flex items-center rounded-full p-0.5 gap-0.5 ${
                    isPink
                      ? 'farah-glass-card'
                      : paper === 'obsidian'
                        ? 'bg-[#2a2722]/85 border border-[#efe5d1]/15 shadow-md'
                        : 'bg-[#2c2720]/12 border border-[#2c2720]/20 backdrop-blur-sm'
                  }`}
                >
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      startCaretRepeat('word', 'left');
                    }}
                    onPointerUp={stopCaretRepeat}
                    onPointerCancel={stopCaretRepeat}
                    onPointerLeave={stopCaretRepeat}
                    aria-label={t.caretWordLeft}
                    title={t.caretWordLeft}
                    data-testid="caret-word-left-btn"
                    className={`min-h-[34px] min-w-[34px] rounded-full flex items-center justify-center transition-colors active:scale-[0.94] ${
                      isPink
                        ? 'text-white/95 hover:bg-white/20'
                        : paper === 'obsidian'
                          ? 'text-[#efe5d1]/85 hover:bg-white/10'
                          : 'text-[#2b251d]/80 hover:bg-black/10'
                    }`}
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      startCaretRepeat('char', 'left');
                    }}
                    onPointerUp={stopCaretRepeat}
                    onPointerCancel={stopCaretRepeat}
                    onPointerLeave={stopCaretRepeat}
                    aria-label={t.caretMoveLeft}
                    title={t.caretMoveLeft}
                    data-testid="caret-char-left-btn"
                    className={`min-h-[34px] min-w-[34px] rounded-full flex items-center justify-center transition-colors active:scale-[0.94] ${
                      isPink
                        ? 'text-white/95 hover:bg-white/20'
                        : paper === 'obsidian'
                          ? 'text-[#efe5d1]/85 hover:bg-white/10'
                          : 'text-[#2b251d]/80 hover:bg-black/10'
                    }`}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      startCaretRepeat('char', 'right');
                    }}
                    onPointerUp={stopCaretRepeat}
                    onPointerCancel={stopCaretRepeat}
                    onPointerLeave={stopCaretRepeat}
                    aria-label={t.caretMoveRight}
                    title={t.caretMoveRight}
                    data-testid="caret-char-right-btn"
                    className={`min-h-[34px] min-w-[34px] rounded-full flex items-center justify-center transition-colors active:scale-[0.94] ${
                      isPink
                        ? 'text-white/95 hover:bg-white/20'
                        : paper === 'obsidian'
                          ? 'text-[#efe5d1]/85 hover:bg-white/10'
                          : 'text-[#2b251d]/80 hover:bg-black/10'
                    }`}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      startCaretRepeat('word', 'right');
                    }}
                    onPointerUp={stopCaretRepeat}
                    onPointerCancel={stopCaretRepeat}
                    onPointerLeave={stopCaretRepeat}
                    aria-label={t.caretWordRight}
                    title={t.caretWordRight}
                    data-testid="caret-word-right-btn"
                    className={`min-h-[34px] min-w-[34px] rounded-full flex items-center justify-center transition-colors active:scale-[0.94] ${
                      isPink
                        ? 'text-white/95 hover:bg-white/20'
                        : paper === 'obsidian'
                          ? 'text-[#efe5d1]/85 hover:bg-white/10'
                          : 'text-[#2b251d]/80 hover:bg-black/10'
                    }`}
                  >
                    <ChevronsRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label
                aria-label={t.photoAttachBtn}
                title={t.photoAttachBtn}
                data-testid="attach-photo-btn"
                className={`relative overflow-hidden min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center transition-colors shrink-0 ${
                  photoBusy || sendingPhoto ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
                } ${
                  isPink
                    ? 'farah-glass-btn'
                    : paper === 'obsidian'
                      ? 'border border-[#efe5d1]/25 bg-[#2d2923]/80 text-[#e8dcc7] hover:bg-[#3a342c]'
                      : 'border border-[#2c2720]/20 bg-[#f0e6d5]/70 text-[#2c251c] hover:bg-[#f7efe2]'
                }`}
              >
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  disabled={photoBusy || sendingPhoto}
                  onChange={(e) => void handlePhotoFileSelected(e)}
                  aria-label={t.photoAttachBtn}
                  data-testid="polaroid-file-input"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                {photoBusy ? (
                  <Loader2 className="w-[18px] h-[18px] animate-spin pointer-events-none" />
                ) : (
                  <Camera className="w-[18px] h-[18px] pointer-events-none" />
                )}
              </label>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleSendDraft()}
                disabled={(draft.trim().length === 0 && !pendingPhoto) || photoBusy || sendingPhoto}
                aria-label={t.sendBtn}
                title={t.sendBtn}
                data-testid="stamp-send-btn"
                className={`min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center transition-all shrink-0 ${
                  isPink
                    ? (draft.trim().length > 0 || pendingPhoto) && !photoBusy && !sendingPhoto
                      ? 'farah-glass-btn-active active:scale-[0.96]'
                      : 'farah-glass-btn opacity-55 cursor-not-allowed'
                    : (draft.trim().length > 0 || pendingPhoto) && !photoBusy && !sendingPhoto
                      ? 'bg-[#d7b679] text-[#1d1b18] shadow-md hover:bg-[#e3c78f] active:scale-[0.96]'
                      : 'bg-[#2c2924]/45 text-[#d4cab7]/40 border border-[#efe5d1]/10 cursor-not-allowed'
                }`}
              >
                {sendingPhoto ? (
                  <Loader2 className="w-[18px] h-[18px] animate-spin" />
                ) : (
                  <CornerDownLeft className="w-[18px] h-[18px]" />
                )}
              </button>

              {/* Signature circular "..." menu button */}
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
        </div>
      </div>
    </section>
  );
};
