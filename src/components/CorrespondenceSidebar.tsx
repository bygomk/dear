import React, { useState } from 'react';
import {
  Check,
  Home,
  Link2,
  LogOut,
  Mail,
  NotebookPen,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  AppTheme,
  LocalReadCursor,
  PartnerPublicProfile,
  RoomSummary,
  UserProfile,
} from '../types';
import { COPY } from '../utils/i18n';
import {
  buildUserInviteLink,
  computeRoomUnreadInfo,
  formatDraftPreview,
  formatStampDate,
  isValidHandleFormat,
  normalizeHandle,
  resolvePartnerDisplay,
  type RoomDraftMap,
} from '../utils/typewriter';
import { ProfileAvatar } from './ProfileAvatar';

interface CorrespondenceSidebarProps {
  openMobile: boolean;
  onCloseMobile: () => void;
  language: AppLanguage;
  theme?: AppTheme;
  currentUser: UserProfile;
  onGoogleSignOut: () => Promise<void>;
  rooms: RoomSummary[];
  partnerProfiles: Record<string, PartnerPublicProfile>;
  localReadState: Record<string, LocalReadCursor>;
  roomDrafts?: RoomDraftMap;
  totalUnread: number;
  activeRoomCode: string | null;
  onSelectRoom: (code: string) => void;
  onDeleteRoom: (room: RoomSummary) => void;
  onOpenNotes: () => void;
  onGoHome: () => void;
  onSearchByHandle: (handle: string) => Promise<UserProfile | null>;
  onStartDirect: (targetHandle: string) => Promise<void>;
  onOpenProfileSettings: () => void;
}

