import React, { useState } from 'react';
import { AlertTriangle, Check, Copy, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface AuthErrorAlertProps {
  variant?: 'light' | 'dark' | 'auto';
  compact?: boolean;
  className?: string;
}

export const AuthErrorAlert: React.FC<AuthErrorAlertProps> = ({
  variant = 'auto',
  compact = false,
  className = '',
}) => {
  const { authError, unauthorizedDomain, clearAuthError } = useAuth();
  const [copied, setCopied] = useState(false);

  if (!authError) return null;

  const handleCopyDomain = async () => {
    if (!unauthorizedDomain) return;
    try {
      await navigator.clipboard.writeText(unauthorizedDomain);
      setCopied(true);
    } catch {
      try {
        const tempInput = document.createElement('input');
        tempInput.value = unauthorizedDomain;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
        setCopied(true);
      } catch {
        setCopied(false);
      }
    }
    window.setTimeout(() => setCopied(false), 2200);
  };

  const containerTone =
    variant === 'dark'
      ? 'bg-red-500/15 border-red-500/40 text-red-200'
      : variant === 'light'
      ? 'bg-red-50 border-red-200 text-red-700'
      : 'bg-red-50 dark:bg-red-500/15 border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-200';

  const iconTone =
    variant === 'dark'
      ? 'text-red-400'
      : variant === 'light'
      ? 'text-red-500'
      : 'text-red-500 dark:text-red-400';

  const closeTone =
    variant === 'dark'
      ? 'text-red-200 hover:text-white'
      : variant === 'light'
      ? 'text-red-500 hover:text-red-800'
      : 'text-red-600 dark:text-red-300 hover:text-red-900 dark:hover:text-white';

  const domainBoxTone =
    variant === 'dark'
      ? 'bg-slate-950/70 border-red-400/30 text-white'
      : variant === 'light'
      ? 'bg-white border-red-200 text-slate-900'
      : 'bg-white dark:bg-slate-950/70 border-red-200 dark:border-red-400/30 text-slate-900 dark:text-white';

  return (
    <div
      className={`rounded-xl border ${compact ? 'px-3 py-2' : 'p-3'} text-xs font-bold text-right ${containerTone} ${className}`}
      role="alert"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${iconTone}`} />
        <div className="flex-1 min-w-0 space-y-2">
          <div className="leading-relaxed">{authError}</div>
          {unauthorizedDomain && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold opacity-90">
                أضف النطاق التالي في Firebase Console ← Authentication ← Settings ← Authorized domains:
              </div>
              <div
                dir="ltr"
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${domainBoxTone}`}
              >
                <input
                  type="text"
                  readOnly
                  value={unauthorizedDomain}
                  onFocus={(e) => e.currentTarget.select()}
                  onClick={(e) => e.currentTarget.select()}
                  aria-label="Authorized domain"
                  className="flex-1 min-w-0 bg-transparent font-mono text-[11px] font-semibold outline-none select-all"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyDomain()}
                  className="shrink-0 inline-flex items-center gap-1 rounded-md bg-[#f37021] hover:bg-[#d95d14] text-white px-2.5 py-1 text-[11px] font-black transition cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ النطاق</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={clearAuthError}
          className={`shrink-0 p-0.5 transition cursor-pointer ${closeTone}`}
          aria-label="إخفاء رسالة الخطأ"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
