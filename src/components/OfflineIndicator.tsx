import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { AppLanguage, AppTheme } from '../types';
import { COPY } from '../utils/i18n';

interface OfflineIndicatorProps {
  language: AppLanguage;
  theme?: AppTheme;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  language,
  theme = 'classic',
}) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  const isPink = theme === 'farah-pink-world';

  return (
    <div
      role="status"
      className={`fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium shadow-lg backdrop-blur-sm ${
        isPink
          ? 'farah-glass-panel text-[#fff8fa]'
          : 'border-[#c9a76c]/30 bg-[#161411]/95 text-[#ebe2d2]'
      }`}
    >
      <WifiOff
        className={`w-3.5 h-3.5 shrink-0 ${isPink ? 'text-white' : 'text-[#c9a76c]'}`}
      />
      <span>{COPY[language].offlineBanner}</span>
    </div>
  );
};
