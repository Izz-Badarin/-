import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppSettings } from '../types';
import {
  DEFAULT_APP_SETTINGS,
  convertDisplayToIls,
  convertIlsToDisplay,
  formatMoney as formatMoneyUtil,
  getCurrencySymbol,
} from '../utils/settings';
import { useAuth } from './AuthContext';
import {
  savePublicSiteConfigDoc,
  saveWorkspaceSettingsDoc,
  subscribePublicSiteConfigDoc,
  subscribeWorkspaceSettings,
} from '../services/firestoreErp';

import { UiLang } from '../utils/i18n';

const LOCAL_UI_THEME_KEY = 'rawafid_ui_theme';
const LOCAL_UI_LANG_KEY = 'rawafid_ui_lang';

function loadSavedUiTheme(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const val = window.localStorage.getItem(LOCAL_UI_THEME_KEY);
    return val || undefined;
  } catch {
    return undefined;
  }
}

function loadSavedUiLang(): UiLang {
  if (typeof window === 'undefined') return 'ar';
  try {
    const val = window.localStorage.getItem(LOCAL_UI_LANG_KEY);
    return val === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

interface SettingsContextValue {
  settings: AppSettings;
  uiLang: UiLang;
  setUiLang: (lang: UiLang) => void;
  isEn: boolean;
  dir: 'rtl' | 'ltr';
  updateSettings: (patch: Partial<AppSettings>) => void;
  flushSettingsSave: () => Promise<boolean>;
  resetSettings: () => void;
  currencySymbol: string;
  formatMoney: (amountInIls: number) => string;
  convertFromIls: (amountInIls: number) => number;
  convertToIls: (amountInDisplay: number) => number;
  settingsSyncError: string | null;
  clearSettingsSyncError: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthorizedTeamMember, isSuperAdmin, canEditRecords, profile } = useAuth();
  const [uiLang, setUiLangState] = useState<UiLang>(() => loadSavedUiLang());
  const [settings, setSettings] = useState<AppSettings>(() => {
    const savedTheme = loadSavedUiTheme();
    return savedTheme
      ? { ...DEFAULT_APP_SETTINGS, theme: savedTheme }
      : DEFAULT_APP_SETTINGS;
  });
  const [settingsSyncError, setSettingsSyncError] = useState<string | null>(null);
  const settingsRef = useRef<AppSettings>(settings);
  const latestPublicSiteConfigRef = useRef<AppSettings['publicSiteConfig'] | undefined>(undefined);
  const saveTimerRef = useRef<number | null>(null);
  const pendingPublicSiteOnlyRef = useRef(false);
  const pendingFullSettingsRef = useRef(false);

  useEffect(() => {
    if (!isAuthorizedTeamMember) return;

    const unsubMain = subscribeWorkspaceSettings((remote) => {
      if (!remote) return;
      const merged: AppSettings = {
        ...DEFAULT_APP_SETTINGS,
        ...remote,
        theme: loadSavedUiTheme() || remote.theme || settingsRef.current.theme || 'light',
        publicSiteConfig:
          latestPublicSiteConfigRef.current ||
          remote.publicSiteConfig ||
          settingsRef.current.publicSiteConfig,
      };
      settingsRef.current = merged;
      setSettings(merged);
    });

    const unsubPublicSite = subscribePublicSiteConfigDoc((pubCfg) => {
      if (!pubCfg) return;
      latestPublicSiteConfigRef.current = pubCfg;
      const merged: AppSettings = {
        ...settingsRef.current,
        publicSiteConfig: pubCfg,
      };
      settingsRef.current = merged;
      setSettings(merged);
    });

    return () => {
      unsubMain();
      unsubPublicSite();
    };
  }, [isAuthorizedTeamMember]);

  const flushSettingsSave = useCallback(async (): Promise<boolean> => {
    if (!isAuthorizedTeamMember) return true;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    const current = settingsRef.current;
    const actorEmail = profile?.email;

    try {
      if (isSuperAdmin) {
        await saveWorkspaceSettingsDoc(current, actorEmail);
        if (current.publicSiteConfig) {
          await savePublicSiteConfigDoc(current.publicSiteConfig, actorEmail);
        }
      } else if (canEditRecords && current.publicSiteConfig && pendingPublicSiteOnlyRef.current) {
        await savePublicSiteConfigDoc(current.publicSiteConfig, actorEmail);
      }
      pendingFullSettingsRef.current = false;
      pendingPublicSiteOnlyRef.current = false;
      setSettingsSyncError(null);
      return true;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'تعذر حفظ الإعدادات في قاعدة البيانات السحابية.';
      setSettingsSyncError(msg);
      return false;
    }
  }, [isAuthorizedTeamMember, isSuperAdmin, canEditRecords, profile?.email]);

  const scheduleCloudSave = useCallback(
    (patch: Partial<AppSettings>) => {
      if (!isAuthorizedTeamMember) return;

      const keys = Object.keys(patch);
      const isThemeOnly = keys.length === 1 && keys[0] === 'theme';
      if (isThemeOnly) {
        try {
          if (patch.theme) window.localStorage.setItem(LOCAL_UI_THEME_KEY, patch.theme);
        } catch {
          // Ignore storage restriction
        }
        if (!isSuperAdmin) return;
      }

      if (patch.publicSiteConfig !== undefined) {
        pendingPublicSiteOnlyRef.current = true;
      }

      const hasSystemConfigKeys = keys.some(
        (k) => k !== 'publicSiteConfig' && k !== 'theme'
      );
      if (hasSystemConfigKeys || isSuperAdmin) {
        pendingFullSettingsRef.current = true;
      }

      if (hasSystemConfigKeys && !isSuperAdmin) {
        setSettingsSyncError('تعديل إعدادات النظام الحرجة مخصص فقط لمدير النظام الرئيسي (Super Admin).');
        return;
      }

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        void flushSettingsSave();
      }, 450);
    },
    [isAuthorizedTeamMember, isSuperAdmin, flushSettingsSave]
  );

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      const next: AppSettings = {
        ...settingsRef.current,
        ...patch,
      };
      settingsRef.current = next;
      setSettings(next);
      scheduleCloudSave(patch);
    },
    [scheduleCloudSave]
  );

  const resetSettings = useCallback(() => {
    settingsRef.current = DEFAULT_APP_SETTINGS;
    setSettings(DEFAULT_APP_SETTINGS);
    setSettingsSyncError(null);
    if (isSuperAdmin) {
      void saveWorkspaceSettingsDoc(DEFAULT_APP_SETTINGS, profile?.email).catch((err) => {
        setSettingsSyncError(err instanceof Error ? err.message : 'تعذر إعادة ضبط الإعدادات.');
      });
    }
  }, [isSuperAdmin, profile?.email]);

  const currencySymbol = useMemo(() => getCurrencySymbol(settings), [settings]);

  const formatMoney = useCallback(
    (amountInIls: number) => formatMoneyUtil(amountInIls, settings),
    [settings]
  );

  const convertFromIls = useCallback(
    (amountInIls: number) => convertIlsToDisplay(amountInIls, settings),
    [settings]
  );

  const convertToIls = useCallback(
    (amountInDisplay: number) => convertDisplayToIls(amountInDisplay, settings),
    [settings]
  );

  const setUiLang = useCallback((nextLang: UiLang) => {
    setUiLangState(nextLang);
    try {
      window.localStorage.setItem(LOCAL_UI_LANG_KEY, nextLang);
    } catch {
      // Ignore storage restriction
    }
  }, []);

  const isEn = uiLang === 'en';
  const dir: 'rtl' | 'ltr' = isEn ? 'ltr' : 'rtl';

  const clearSettingsSyncError = useCallback(() => setSettingsSyncError(null), []);

  return (
    <SettingsContext.Provider
      value={{
        settings,
        uiLang,
        setUiLang,
        isEn,
        dir,
        updateSettings,
        flushSettingsSave,
        resetSettings,
        currencySymbol,
        formatMoney,
        convertFromIls,
        convertToIls,
        settingsSyncError,
        clearSettingsSyncError,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export function useAppSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    return {
      settings: DEFAULT_APP_SETTINGS,
      uiLang: 'ar',
      setUiLang: () => {},
      isEn: false,
      dir: 'rtl',
      updateSettings: () => {},
      flushSettingsSave: async () => true,
      resetSettings: () => {},
      currencySymbol: getCurrencySymbol(DEFAULT_APP_SETTINGS),
      formatMoney: (amountInIls: number) => formatMoneyUtil(amountInIls, DEFAULT_APP_SETTINGS),
      convertFromIls: (amountInIls: number) => convertIlsToDisplay(amountInIls, DEFAULT_APP_SETTINGS),
      convertToIls: (amountInDisplay: number) => convertDisplayToIls(amountInDisplay, DEFAULT_APP_SETTINGS),
      settingsSyncError: null,
      clearSettingsSyncError: () => {},
    };
  }
  return ctx;
}
