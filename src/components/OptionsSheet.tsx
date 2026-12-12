import React, { useEffect, useRef, useState } from 'react';
import { Bell, Camera, Check, Download, FileText, Inbox, Link2, MessageSquare, MessageSquarePlus, Palette, Send, Trash2, Volume2, X } from 'lucide-react';
import type {
  AppLanguage,
  AppTheme,
  FeedbackEntry,
  InkColor,
  LampMode,
  PaperStock,
  PhotoRevealMode,
  SoundProfile,
  TypewriterSettings,
  UserProfile,
} from '../types';
import { COPY } from '../utils/i18n';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  type BrowserNotificationPermission,
} from '../utils/notifications';
import { soundEngine } from '../utils/soundEngine';
import {
  buildUserInviteLink,
  formatStampDate,
  isValidHandleFormat,
  MAX_BIO_CHARS,
  normalizeHandle,
  sanitizeAvatarUrl,
  sanitizeBio,
} from '../utils/typewriter';
import { processAvatarImageFile, ProfileAvatar } from './ProfileAvatar';
import { PWAInstallButton } from './PWAInstallButton';

export interface ProfileSavePayload {
  displayName: string;
  handle: string;
  bio: string;
  avatarUrl: string;
}

interface OptionsSheetProps {
  open: boolean;
  onClose: () => void;
  currentUser: UserProfile;
  onSaveProfile: (payload: ProfileSavePayload) => Promise<void>;
  settings: TypewriterSettings;
  onChangeSettings: (patch: Partial<TypewriterSettings>) => void;
  hasActiveThread: boolean;
  canDeleteThread?: boolean;
  onDeleteThread?: () => void;
  onExportTxt: () => void;
  onSubmitFeedback: (message: string) => Promise<boolean>;
  onRequestDeleteAccount?: () => void;
  isAdmin?: boolean;
  adminFeedback?: FeedbackEntry[];
  onDeleteFeedback?: (id: string) => Promise<void>;
  focusSection?: 'feedback' | null;
  onConsumedFocusSection?: () => void;
}

