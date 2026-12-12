import React, { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { AppLanguage, AppTheme } from '../types';
import { COPY } from '../utils/i18n';

interface PWAInstallButtonProps {
  language: AppLanguage;
  theme?: AppTheme;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  language,
  theme = 'classic',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const t = COPY[language];
  const isPink = theme === 'farah-pink-world';

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`w-full min-h-[44px] flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
          isPink
            ? 'farah-glass-btn-active'
            : 'bg-[#c9a76c] text-[#151310] hover:bg-[#d8b87d]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{t.installApp}</span>
      </button>
    );
  }

  // Always offer iOS/Add-to-Home-Screen instructions on Safari or non-prompt browsers
  return (
    <>
      <button
        type="button"
        onClick={() => setShowIOSGuide(true)}
        className={`w-full min-h-[44px] flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
          isPink
            ? 'farah-glass-btn'
            : 'border border-[#c9a76c]/25 bg-[#1e1b17] text-[#ebe2d2] hover:bg-[#27231d] hover:border-[#c9a76c]/45'
        }`}
      >
        <Share
          className={`w-4 h-4 shrink-0 ${isPink ? 'text-white' : 'text-[#c9a76c]'}`}
        />
        <span>{isIOS ? t.installIOS : t.installApp}</span>
      </button>

      {showIOSGuide && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md ${
            isPink ? 'bg-[#5c2638]/45' : 'bg-black/70'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label={t.iosTitle}
        >
          <div
            className={`w-full max-w-sm rounded-[28px] border p-6 shadow-2xl ${
              isPink
                ? 'farah-glass-panel text-[#fff8fa]'
                : 'border-[#c9a76c]/25 bg-[#161411] text-[#ebe2d2]'
            }`}
          >
            <h3
              className={`text-base font-medium ${
                isPink ? 'text-white' : 'text-[#f5efe2]'
              }`}
            >
              {t.iosTitle}
            </h3>
            <div
              className={`mt-3 space-y-2 text-sm leading-relaxed ${
                isPink ? 'text-[#ffeaf0]/90' : 'text-[#a89c8a]'
              }`}
            >
              <p>{t.iosStep1}</p>
              <p>{t.iosStep2}</p>
            </div>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className={`mt-5 w-full min-h-[44px] rounded-full py-2 text-sm font-semibold transition-colors ${
                isPink
                  ? 'farah-glass-btn-active'
                  : 'bg-[#c9a76c] text-[#151310] hover:bg-[#d8b87d]'
              }`}
            >
              {t.close}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
