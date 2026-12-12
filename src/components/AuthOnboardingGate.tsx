import React, { useState } from 'react';
import { Check, LogIn, LogOut } from 'lucide-react';
import type { AppLanguage, AppTheme } from '../types';
import { COPY } from '../utils/i18n';
import { classifySignInError, isValidHandleFormat, normalizeHandle } from '../utils/typewriter';

interface AuthGateProps {
  mode: 'signin' | 'onboarding';
  language: AppLanguage;
  theme?: AppTheme;
  onChangeLanguage: (lang: AppLanguage) => void;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  defaultDisplayName?: string;
  inviteHandle?: string;
  notice?: string | null;
  onDismissNotice?: () => void;
  onCompleteOnboarding: (displayName: string, handle: string) => Promise<void>;
}

export const AuthOnboardingGate: React.FC<AuthGateProps> = ({
  mode,
  language,
  theme = 'classic',
  onChangeLanguage,
  onGoogleSignIn,
  onGoogleSignOut,
  defaultDisplayName = '',
  inviteHandle = '',
  notice = null,
  onDismissNotice,
  onCompleteOnboarding,
}) => {
  const t = COPY[language];
  const isRtl = language === 'ar';
  const isPink = theme === 'farah-pink-world';

  const [displayName, setDisplayName] = useState(defaultDisplayName);
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSignInClick = async () => {
    if (busy) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      const reason = classifySignInError(err);
      if (reason === 'unauthorized_domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setErrorMsg(host ? `${t.signInUnauthorizedDomain} ${host}` : t.signInUnauthorizedDomain);
      } else if (reason === 'popup_blocked') {
        setErrorMsg(t.signInPopupBlocked);
      } else if (reason === 'cancelled') {
        setErrorMsg(t.signInCancelled);
      } else {
        setErrorMsg(t.signInFailed);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const cleanHandle = normalizeHandle(handle);
    if (!isValidHandleFormat(cleanHandle)) {
      setErrorMsg(t.invalidHandleError);
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      await onCompleteOnboarding(displayName.trim() || cleanHandle, cleanHandle);
    } catch (err) {
      if (err instanceof Error && err.message === 'HANDLE_TAKEN') {
        setErrorMsg(t.handleTakenError);
      } else if (err instanceof Error && err.message === 'INVALID_HANDLE') {
        setErrorMsg(t.invalidHandleError);
      } else {
        setErrorMsg(t.signInFailed);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main
      dir={isRtl ? 'rtl' : 'ltr'}
      data-testid="auth-gate"
      data-theme={theme}
      className={`fixed inset-0 flex items-center justify-center p-4 sm:p-6 overflow-y-auto ${
        isPink ? 'farah-watercolor-bg text-[#fff8fa]' : 'bg-[#181512]'
      }`}
    >
      {/* Ambient desk-lamp / watercolor wash */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background: isPink
            ? 'radial-gradient(ellipse 760px 540px at 72% 28%, rgba(255, 224, 234, 0.28) 0%, rgba(188, 102, 127, 0.12) 48%, rgba(124, 52, 74, 0.28) 100%)'
            : 'radial-gradient(ellipse 760px 540px at 72% 32%, rgba(212, 160, 88, 0.16) 0%, rgba(154, 106, 48, 0.06) 44%, rgba(18, 15, 13, 0.94) 100%)',
        }}
      />

      <section
        className={`relative z-10 w-full max-w-md rounded-[28px] border overflow-hidden ${
          isPink
            ? 'farah-glass-panel text-[#fff8fa]'
            : 'border-[#c9a76c]/25 bg-[#141210]/95 text-[#ebe2d2] shadow-[0_24px_64px_rgba(0,0,0,0.65)] backdrop-blur-md'
        }`}
      >
        <div className="p-7 sm:p-8 space-y-6">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <h1
                className={`text-[36px] leading-none font-medium tracking-tight font-editorial-en ${
                  isPink ? 'text-white' : 'text-[#f5efe2]'
                } ${isRtl ? 'text-right' : 'text-left'}`}
              >
                {t.appName}
              </h1>
              <p
                data-testid="brand-tagline"
                className={`text-xs sm:text-[13px] ${
                  isPink ? 'text-[#ffeaf0]/85' : 'text-[#a89c8a]'
                } ${isRtl ? 'font-typewriter-ar' : 'font-typewriter-en'}`}
              >
                {t.brandTagline}
              </p>
            </div>
            <div
              className={`flex gap-1 p-1 rounded-full shrink-0 border ${
                isPink ? 'bg-white/15 border-white/30' : 'bg-[#1e1b17] border-[#c9a76c]/20'
              }`}
            >
              {(['ar', 'en'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => onChangeLanguage(lang)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                    language === lang
                      ? isPink
                        ? 'farah-glass-btn-active'
                        : 'bg-[#c9a76c] text-[#151310]'
                      : isPink
                        ? 'text-[#ffeef4] hover:text-white'
                        : 'text-[#a89c8a] hover:text-[#f2ead8]'
                  }`}
                >
                  {lang === 'ar' ? 'العربية' : 'EN'}
                </button>
              ))}
            </div>
          </div>

          {notice && (
            <div
              role="status"
              data-testid="auth-gate-notice"
              className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-2 text-xs ${
                isPink
                  ? 'farah-glass-card border-emerald-200/45 text-emerald-50'
                  : 'border-emerald-400/30 bg-emerald-950/35 text-emerald-100'
              }`}
            >
              <span className="leading-relaxed">{notice}</span>
              {onDismissNotice && (
                <button
                  type="button"
                  onClick={onDismissNotice}
                  className={`shrink-0 text-[11px] font-medium hover:underline ${
                    isPink ? 'text-white' : 'text-emerald-300'
                  }`}
                >
                  {t.close}
                </button>
              )}
            </div>
          )}

          {inviteHandle && (
            <div
              data-testid="invite-gate-banner"
              className={`rounded-2xl border px-4 py-3 space-y-1 ${
                isPink
                  ? 'farah-glass-card'
                  : 'border-[#c9a76c]/30 bg-[#1f1b16]/85'
              }`}
            >
              <p
                className={`text-xs font-medium ${
                  isPink ? 'text-white' : 'text-[#e9d8b8]'
                }`}
              >
                {t.inviteBannerPrefix}{' '}
                <span
                  dir="ltr"
                  className={`font-typewriter-mono font-semibold ${
                    isPink ? 'text-[#fff3f7]' : 'text-[#d7b679]'
                  }`}
                >
                  @{inviteHandle}
                </span>
              </p>
              <p
                className={`text-[11px] leading-relaxed ${
                  isPink ? 'text-[#ffeaf0]/85' : 'text-[#a89c8a]'
                }`}
              >
                {t.inviteBannerAction}
              </p>
            </div>
          )}

          {mode === 'signin' ? (
            <div className="space-y-4 pt-2">
              {errorMsg && (
                <p
                  className={`rounded-2xl border px-3.5 py-2.5 text-xs ${
                    isPink
                      ? 'bg-rose-900/35 border-rose-200/40 text-rose-50'
                      : 'bg-[#8c2118]/20 border-[#d66a5f]/35 text-[#f5b4ad]'
                  }`}
                >
                  {errorMsg}
                </p>
              )}

              <button
                type="button"
                onClick={() => void handleSignInClick()}
                disabled={busy}
                data-testid="google-signin-btn"
                className={`w-full min-h-[50px] px-5 rounded-full disabled:opacity-60 text-sm font-semibold flex items-center justify-center gap-2.5 shadow-lg transition-colors ${
                  isPink
                    ? 'farah-glass-btn-active'
                    : 'bg-[#c9a76c] text-[#151310] hover:bg-[#d8b87d]'
                }`}
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>{t.googleSignIn}</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleOnboardingSubmit(e)}
              data-testid="username-onboarding-form"
              className="space-y-4"
            >
              <div className="space-y-1">
                <h2
                  className={`text-sm font-semibold ${
                    isPink ? 'text-white' : 'text-[#f2ead8]'
                  }`}
                >
                  {t.chooseUsernameTitle}
                </h2>
                <p
                  className={`text-xs leading-relaxed ${
                    isPink ? 'text-[#ffeaf0]/85' : 'text-[#9d9280]'
                  }`}
                >
                  {t.chooseUsernameSubtitle}
                </p>
              </div>

              <div>
                <label
                  className={`block text-xs font-medium mb-1.5 ${
                    isPink ? 'text-[#fff2f6]' : 'text-[#b8ac99]'
                  }`}
                >
                  {t.displayNameLabel}
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={40}
                  required
                  data-testid="onboarding-name-input"
                  className={`w-full h-11 px-4 rounded-2xl text-sm ${
                    isPink
                      ? 'farah-glass-input'
                      : 'bg-[#0e0c0b] border border-[#c9a76c]/25 text-[#f2ead8] focus:outline-none focus:border-[#c9a76c]'
                  }`}
                />
              </div>

              <div>
                <label
                  className={`block text-xs font-medium mb-1.5 ${
                    isPink ? 'text-[#fff2f6]' : 'text-[#b8ac99]'
                  }`}
                >
                  {t.handleLabel}
                </label>
                <div className="relative" dir="ltr">
                  <span
                    className={`absolute left-3.5 top-1/2 -translate-y-1/2 font-typewriter-mono text-sm ${
                      isPink ? 'text-[#ffeaf0]/80' : 'text-[#847968]'
                    }`}
                  >
                    @
                  </span>
                  <input
                    type="text"
                    value={handle}
                    onChange={(e) => {
                      setHandle(normalizeHandle(e.target.value));
                      setErrorMsg(null);
                    }}
                    placeholder="mohammed"
                    maxLength={24}
                    required
                    data-testid="onboarding-handle-input"
                    className={`w-full h-11 pl-8 pr-4 rounded-2xl text-sm font-typewriter-mono ${
                      isPink
                        ? 'farah-glass-input'
                        : 'bg-[#0e0c0b] border border-[#c9a76c]/25 text-[#f2ead8] focus:outline-none focus:border-[#c9a76c]'
                    }`}
                  />
                </div>
                <p
                  className={`mt-1.5 text-[11px] ${
                    isPink ? 'text-[#ffeaf0]/75' : 'text-[#847968]'
                  }`}
                >
                  {t.handleFormatHint}
                </p>
              </div>

              {errorMsg && (
                <p
                  className={`rounded-2xl border px-3.5 py-2.5 text-xs ${
                    isPink
                      ? 'bg-rose-900/35 border-rose-200/40 text-rose-50'
                      : 'bg-[#8c2118]/20 border-[#d66a5f]/35 text-[#f5b4ad]'
                  }`}
                >
                  {errorMsg}
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busy || !isValidHandleFormat(handle)}
                  data-testid="onboarding-submit-btn"
                  className={`flex-1 min-h-[48px] px-4 rounded-full disabled:opacity-45 text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-md ${
                    isPink
                      ? 'farah-glass-btn-active'
                      : 'bg-[#c9a76c] text-[#151310] hover:bg-[#d8b87d]'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  <span>{busy ? t.savingBtn : t.continueBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onGoogleSignOut()}
                  aria-label={t.googleSignOut}
                  title={t.googleSignOut}
                  className={`min-h-[48px] min-w-[48px] rounded-full flex items-center justify-center transition-colors ${
                    isPink
                      ? 'farah-glass-btn'
                      : 'border border-[#ebe2d2]/15 bg-[#1e1b17] text-[#a89c8a] hover:bg-[#27231e]'
                  }`}
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    </main>
  );
};