export const OptionsSheet: React.FC<OptionsSheetProps> = ({
  open,
  onClose,
  currentUser,
  onSaveProfile,
  settings,
  onChangeSettings,
  hasActiveThread,
  canDeleteThread = false,
  onDeleteThread,
  onExportTxt,
  onSubmitFeedback,
  onRequestDeleteAccount,
  isAdmin = false,
  adminFeedback = [],
  onDeleteFeedback,
  focusSection = null,
  onConsumedFocusSection,
}) => {
  const [profileName, setProfileName] = useState(currentUser.displayName);
  const [profileHandle, setProfileHandle] = useState(currentUser.handle);
  const [profileBio, setProfileBio] = useState(currentUser.bio || '');
  const [profileAvatarUrl, setProfileAvatarUrl] = useState(
    sanitizeAvatarUrl(currentUser.avatarUrl)
  );
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [profileStatus, setProfileStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [profileError, setProfileError] = useState<string | null>(null);

  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackStatus, setFeedbackStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [inviteCopied, setInviteCopied] = useState(false);
  const [notifPermission, setNotifPermission] = useState<BrowserNotificationPermission>(
    getBrowserNotificationPermission
  );
  const [notifBusy, setNotifBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const feedbackSectionRef = useRef<HTMLDivElement | null>(null);
  const feedbackInputRef = useRef<HTMLTextAreaElement | null>(null);
  const wasOpenRef = useRef(false);
  const lastUserIdRef = useRef(currentUser.id);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    const switchedUser = open && lastUserIdRef.current !== currentUser.id;
    wasOpenRef.current = open;
    lastUserIdRef.current = currentUser.id;

    if (justOpened || switchedUser) {
      void soundEngine.preloadBuffers();
      setNotifPermission(getBrowserNotificationPermission());
      setProfileName(currentUser.displayName);
      setProfileHandle(currentUser.handle);
      setProfileBio(currentUser.bio || '');
      setProfileAvatarUrl(sanitizeAvatarUrl(currentUser.avatarUrl));
      setAvatarBusy(false);
      setProfileStatus('idle');
      setProfileError(null);
    } else if (!open) {
      setFeedbackStatus((prev) => (prev === 'sending' ? prev : 'idle'));
    }
  }, [open, currentUser]);

  useEffect(() => {
    if (!open || focusSection !== 'feedback') return;
    const timer = window.setTimeout(() => {
      feedbackSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      feedbackInputRef.current?.focus();
      onConsumedFocusSection?.();
    }, 90);
    return () => window.clearTimeout(timer);
  }, [open, focusSection, onConsumedFocusSection]);

  if (!open) return null;

  const t = COPY[settings.language];
  const isRtl = settings.language === 'ar';
  const isPink = settings.theme === 'farah-pink-world';

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileError(null);
    setAvatarBusy(true);
    try {
      const processed = await processAvatarImageFile(file);
      setProfileAvatarUrl(processed);
      if (profileStatus !== 'idle') setProfileStatus('idle');
    } catch {
      setProfileError(t.avatarError);
      setProfileStatus('error');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileStatus === 'saving' || avatarBusy) return;
    const cleanHandle = normalizeHandle(profileHandle);
    if (!isValidHandleFormat(cleanHandle)) {
      setProfileError(t.invalidHandleError);
      setProfileStatus('error');
      return;
    }
    setProfileError(null);
    setProfileStatus('saving');
    try {
      await onSaveProfile({
        displayName: profileName.trim().slice(0, 40) || cleanHandle,
        handle: cleanHandle,
        bio: sanitizeBio(profileBio),
        avatarUrl: sanitizeAvatarUrl(profileAvatarUrl),
      });
      setProfileStatus('saved');
    } catch (err) {
      if (err instanceof Error && err.message === 'HANDLE_TAKEN') {
        setProfileError(t.handleTakenError);
      } else if (err instanceof Error && err.message === 'INVALID_HANDLE') {
        setProfileError(t.invalidHandleError);
      } else {
        setProfileError(t.signInFailed);
      }
      setProfileStatus('error');
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = feedbackText.trim();
    if (!trimmed || feedbackStatus === 'sending') return;
    setFeedbackStatus('sending');
    const ok = await onSubmitFeedback(trimmed);
    if (ok) {
      setFeedbackText('');
      setFeedbackStatus('sent');
    } else {
      setFeedbackStatus('error');
    }
  };

  const lampOptions: { value: LampMode; label: string }[] = [
    { value: 'cozy', label: t.lampCozy },
    { value: 'desk', label: t.lampDesk },
    { value: 'daylight', label: t.lampDaylight },
  ];

  const paperOptions: { value: PaperStock; label: string }[] = [
    { value: 'kraft', label: t.paperKraft },
    { value: 'cream', label: t.paperCream },
    { value: 'obsidian', label: t.paperObsidian },
  ];

  const inkOptions: { value: InkColor; label: string; swatch: string }[] = [
    { value: 'carbon', label: t.inkCarbon, swatch: '#1c1915' },
    { value: 'cobalt', label: t.inkCobalt, swatch: '#154c96' },
    { value: 'crimson', label: t.inkCrimson, swatch: '#8c2118' },
  ];

  const langOptions: { value: AppLanguage; label: string }[] = [
    { value: 'ar', label: 'العربية' },
    { value: 'en', label: 'English' },
  ];

  const soundProfileOptions: { value: SoundProfile; label: string }[] = [
    { value: 'olympia', label: t.soundOlympia },
    { value: 'ivory', label: t.soundIvory },
    { value: 'brass', label: t.soundBrass },
  ];

  const themeOptions: { value: AppTheme; label: string; swatch: string }[] = [
    { value: 'classic', label: t.themeClassic, swatch: '#2a2722' },
    { value: 'farah-pink-world', label: t.themeFarahPink, swatch: '#cf8397' },
  ];

  const photoRevealOptions: { value: PhotoRevealMode; label: string; desc: string }[] = [
    { value: 'shake', label: t.photoRevealShake, desc: t.photoRevealShakeDesc },
    { value: 'print', label: t.photoRevealPrint, desc: t.photoRevealPrintDesc },
  ];

  const sectionDivider = isPink
    ? 'border-white/25'
    : 'border-white/10';
  const mutedLabel = isPink
    ? 'text-[#ffeaf0]/90'
    : 'text-[#cbbda4]';
  const bodyText = isPink
    ? 'text-[#fff7fa]'
    : 'text-[#e8decb]';
  const accentText = isPink
    ? 'text-[#fff4f8]'
    : 'text-[#d7b679]';
  const groupCardClass = isPink
    ? 'farah-glass-card rounded-2xl p-3.5 space-y-3.5'
    : 'rounded-2xl p-3.5 space-y-3.5 bg-[#1f1c18] border border-white/[0.07]';
  const groupInnerDivider = isPink
    ? 'border-white/20'
    : 'border-white/[0.06]';
  const trackContainerClass = isPink
    ? 'grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-white/12 border border-white/25'
    : 'grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#161411] border border-white/[0.06]';
  const twoColTrackClass = isPink
    ? 'grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-white/12 border border-white/25'
    : 'grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#161411] border border-white/[0.06]';
  const offToggleClass = isPink
    ? 'farah-glass-btn opacity-80'
    : 'bg-[#161411] border border-white/[0.06] text-[#cbbda4] hover:text-white';
  const hintBoxClass = isPink
    ? 'text-[#fff3f7]/90 bg-white/12 border border-white/20'
    : 'text-[#cbbda4]/75 bg-[#161411]/85 border border-white/[0.05]';
  const activeSegClass = isPink
    ? 'farah-glass-btn-active font-semibold'
    : 'bg-[#d7b679] text-[#1d1b18]';
  const inactiveSegClass = isPink
    ? 'farah-glass-btn opacity-85 hover:opacity-100'
    : 'text-[#d8ccb8] hover:text-white';

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 ${
        isPink
          ? 'bg-[#5c2638]/45 backdrop-blur-md'
          : 'bg-black/65 backdrop-blur-sm'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.optionsTitle}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border shadow-2xl max-h-[88vh] overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 space-y-5 ${
          isPink
            ? 'farah-glass-panel text-[#fff8fa]'
            : 'border-[#e7dcc7]/15 bg-[#2a2722] text-[#f0e6d2]'
        }`}
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold">{t.optionsTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full transition-colors ${
              isPink ? 'farah-glass-btn' : 'hover:bg-white/10'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Profile Customization Setting */}
        <form
          onSubmit={(e) => void handleProfileSubmit(e)}
          data-testid="profile-customization-form"
          className={`rounded-2xl p-3.5 space-y-3 ${
            isPink
              ? 'farah-glass-card'
              : 'bg-[#1f1c18] border border-white/[0.07]'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <span className={`text-xs font-semibold ${accentText}`}>
              {t.profileSectionTitle}
            </span>
            {profileStatus === 'saved' && (
              <span
                data-testid="profile-saved-badge"
                className={`inline-flex items-center gap-1 text-[11px] ${
                  isPink ? 'text-emerald-100' : 'text-emerald-300'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>{t.profileSavedLabel}</span>
              </span>
            )}
          </div>

          {/* Live Compact Preview + Profile Photo Controls */}
          <div
            className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 border ${
              isPink
                ? 'bg-white/12 border-white/25'
                : 'bg-[#27241f] border-white/[0.05]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <ProfileAvatar
                avatarUrl={profileAvatarUrl}
                displayName={profileName.trim() || currentUser.displayName}
                handle={profileHandle || currentUser.handle}
                size="lg"
                theme={settings.theme}
              />
              <div className="min-w-0">
                <div
                  className={`text-sm font-medium truncate ${
                    isPink ? 'text-white' : 'text-[#f5ecdc]'
                  }`}
                >
                  {profileName.trim() || currentUser.displayName}
                </div>
                <div
                  dir="ltr"
                  className={`text-[11px] font-typewriter-mono truncate text-start ${
                    isPink
                      ? 'text-[#ffe6ef]'
                      : 'text-[#d7b679]/85'
                  }`}
                >
                  @{profileHandle || currentUser.handle}
                </div>
                {profileBio.trim() && (
                  <p
                    className={`text-[11px] truncate mt-0.5 ${
                      isPink
                        ? 'text-[#ffeaf1]/80'
                        : 'text-[#cbbda4]/80'
                    }`}
                  >
                    {profileBio}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/*"
                onChange={(e) => void handleAvatarSelected(e)}
                aria-label={t.avatarLabel}
                data-testid="profile-avatar-file-input"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarBusy || profileStatus === 'saving'}
                data-testid="profile-avatar-upload-btn"
                className={`min-h-[34px] px-2.5 rounded-xl text-[11px] font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  isPink
                    ? 'farah-glass-btn'
                    : 'bg-[#161411] border border-white/10 text-[#f0e6d2] hover:border-[#d7b679]/60 hover:text-white'
                }`}
              >
                <Camera
                  className={`w-3.5 h-3.5 ${
                    isPink ? 'text-white' : 'text-[#d7b679]'
                  }`}
                />
                <span>{profileAvatarUrl ? t.changeAvatarBtn : t.uploadAvatarBtn}</span>
              </button>
              {profileAvatarUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setProfileAvatarUrl('');
                    setProfileError(null);
                    if (profileStatus !== 'idle') setProfileStatus('idle');
                  }}
                  disabled={avatarBusy || profileStatus === 'saving'}
                  data-testid="profile-avatar-remove-btn"
                  aria-label={t.removeAvatarBtn}
                  className={`min-h-[34px] px-2.5 rounded-xl text-[11px] transition-colors whitespace-nowrap ${
                    isPink
                      ? 'farah-glass-btn text-[#ffe8ef]'
                      : 'bg-[#161411] border border-white/10 text-[#cbbda4] hover:text-red-300 hover:border-red-400/35'
                  }`}
                >
                  {t.removeAvatarBtn}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="profile-display-name"
                className={`block text-[11px] mb-1 ${mutedLabel}`}
              >
                {t.displayNameLabel}
              </label>
              <input
                id="profile-display-name"
                data-testid="profile-name-input"
                type="text"
                value={profileName}
                onChange={(e) => {
                  setProfileName(e.target.value);
                  if (profileStatus !== 'idle') setProfileStatus('idle');
                }}
                maxLength={40}
                required
                className={`w-full h-10 px-3 rounded-xl text-xs ${
                  isPink
                    ? 'farah-glass-input'
                    : 'bg-[#161411] border border-white/10 text-[#f0e6d2] focus:outline-none focus:border-[#d7b679]'
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="profile-handle"
                className={`block text-[11px] mb-1 ${mutedLabel}`}
              >
                {t.handleLabel}
              </label>
              <input
                id="profile-handle"
                data-testid="profile-handle-input"
                type="text"
                value={profileHandle}
                onChange={(e) => {
                  setProfileHandle(normalizeHandle(e.target.value));
                  setProfileError(null);
                  if (profileStatus !== 'idle') setProfileStatus('idle');
                }}
                maxLength={24}
                required
                dir="ltr"
                className={`w-full h-10 px-3 rounded-xl text-xs font-typewriter-mono ${
                  isPink
                    ? 'farah-glass-input'
                    : 'bg-[#161411] border border-white/10 text-[#f0e6d2] focus:outline-none focus:border-[#d7b679]'
                }`}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="profile-bio" className={`text-[11px] ${mutedLabel}`}>
                {t.bioLabel}
              </label>
              <span
                dir="ltr"
                className={`text-[10px] font-typewriter-mono tabular-nums ${
                  isPink
                    ? 'text-[#ffe6ef]/75'
                    : 'text-[#cbbda4]/60'
                }`}
              >
                {profileBio.length} / {MAX_BIO_CHARS}
              </span>
            </div>
            <input
              id="profile-bio"
              data-testid="profile-bio-input"
              type="text"
              value={profileBio}
              onChange={(e) => {
                setProfileBio(e.target.value.slice(0, MAX_BIO_CHARS));
                if (profileStatus !== 'idle') setProfileStatus('idle');
              }}
              placeholder={t.bioPlaceholder}
              maxLength={MAX_BIO_CHARS}
              className={`w-full h-10 px-3 rounded-xl text-xs ${
                isPink
                  ? 'farah-glass-input'
                  : 'bg-[#161411] border border-white/10 text-[#f0e6d2] placeholder:text-[#cbbda4]/45 focus:outline-none focus:border-[#d7b679]'
              }`}
            />
          </div>

          {profileError && (
            <p
              data-testid="profile-error"
              className={`text-[11px] ${
                isPink
                  ? 'text-rose-100 font-medium'
                  : 'text-amber-300'
              }`}
            >
              {profileError}
            </p>
          )}

          <button
            type="submit"
            disabled={profileStatus === 'saving' || avatarBusy}
            data-testid="save-profile-btn"
            className={`w-full min-h-[40px] rounded-xl text-xs font-semibold disabled:opacity-55 transition-colors ${
              isPink
                ? 'farah-glass-btn-active'
                : 'bg-[#d7b679] text-[#1d1b18] hover:bg-[#e3c78f]'
            }`}
          >
            {profileStatus === 'saving' ? t.savingBtn : t.saveProfileBtn}
          </button>

          {/* Direct Invite Link for Current User */}
          {(() => {
            const inviteUrl = buildUserInviteLink(
              typeof window !== 'undefined' ? window.location.origin : '',
              currentUser.handle
            );
            if (!inviteUrl) return null;
            return (
              <div
                className={`pt-2 border-t space-y-1.5 ${
                  isPink
                    ? 'border-white/20'
                    : 'border-white/[0.06]'
                }`}
              >
                <span className={`block text-[11px] ${mutedLabel}`}>{t.inviteLinkLabel}</span>
                <div className="flex items-center gap-2">
                  <div
                    dir="ltr"
                    data-testid="options-invite-url"
                    className={`flex-1 min-w-0 h-9 px-2.5 rounded-xl text-[11px] font-typewriter-mono flex items-center truncate select-all ${
                      isPink
                        ? 'farah-glass-input'
                        : 'bg-[#161411] border border-white/10 text-[#cbbda4]'
                    }`}
                  >
                    {inviteUrl}
                  </div>
                  <button
                    type="button"
                    data-testid="options-copy-invite-btn"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(inviteUrl);
                        setInviteCopied(true);
                        window.setTimeout(() => setInviteCopied(false), 2000);
                      } catch {
                        // ignore clipboard failures
                      }
                    }}
                    className={`min-h-[36px] px-3 rounded-xl text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                      isPink
                        ? 'farah-glass-btn'
                        : 'bg-[#27241f] hover:bg-[#322e28] border border-white/10 text-[#f0e6d2]'
                    }`}
                  >
                    {inviteCopied ? (
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isPink ? 'text-emerald-100' : 'text-emerald-300'
                        }`}
                      />
                    ) : (
                      <Link2
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isPink ? 'text-white' : 'text-[#d7b679]'
                        }`}
                      />
                    )}
                    <span>{inviteCopied ? t.inviteLinkCopied : t.copyInviteLinkBtn}</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </form>

        {/* Group 1: Appearance (Theme, Lamp, Language) */}
        <section className={groupCardClass} data-testid="settings-group-appearance">
          <div className="flex items-center gap-2">
            <Palette className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
            <h3 className={`text-xs font-semibold ${accentText}`}>
              {t.settingsGroupAppearance}
            </h3>
          </div>

          {/* Theme & Visual World */}
          <div className="space-y-2" data-testid="theme-selector-section">
            <span className={`block text-xs ${mutedLabel}`}>{t.themeLabel}</span>
            <div className={twoColTrackClass}>
              {themeOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`theme-${opt.value}`}
                  onClick={() => onChangeSettings({ theme: opt.value })}
                  className={`min-h-[42px] px-2.5 rounded-xl text-xs font-medium flex items-center justify-center gap-2 transition-all whitespace-nowrap truncate ${
                    settings.theme === opt.value ? activeSegClass : inactiveSegClass
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-white/55 shrink-0 shadow-sm"
                    style={{ backgroundColor: opt.swatch }}
                  />
                  <span className="truncate">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Lamp Mode */}
          <div className={`space-y-2 pt-3 border-t ${groupInnerDivider}`}>
            <span className={`block text-xs ${mutedLabel}`}>{t.lampLabel}</span>
            <div className={trackContainerClass}>
              {lampOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeSettings({ lamp: opt.value })}
                  className={`min-h-[40px] px-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap truncate ${
                    settings.lamp === opt.value ? activeSegClass : inactiveSegClass
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Language */}
          <div className={`flex items-center justify-between gap-3 pt-3 border-t ${groupInnerDivider}`}>
            <span className={`text-sm ${bodyText}`}>{t.languageLabel}</span>
            <div
              className={`flex gap-1 rounded-2xl ${
                isPink
                  ? 'p-1 bg-white/12 border border-white/25'
                  : 'p-1 bg-[#161411] border border-white/[0.06]'
              }`}
            >
              {langOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeSettings({ language: opt.value })}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                    settings.language === opt.value
                      ? activeSegClass
                      : isPink
                        ? 'farah-glass-btn opacity-80'
                        : 'text-[#cbbda4]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Group 2: Paper (Paper Stock, Ink Ribbon, Polaroid Reveal) */}
        <section className={groupCardClass} data-testid="settings-group-paper">
          <div className="flex items-center gap-2">
            <FileText className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
            <h3 className={`text-xs font-semibold ${accentText}`}>
              {t.settingsGroupPaper}
            </h3>
          </div>

          {/* Paper Stock */}
          <div className="space-y-2">
            <span className={`block text-xs ${mutedLabel}`}>{t.paperLabel}</span>
            <div className={trackContainerClass}>
              {paperOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeSettings({ paper: opt.value })}
                  className={`min-h-[40px] px-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap truncate ${
                    settings.paper === opt.value ? activeSegClass : inactiveSegClass
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Ink Ribbon */}
          <div className={`space-y-2 pt-3 border-t ${groupInnerDivider}`}>
            <span className={`block text-xs ${mutedLabel}`}>{t.inkLabel}</span>
            <div className={trackContainerClass}>
              {inkOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onChangeSettings({ inkColor: opt.value })}
                  className={`min-h-[40px] px-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap truncate ${
                    settings.inkColor === opt.value ? activeSegClass : inactiveSegClass
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-white/35 shrink-0"
                    style={{ backgroundColor: opt.swatch }}
                  />
                  <span className="truncate">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Polaroid Photo Reveal Mode */}
          <div className={`space-y-1.5 pt-3 border-t ${groupInnerDivider}`} data-testid="photo-reveal-section">
            <span className={`block text-xs ${mutedLabel}`}>{t.photoRevealLabel}</span>
            <div className={twoColTrackClass}>
              {photoRevealOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`photo-reveal-${opt.value}`}
                  onClick={() => onChangeSettings({ photoRevealMode: opt.value })}
                  className={`min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-medium transition-colors text-center ${
                    settings.photoRevealMode === opt.value ? activeSegClass : inactiveSegClass
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className={`text-[11px] leading-relaxed rounded-xl px-2.5 py-1.5 ${hintBoxClass}`}>
              {settings.photoRevealMode === 'print'
                ? t.photoRevealPrintDesc
                : t.photoRevealShakeDesc}
            </p>
          </div>
        </section>

        {/* Group 3: Sounds (Typewriter Sound + Sound Character) */}
        <section className={groupCardClass} data-testid="settings-group-sounds">
          <div className="flex items-center gap-2">
            <Volume2 className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
            <h3 className={`text-xs font-semibold ${accentText}`}>
              {t.settingsGroupSounds}
            </h3>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className={`text-sm ${bodyText}`}>{t.soundLabel}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!settings.soundEnabled) {
                    onChangeSettings({ soundEnabled: true });
                  }
                  soundEngine.playTestSequence();
                }}
                data-testid="test-sound-btn"
                className={`min-h-[38px] px-3 rounded-2xl text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  isPink
                    ? 'farah-glass-btn'
                    : 'border border-[#e7dcc7]/20 bg-[#36322c] text-[#f0e6d2] hover:bg-[#413c35]'
                }`}
              >
                <Volume2
                  className={`w-3.5 h-3.5 ${
                    isPink ? 'text-white' : 'text-[#d7b679]'
                  }`}
                />
                <span>{t.testSoundBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextEnabled = !settings.soundEnabled;
                  if (nextEnabled) {
                    soundEngine.unlock();
                  }
                  onChangeSettings({ soundEnabled: nextEnabled });
                }}
                className={`min-h-[38px] px-3.5 rounded-2xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  settings.soundEnabled ? activeSegClass : offToggleClass
                }`}
              >
                {settings.soundEnabled ? t.on : t.off}
              </button>
            </div>
          </div>

          {/* Sound Character Selector */}
          <div className={`space-y-1.5 pt-3 border-t ${groupInnerDivider}`}>
            <span className={`block text-xs ${mutedLabel}`}>{t.soundProfileLabel}</span>
            <div className={trackContainerClass}>
              {soundProfileOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    soundEngine.setProfile(opt.value);
                    onChangeSettings({ soundProfile: opt.value, soundEnabled: true });
                    soundEngine.playTestSequence();
                  }}
                  data-testid={`sound-profile-${opt.value}`}
                  className={`min-h-[38px] px-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap truncate ${
                    settings.soundProfile === opt.value ? activeSegClass : inactiveSegClass
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Group 4: Conversation Behavior (Live Typing, Read Receipts, Notifications) */}
        <section className={groupCardClass} data-testid="settings-group-conversation">
          <div className="flex items-center gap-2">
            <MessageSquare className={`w-3.5 h-3.5 shrink-0 ${accentText}`} />
            <h3 className={`text-xs font-semibold ${accentText}`}>
              {t.settingsGroupConversation}
            </h3>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className={`text-sm ${bodyText}`}>{t.liveStreamLabel}</span>
            <button
              type="button"
              onClick={() =>
                onChangeSettings({ liveTypingBroadcast: !settings.liveTypingBroadcast })
              }
              className={`min-h-[38px] px-4 rounded-2xl text-xs font-semibold transition-colors whitespace-nowrap ${
                settings.liveTypingBroadcast ? activeSegClass : offToggleClass
              }`}
            >
              {settings.liveTypingBroadcast ? t.on : t.off}
            </button>
          </div>

          <div className={`space-y-1.5 pt-3 border-t ${groupInnerDivider}`}>
            <div className="flex items-center justify-between gap-3">
              <span className={`text-sm ${bodyText}`}>{t.readReceiptsLabel}</span>
              <button
                type="button"
                data-testid="read-receipts-toggle"
                onClick={() =>
                  onChangeSettings({ readReceiptsEnabled: !settings.readReceiptsEnabled })
                }
                className={`min-h-[38px] px-4 rounded-2xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  settings.readReceiptsEnabled ? activeSegClass : offToggleClass
                }`}
              >
                {settings.readReceiptsEnabled ? t.on : t.disabledLabel}
              </button>
            </div>
            <p
              data-testid="read-receipts-notice"
              className={`text-[11px] leading-relaxed rounded-xl px-2.5 py-2 ${
                settings.readReceiptsEnabled
                  ? hintBoxClass
                  : isPink
                    ? 'text-[#ffeaf0] bg-[#78203c]/35 border border-rose-200/35'
                    : 'text-amber-200/90 bg-amber-950/35 border border-amber-400/20'
              }`}
            >
              {t.readReceiptsPrivacyHint}
            </p>
          </div>

          <div className={`space-y-1.5 pt-3 border-t ${groupInnerDivider}`}>
            <div className="flex items-center justify-between gap-3">
              <span className={`text-sm flex items-center gap-1.5 ${bodyText}`}>
                <Bell
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isPink ? 'text-white' : 'text-[#d7b679]'
                  }`}
                />
                <span>{t.notificationsLabel}</span>
              </span>
              <button
                type="button"
                data-testid="notifications-toggle"
                disabled={notifPermission === 'unsupported' || notifBusy}
                onClick={async () => {
                  if (notifPermission === 'unsupported' || notifBusy) return;
                  if (notifPermission === 'granted') {
                    onChangeSettings({ notificationsEnabled: !settings.notificationsEnabled });
                    return;
                  }
                  setNotifBusy(true);
                  try {
                    const nextPerm = await requestBrowserNotificationPermission();
                    setNotifPermission(nextPerm);
                    if (nextPerm === 'granted') {
                      onChangeSettings({ notificationsEnabled: true });
                    }
                  } finally {
                    setNotifBusy(false);
                  }
                }}
                className={`min-h-[38px] px-4 rounded-2xl text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
                  notifPermission === 'granted' && settings.notificationsEnabled
                    ? activeSegClass
                    : notifPermission === 'denied'
                      ? isPink
                        ? 'farah-glass-btn bg-rose-900/35 text-rose-100 border-rose-200/35'
                        : 'bg-rose-950/45 text-rose-200 border border-rose-400/25'
                      : isPink
                        ? 'farah-glass-btn'
                        : 'bg-[#161411] border border-white/[0.06] text-[#cbbda4] hover:text-white'
                }`}
              >
                {notifPermission === 'unsupported'
                  ? t.disabledLabel
                  : notifPermission === 'denied'
                    ? t.notificationsBlockedLabel
                    : notifPermission === 'default'
                      ? t.notificationsEnableBtn
                      : settings.notificationsEnabled
                        ? t.on
                        : t.off}
              </button>
            </div>
            <p
              data-testid="notifications-hint"
              className={`text-[11px] leading-relaxed rounded-xl px-2.5 py-2 ${hintBoxClass}`}
            >
              {notifPermission === 'unsupported'
                ? t.notificationsHintUnsupported
                : notifPermission === 'denied'
                  ? t.notificationsHintDenied
                  : notifPermission === 'granted' && settings.notificationsEnabled
                    ? t.notificationsHintGranted
                    : t.notificationsHintDefault}
            </p>
          </div>
        </section>

        {/* Export + Feedback + PWA */}
        <div className={`space-y-2.5 pt-2 border-t ${sectionDivider}`}>
          {hasActiveThread && (
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={onExportTxt}
                className={`flex-1 min-h-[44px] px-3 rounded-2xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  isPink
                    ? 'farah-glass-btn'
                    : 'border border-[#e7dcc7]/20 bg-[#36322c] hover:bg-[#413c35]'
                }`}
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>{t.exportLetter}</span>
              </button>
              {canDeleteThread && onDeleteThread && (
                <button
                  type="button"
                  data-testid="options-delete-room-btn"
                  onClick={() => {
                    onClose();
                    onDeleteThread();
                  }}
                  className={`min-h-[44px] px-4 rounded-2xl text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    isPink
                      ? 'farah-glass-btn border-rose-200/45 text-rose-50 hover:bg-rose-900/35'
                      : 'border border-rose-400/25 bg-rose-950/35 text-rose-200 hover:bg-rose-950/55'
                  }`}
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>{t.deleteConversationBtn}</span>
                </button>
              )}
            </div>
          )}

          {/* Feedback Section */}
          <div ref={feedbackSectionRef} className={`pt-2 border-t space-y-2 ${sectionDivider}`}>
            <div className={`flex items-center gap-1.5 text-xs ${mutedLabel}`}>
              <MessageSquarePlus className="w-3.5 h-3.5 shrink-0" />
              <span>{t.feedbackTitle}</span>
            </div>

            {feedbackStatus === 'sent' ? (
              <div
                data-testid="feedback-success"
                className={`rounded-2xl border p-3 space-y-2 ${
                  isPink
                    ? 'farah-glass-card border-emerald-200/45'
                    : 'border-emerald-400/25 bg-emerald-950/25'
                }`}
              >
                <div className={`flex items-center gap-2 text-xs ${isPink ? 'text-emerald-50' : 'text-emerald-200'}`}>
                  <Check className="w-4 h-4 shrink-0" />
                  <span>{t.feedbackSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFeedbackStatus('idle')}
                  className={`text-xs font-medium hover:underline ${accentText}`}
                >
                  {t.feedbackNewBtn}
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleFeedbackSubmit(e)} className="space-y-2">
                <textarea
                  ref={feedbackInputRef}
                  value={feedbackText}
                  onChange={(e) => {
                    setFeedbackText(e.target.value.slice(0, 1500));
                    if (feedbackStatus === 'error') setFeedbackStatus('idle');
                  }}
                  placeholder={t.feedbackPlaceholder}
                  aria-label={t.feedbackTitle}
                  data-testid="feedback-input"
                  rows={3}
                  maxLength={1500}
                  className={`w-full rounded-2xl px-3 py-2.5 text-sm resize-none ${
                    isPink
                      ? 'farah-glass-input'
                      : 'border border-[#e7dcc7]/15 bg-[#1f1c18] text-[#f0e6d2] placeholder:text-[#cbbda4]/45 focus:outline-none focus:border-[#d7b679]/60'
                  }`}
                />
                {feedbackStatus === 'error' && (
                  <p className={`text-xs ${isPink ? 'text-rose-100' : 'text-red-300'}`}>
                    {t.feedbackError}
                  </p>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span
                    dir="ltr"
                    className={`text-[11px] font-typewriter-mono tabular-nums ${
                      isPink
                        ? 'text-[#ffe6ef]/75'
                        : 'text-[#cbbda4]/60'
                    }`}
                  >
                    {feedbackText.length} / 1,500
                  </span>
                  <button
                    type="submit"
                    disabled={!feedbackText.trim() || feedbackStatus === 'sending'}
                    data-testid="feedback-submit-btn"
                    className={`min-h-[38px] px-3.5 rounded-2xl text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                      feedbackText.trim() && feedbackStatus !== 'sending'
                        ? isPink
                          ? 'farah-glass-btn-active'
                          : 'bg-[#d7b679] text-[#1d1b18] hover:bg-[#e3c78f]'
                        : isPink
                          ? 'farah-glass-btn opacity-50 cursor-not-allowed'
                          : 'bg-[#1f1c18] text-[#cbbda4]/45 cursor-not-allowed'
                    }`}
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {feedbackStatus === 'sending' ? t.feedbackSendingBtn : t.feedbackSendBtn}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>

          {isAdmin && (
            <div
              data-testid="admin-feedback-inbox"
              className={`pt-2 border-t space-y-2.5 ${sectionDivider}`}
            >
              <div className={`flex items-center justify-between gap-2 text-xs ${accentText}`}>
                <span className="flex items-center gap-1.5 font-medium">
                  <Inbox className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.adminFeedbackTitle}</span>
                </span>
                <span
                  className={`font-typewriter-mono tabular-nums px-2 py-0.5 rounded-full text-[11px] ${
                    isPink
                      ? 'bg-white/20 text-white'
                      : 'bg-[#1f1c18]'
                  }`}
                >
                  {adminFeedback.length}
                </span>
              </div>

              {adminFeedback.length === 0 ? (
                <p
                  className={`text-xs py-1 ${
                    isPink
                      ? 'text-[#ffeaf0]/75'
                      : 'text-[#cbbda4]/65'
                  }`}
                >
                  {t.adminFeedbackEmpty}
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                  {adminFeedback.map((item) => (
                    <div
                      key={item.id}
                      className={`rounded-2xl p-3 space-y-1.5 ${
                        isPink
                          ? 'farah-glass-card'
                          : 'border border-[#e7dcc7]/12 bg-[#1f1c18]'
                      }`}
                    >
                      <div className={`flex items-center justify-between gap-2 text-[11px] ${mutedLabel}`}>
                        <span
                          className={`truncate font-medium ${
                            isPink ? 'text-white' : 'text-[#f0e6d2]'
                          }`}
                        >
                          {item.displayName}{' '}
                          <span dir="ltr" className={`font-typewriter-mono ${accentText}`}>
                            @{item.handle}
                          </span>
                        </span>
                        {onDeleteFeedback && (
                          <button
                            type="button"
                            onClick={() => void onDeleteFeedback(item.id)}
                            aria-label={t.adminFeedbackDelete}
                            className={`shrink-0 p-1.5 rounded-full transition-colors ${
                              isPink
                                ? 'text-white/80 hover:text-white hover:bg-white/15'
                                : 'text-[#cbbda4]/70 hover:text-red-300 hover:bg-white/5'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p
                        className={`text-xs leading-relaxed whitespace-pre-wrap break-words ${
                          isPink
                            ? 'text-[#fff7fa]'
                            : 'text-[#efe6d6]/90'
                        }`}
                      >
                        {item.text}
                      </p>
                      <div
                        dir="ltr"
                        className={`text-[10px] font-typewriter-mono ${
                          isPink
                            ? 'text-[#ffe6ef]/70'
                            : 'text-[#cbbda4]/55'
                        }`}
                      >
                        {formatStampDate(item.createdAt)} · {item.language.toUpperCase()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <PWAInstallButton language={settings.language} theme={settings.theme} />

          {onRequestDeleteAccount && (
            <div className={`pt-3 border-t ${sectionDivider}`}>
              <button
                type="button"
                data-testid="options-delete-account-btn"
                onClick={() => {
                  onClose();
                  onRequestDeleteAccount();
                }}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl transition-colors flex items-center justify-between gap-3 text-start ${
                  isPink
                    ? 'farah-glass-btn border-rose-200/45 text-rose-50 hover:bg-rose-900/35'
                    : 'border border-rose-400/25 bg-rose-950/25 hover:bg-rose-950/45 text-rose-200'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-semibold">{t.deleteAccountBtn}</div>
                  <div
                    className={`text-[11px] truncate ${
                      isPink ? 'text-rose-100/80' : 'text-rose-200/70'
                    }`}
                  >
                    {t.deleteAccountHint}
                  </div>
                </div>
                <Trash2 className={`w-4 h-4 shrink-0 ${isPink ? 'text-rose-100' : 'text-rose-300'}`} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