export const CorrespondenceSidebar: React.FC<CorrespondenceSidebarProps> = ({
  openMobile,
  onCloseMobile,
  language,
  theme = 'classic',
  currentUser,
  onGoogleSignOut,
  rooms,
  partnerProfiles,
  localReadState,
  roomDrafts = {},
  totalUnread,
  activeRoomCode,
  onSelectRoom,
  onDeleteRoom,
  onOpenNotes,
  onGoHome,
  onSearchByHandle,
  onStartDirect,
  onOpenProfileSettings,
}) => {
  const t = COPY[language];
  const isRtl = language === 'ar';
  const isPink = theme === 'farah-pink-world';
  const notesRoom = rooms.find((r) => r.kind === 'notes');
  const directRooms = rooms.filter((r) => r.kind === 'direct');

  const [searchInput, setSearchInput] = useState('');
  const [searchStatus, setSearchStatus] = useState<'idle' | 'searching' | 'found' | 'not_found' | 'self' | 'invalid'>('idle');
  const [foundUser, setFoundUser] = useState<UserProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);

  const handleCopyInviteLink = async () => {
    const link = buildUserInviteLink(
      typeof window !== 'undefined' ? window.location.origin : '',
      currentUser.handle
    );
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      // Ignore clipboard failures if blocked by browser policy
    }
  };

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

  const handleStartFound = async () => {
    if (!foundUser || busy) return;
    setBusy(true);
    try {
      await onStartDirect(foundUser.handle);
      setSearchInput('');
      setFoundUser(null);
      setSearchStatus('idle');
      onCloseMobile();
    } finally {
      setBusy(false);
    }
  };

  const content = (
    <aside
      dir={isRtl ? 'rtl' : 'ltr'}
      data-theme={theme}
      className={`h-full w-full lg:w-[320px] xl:w-[340px] flex flex-col border-e ${
        isPink
          ? 'farah-glass-panel text-[#fff9fb] border-white/30'
          : 'bg-[#221f1b] text-[#ede3d2] border-white/[0.07]'
      }`}
    >
      {/* Clean Top Header */}
      <div
        className={`px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 flex items-center justify-between border-b ${
          isPink ? 'border-white/25' : 'border-white/[0.07]'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onGoHome();
            onCloseMobile();
          }}
          aria-label={t.homeDeskLabel}
          data-testid="sidebar-home-btn"
          dir="ltr"
          className={`px-3 py-1.5 -ms-2.5 rounded-2xl text-lg font-semibold tracking-tight whitespace-nowrap font-typewriter-en transition-colors ${
            isPink ? 'farah-glass-btn' : 'hover:bg-white/[0.06]'
          }`}
        >
          {t.appName}
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label={t.close}
          className={`lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full transition-colors ${
            isPink ? 'farah-glass-btn' : 'hover:bg-white/10'
          }`}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Home + Pinned Personal Notes + Direct Correspondence Archive List */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        <button
          type="button"
          data-testid="sidebar-start-item"
          onClick={() => {
            onGoHome();
            onCloseMobile();
          }}
          className={`w-full text-start px-3.5 py-2.5 rounded-2xl transition-colors flex items-center gap-2.5 border ${
            isPink
              ? activeRoomCode === null
                ? 'farah-glass-btn-active font-semibold'
                : 'farah-glass-btn'
              : activeRoomCode === null
                ? 'bg-[#332e27] text-[#f5ecdc] border-[#d7b679]/40'
                : 'bg-[#1c1915]/45 text-[#dad0be] border-white/[0.06] hover:bg-[#2a2620]'
          }`}
        >
          <Home
            className={`w-4 h-4 shrink-0 ${
              isPink
                ? activeRoomCode === null
                  ? 'text-[#6d223b]'
                  : 'text-[#fff7fa]'
                : 'text-[#d7b679]'
            }`}
          />
          <span className="text-sm font-medium">{t.homeBtn}</span>
        </button>

        <button
          type="button"
          data-testid="notes-room-item"
          onClick={() => {
            onOpenNotes();
            onCloseMobile();
          }}
          className={`w-full text-start px-3 py-3 rounded-2xl transition-colors flex flex-col gap-1 border ${
            isPink
              ? notesRoom && notesRoom.code === activeRoomCode
                ? 'farah-glass-btn-active'
                : 'farah-glass-btn'
              : notesRoom && notesRoom.code === activeRoomCode
                ? 'bg-[#332e27] text-[#f5ecdc] border-[#d7b679]/35'
                : 'bg-[#1c1915]/55 text-[#dad0be] border-white/[0.06] hover:bg-[#2a2620]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium flex items-center gap-2 truncate">
              <NotebookPen
                className={`w-4 h-4 shrink-0 ${
                  isPink
                    ? notesRoom && notesRoom.code === activeRoomCode
                      ? 'text-[#6d223b]'
                      : 'text-[#fff7fa]'
                    : 'text-[#d7b679]'
                }`}
              />
              <span>{t.notesTitle}</span>
            </span>
            <span
              className={`text-[11px] font-typewriter-mono shrink-0 ${
                isPink
                  ? notesRoom && notesRoom.code === activeRoomCode
                    ? 'text-[#6d223b]/85'
                    : 'text-[#ffeef3]/85'
                  : 'text-[#d7b679]/85'
              }`}
            >
              {t.notesBadge}
            </span>
          </div>
          {(() => {
            const notesDraft = notesRoom ? formatDraftPreview(roomDrafts[notesRoom.code] || '') : '';
            if (notesDraft) {
              return (
                <p
                  data-testid="sidebar-notes-draft"
                  className={`text-xs truncate flex items-center gap-1.5 ${
                    isPink
                      ? notesRoom && notesRoom.code === activeRoomCode
                        ? 'text-[#6d223b]/85'
                        : 'text-[#fff7fa]'
                      : 'text-[#e5cfa4]'
                  }`}
                >
                  <span
                    className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                      isPink
                        ? notesRoom && notesRoom.code === activeRoomCode
                          ? 'bg-[#6d223b]/15 text-[#6d223b]'
                          : 'bg-white/25 text-white'
                        : 'bg-[#d7b679]/20 text-[#e4c385]'
                    }`}
                  >
                    {t.draftLabel}
                  </span>
                  <span className="truncate">{notesDraft}</span>
                </p>
              );
            }
            return (
              <p
                className={`text-xs truncate ${
                  isPink
                    ? notesRoom && notesRoom.code === activeRoomCode
                      ? 'text-[#6d223b]/75'
                      : 'text-[#ffeaf0]/80'
                    : 'text-[#b7aa94]/80'
                }`}
              >
                {notesRoom?.lastMessagePreview || t.notesSubtitle}
              </p>
            );
          })()}
        </button>

        <div
          className={`px-2 pt-2 pb-1 flex items-center justify-between gap-2 text-xs font-medium ${
            isPink ? 'text-[#fff0f5]' : 'text-[#b5a890]'
          }`}
        >
          <span>{t.inboxTitle}</span>
          {totalUnread > 0 && (
            <span
              data-testid="sidebar-total-unread"
              aria-label={`${totalUnread} ${t.unreadMessagesLabel}`}
              className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-typewriter-mono font-bold tabular-nums inline-flex items-center justify-center ${
                isPink ? 'bg-[#fff2f6] text-[#6d223b]' : 'bg-[#d7b679] text-[#1d1b18]'
              }`}
            >
              {totalUnread > 99 ? '99+' : totalUnread}
            </span>
          )}
        </div>
        {directRooms.length === 0 ? (
          <p
            className={`px-2 py-2 text-xs leading-relaxed ${
              isPink ? 'text-[#ffeef3]/85' : 'text-[#9e927d]'
            }`}
          >
            {t.noConversationsYet}
          </p>
        ) : (
          directRooms.map((room) => {
            const isActive = room.code === activeRoomCode;
            const partner = resolvePartnerDisplay(room, currentUser.id, partnerProfiles);
            const { hasUnread, unreadCount } = computeRoomUnreadInfo(
              room,
              currentUser.id,
              activeRoomCode,
              localReadState
            );
            return (
              <div
                key={room.code}
                className={`group flex items-stretch gap-1 rounded-2xl border transition-colors ${
                  isPink
                    ? isActive
                      ? 'farah-glass-btn-active'
                      : hasUnread
                        ? 'farah-glass-card ring-1 ring-white/55'
                        : 'farah-glass-btn'
                    : isActive
                      ? 'bg-[#332e27] text-[#f5ecdc] border-[#d7b679]/35'
                      : hasUnread
                        ? 'bg-[#2a251e] text-[#f5ecdc] border-[#d7b679]/30 hover:bg-[#322d25]'
                        : 'text-[#dad0be] border-transparent hover:bg-[#2a2620]'
                }`}
              >
                <button
                  type="button"
                  data-testid={`sidebar-room-${room.code}`}
                  onClick={() => {
                    onSelectRoom(room.code);
                    onCloseMobile();
                  }}
                  className="flex-1 min-w-0 text-start px-3 py-3 flex items-start gap-2.5"
                >
                  <div className="relative shrink-0 pt-0.5">
                    <ProfileAvatar
                      avatarUrl={partner.avatarUrl}
                      displayName={partner.displayName}
                      handle={partner.handle}
                      size="md"
                      theme={theme}
                    />
                    {hasUnread && (
                      <span
                        aria-hidden="true"
                        className={`absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full ring-2 ${
                          isPink
                            ? 'bg-[#fff2f6] ring-[#a86277]'
                            : 'bg-[#d7b679] ring-[#221f1b]'
                        }`}
                      />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm truncate ${
                          isPink && isActive
                            ? 'font-semibold text-[#5b1f33]'
                            : hasUnread
                              ? isPink
                                ? 'font-semibold text-[#fff9fb]'
                                : 'font-semibold text-[#f8f0df]'
                              : 'font-medium'
                        }`}
                      >
                        {partner.displayName}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {hasUnread && (
                          <span
                            data-testid={`unread-badge-${room.code}`}
                            aria-label={`${unreadCount} ${t.unreadMessagesLabel}`}
                            className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-typewriter-mono font-bold tabular-nums inline-flex items-center justify-center ${
                              isPink
                                ? 'bg-[#fff2f6] text-[#6d223b]'
                                : 'bg-[#d7b679] text-[#1d1b18]'
                            }`}
                          >
                            {unreadCount > 99 ? '99+' : unreadCount}
                          </span>
                        )}
                        {partner.handle && (
                          <span
                            dir="ltr"
                            className={`text-[11px] font-typewriter-mono truncate max-w-[82px] ${
                              isPink
                                ? isActive
                                  ? 'text-[#6d223b]/80'
                                  : 'text-[#ffeef3]/85'
                                : 'text-[#b5a890]'
                            }`}
                          >
                            @{partner.handle}
                          </span>
                        )}
                      </div>
                    </div>
                    <div
                      className={`flex items-center gap-1.5 text-[11px] truncate ${
                        isPink
                          ? isActive
                            ? 'text-[#6d223b]/75'
                            : 'text-[#ffeaf0]/80'
                          : 'text-[#9e927d]'
                      }`}
                    >
                      <span className="tabular-nums">{room.messageCount}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatStampDate(room.updatedAt)}</span>
                    </div>
                    {(() => {
                      const roomDraft = formatDraftPreview(roomDrafts[room.code] || '');
                      if (roomDraft) {
                        return (
                          <p
                            data-testid={`sidebar-draft-${room.code}`}
                            className={`text-xs truncate flex items-center gap-1.5 ${
                              isPink
                                ? isActive
                                  ? 'text-[#5b1f33]/90'
                                  : 'text-[#fff8fa]'
                                : 'text-[#e5cfa4]'
                            }`}
                          >
                            <span
                              className={`shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                                isPink
                                  ? isActive
                                    ? 'bg-[#6d223b]/15 text-[#6d223b]'
                                    : 'bg-white/25 text-white'
                                  : 'bg-[#d7b679]/20 text-[#e4c385]'
                              }`}
                            >
                              {t.draftLabel}
                            </span>
                            <span className="truncate">{roomDraft}</span>
                          </p>
                        );
                      }
                      if (!room.lastMessagePreview) return null;
                      return (
                        <p
                          className={`text-xs truncate ${
                            isPink
                              ? isActive
                                ? 'text-[#5b1f33]/85'
                                : hasUnread
                                  ? 'text-[#fff8fa] font-medium'
                                  : 'text-[#ffeef3]/85'
                              : hasUnread
                                ? 'text-[#e5d9c3] font-medium'
                                : 'text-[#b7aa94]/80'
                          }`}
                        >
                          {room.lastMessagePreview}
                        </p>
                      );
                    })()}
                  </div>
                </button>
                <button
                  type="button"
                  data-testid={`delete-room-btn-${room.code}`}
                  aria-label={`${t.deleteConversationBtn} — ${partner.displayName}`}
                  title={t.deleteConversationBtn}
                  onClick={() => onDeleteRoom(room)}
                  className={`shrink-0 self-center me-1.5 min-h-[34px] min-w-[34px] rounded-xl flex items-center justify-center opacity-70 lg:opacity-55 lg:group-hover:opacity-100 focus:opacity-100 transition-all ${
                    isPink
                      ? isActive
                        ? 'text-[#6d223b]/80 hover:bg-[#6d223b]/10'
                        : 'text-[#fff4f7]/80 hover:text-white hover:bg-white/15'
                      : 'text-[#9e927d] hover:text-rose-300 hover:bg-rose-950/35'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Thumb-Friendly Dock: Find Writer + User Identity & Invite */}
      <div
        className={`shrink-0 border-t ${
          isPink
            ? 'border-white/25 bg-white/[0.08] backdrop-blur-xl'
            : 'border-white/[0.08] bg-[#1e1b17]/95'
        }`}
      >
        {/* Find Writer by @username */}
        <div
          className={`px-4 pt-2.5 pb-2 space-y-2 border-b ${
            isPink ? 'border-white/20' : 'border-white/[0.06]'
          }`}
        >
          {searchStatus === 'found' && foundUser && (
            <div
              data-testid="found-user-card"
              className={`p-3 rounded-2xl flex items-center justify-between gap-2 ${
                isPink
                  ? 'farah-glass-card'
                  : 'bg-[#161411] border border-[#d7b679]/30'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ProfileAvatar
                  avatarUrl={foundUser.avatarUrl}
                  displayName={foundUser.displayName}
                  handle={foundUser.handle}
                  size="sm"
                  theme={theme}
                />
                <div className="min-w-0">
                  <div
                    className={`text-xs font-semibold truncate ${
                      isPink ? 'text-[#fff9fb]' : 'text-[#f5ecdc]'
                    }`}
                  >
                    {foundUser.displayName}
                  </div>
                  <div
                    dir="ltr"
                    className={`text-[11px] font-typewriter-mono truncate text-start ${
                      isPink ? 'text-[#ffeef3]/85' : 'text-[#cbbda4]/80'
                    }`}
                  >
                    @{foundUser.handle}
                  </div>
                  {foundUser.bio && (
                    <div
                      className={`text-[10.5px] truncate mt-0.5 ${
                        isPink ? 'text-[#ffeaf0]/75' : 'text-[#cbbda4]/65'
                      }`}
                    >
                      {foundUser.bio}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleStartFound()}
                disabled={busy}
                data-testid="start-direct-btn"
                className={`min-h-[36px] px-3 rounded-2xl text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                  isPink
                    ? 'farah-glass-btn-active'
                    : 'bg-[#d7b679] text-[#1d1b18] hover:bg-[#e3c78f]'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{t.startCorrespondence}</span>
              </button>
            </div>
          )}

          {searchStatus === 'not_found' && (
            <p
              className={`text-[11px] ${
                isPink ? 'text-[#fff4f7]' : 'text-amber-300/90'
              }`}
            >
              {t.userNotFound}
            </p>
          )}
          {searchStatus === 'self' && (
            <p
              className={`text-[11px] ${
                isPink ? 'text-[#ffeef3]' : 'text-[#cbbda4]/80'
              }`}
            >
              {t.selfSearchNotice}
            </p>
          )}
          {searchStatus === 'invalid' && (
            <p
              className={`text-[11px] ${
                isPink ? 'text-[#fff4f7]' : 'text-amber-300/90'
              }`}
            >
              {t.invalidHandleError}
            </p>
          )}

          <form onSubmit={(e) => void handleSearchSubmit(e)} className="flex gap-1.5">
            <div className="relative flex-1">
              <Search
                className={`w-3.5 h-3.5 pointer-events-none absolute top-1/2 -translate-y-1/2 start-3 ${
                  isPink ? 'text-[#fff2f6]/80' : 'text-[#cbbda4]/65'
                }`}
              />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (searchStatus !== 'idle') setSearchStatus('idle');
                }}
                placeholder={t.searchHandlePlaceholder}
                dir={searchInput ? 'ltr' : isRtl ? 'rtl' : 'ltr'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="search"
                data-testid="search-handle-input"
                className={`w-full h-10 rounded-2xl text-base sm:text-xs font-typewriter-mono ${
                  isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
                } ${
                  isPink
                    ? 'farah-glass-input'
                    : 'bg-[#151310] border border-white/[0.08] text-[#f0e6d2] placeholder:text-[#9c907b] focus:outline-none focus:border-[#d7b679]'
                }`}
              />
            </div>
            <button
              type="submit"
              disabled={searchStatus === 'searching' || !searchInput.trim()}
              data-testid="search-handle-btn"
              className={`min-h-[40px] px-3.5 rounded-2xl text-xs font-semibold disabled:opacity-45 transition-colors whitespace-nowrap ${
                isPink
                  ? 'farah-glass-btn-active'
                  : 'bg-[#d7b679] text-[#1d1b18] hover:bg-[#e3c78f]'
              }`}
            >
              {searchStatus === 'searching' ? '...' : t.searchBtn}
            </button>
          </form>
        </div>

        {/* Authenticated User Identity & Invite Link Footer */}
        <div className="px-4 pt-2.5 pb-[max(0.75rem,calc(0.2rem+env(safe-area-inset-bottom)*0.4))] sm:pb-3 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <ProfileAvatar
                avatarUrl={currentUser.avatarUrl}
                displayName={currentUser.displayName}
                handle={currentUser.handle}
                size="md"
                theme={theme}
              />
              <div className="min-w-0">
                <div className="text-sm font-medium truncate">
                  {currentUser.displayName}
                </div>
                <div
                  dir="ltr"
                  className={`text-xs font-typewriter-mono truncate text-start ${
                    isPink ? 'text-[#fff0f4]/90' : 'text-[#d7b679]/90'
                  }`}
                >
                  @{currentUser.handle}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="sidebar-edit-profile-btn"
                onClick={() => {
                  onCloseMobile();
                  onOpenProfileSettings();
                }}
                className={`min-h-[36px] px-2.5 rounded-2xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  isPink
                    ? 'farah-glass-btn'
                    : 'bg-[#2f2b25] hover:bg-[#3a352e] text-[#e8dcc8]'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>{t.switchUserBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => void onGoogleSignOut()}
                aria-label={t.googleSignOut}
                title={t.googleSignOut}
                data-testid="google-signout-btn"
                className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-2xl transition-colors ${
                  isPink
                    ? 'farah-glass-btn'
                    : 'bg-[#2f2b25] hover:bg-[#3a352e] text-[#d4cab7]'
                }`}
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {currentUser.bio && (
            <p
              data-testid="sidebar-user-bio"
              className={`text-xs leading-relaxed truncate ${
                isPink ? 'text-[#ffeef3]/85' : 'text-[#cbbda4]/75'
              }`}
            >
              {currentUser.bio}
            </p>
          )}
          <button
            type="button"
            data-testid="copy-invite-link-btn"
            onClick={() => void handleCopyInviteLink()}
            className={`w-full min-h-[34px] px-3 rounded-xl text-[11.5px] font-medium flex items-center justify-between gap-2 transition-colors ${
              isPink
                ? 'farah-glass-btn'
                : 'bg-[#151310] hover:bg-[#2a2620] border border-white/[0.07] text-[#e5d8bf]'
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              {inviteCopied ? (
                <Check
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isPink ? 'text-emerald-200' : 'text-emerald-300'
                  }`}
                />
              ) : (
                <Link2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isPink ? 'text-[#fff7fa]' : 'text-[#d7b679]'
                  }`}
                />
              )}
              <span className="truncate">
                {inviteCopied ? t.inviteLinkCopied : t.copyInviteLinkBtn}
              </span>
            </span>
            <span
              dir="ltr"
              className={`text-[10.5px] font-typewriter-mono truncate max-w-[110px] ${
                isPink ? 'text-[#ffeef3]/85' : 'text-[#cbbda4]/70'
              }`}
            >
              @{currentUser.handle}
            </span>
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full shrink-0">{content}</div>

      {openMobile && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden bg-black/65 backdrop-blur-sm"
          onClick={onCloseMobile}
        >
          <div
            className="w-[86vw] max-w-[340px] h-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {content}
          </div>
        </div>
      )}
    </>
  );
};
