import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { ConfigProvider, theme as antdTheme } from 'antd';

export type ThemeName = 'light' | 'dark';

export const BRAND = {
  primary: '#1a683b',
  primaryDark: '#79ed92',
  accent: '#22ff66',
  gradient: 'linear-gradient(135deg, #1a683b 0%, #49b86b 55%, #22ff66 100%)',
  honey: '#ffb743',
};

const STORAGE_KEY = 'bothive:theme';

const ThemeContext = createContext<{ theme: ThemeName; toggleTheme: () => void }>({
  theme: 'light',
  toggleTheme: () => {},
});

export const useTheme = () => useContext(ThemeContext);

function initialTheme(): ThemeName {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
    if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  } catch {
    /* storage unavailable — fall through to light */
  }
  return 'light';
}

const fontFamily =
  "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";

const lightTokens = {
  colorPrimary: BRAND.primary,
  colorInfo: BRAND.primary,
  colorSuccess: '#1c7842',
  colorWarning: '#996000',
  colorError: '#b73936',
  colorBgLayout: '#e0e4df',
  colorBgContainer: '#f4f6f2',
  colorBgElevated: '#f4f6f2',
  colorBgSpotlight: '#1b211c',
  colorTextBase: '#171d19',
  colorTextSecondary: '#48564b',
  colorTextTertiary: '#57655b',
  colorLink: BRAND.primary,
  colorLinkHover: '#49b86b',
  colorBorderSecondary: 'rgba(31, 42, 34, 0.1)',
  controlOutline: 'rgba(26, 104, 59, 0.2)',
  borderRadius: 8,
  borderRadiusLG: 10,
  borderRadiusSM: 8,
  fontFamily,
  controlHeight: 36,
  fontWeightStrong: 700,
  boxShadowTertiary: '0 6px 24px rgba(30, 45, 34, 0.08)',
};

const darkTokens = {
  colorPrimary: BRAND.primaryDark,
  colorInfo: BRAND.primaryDark,
  colorSuccess: '#79ed92',
  colorWarning: '#ffb743',
  colorError: '#ff9086',
  colorBgLayout: '#111311',
  colorBgContainer: '#1b1e1b',
  colorBgElevated: '#232823',
  colorBgSpotlight: '#303630',
  colorTextBase: '#edf2e9',
  colorTextSecondary: '#bac8b8',
  colorTextTertiary: '#98ab96',
  colorLink: BRAND.primaryDark,
  colorLinkHover: '#a4f5b5',
  colorBorderSecondary: 'rgba(255, 255, 255, 0.09)',
  controlOutline: 'rgba(121, 237, 146, 0.28)',
  borderRadius: 8,
  borderRadiusLG: 10,
  borderRadiusSM: 8,
  fontFamily,
  controlHeight: 36,
  fontWeightStrong: 700,
  boxShadowTertiary: '0 6px 24px rgba(0, 0, 0, 0.45)',
};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<ThemeName>(initialTheme);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      /* ignore */
    }
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', theme === 'dark' ? '#111311' : '#e0e4df');
  }, [theme]);

  const value = useMemo(
    () => ({
      theme,
      toggleTheme: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')),
    }),
    [theme],
  );

  return (
    <ThemeContext.Provider value={value}>
      <ConfigProvider
        theme={{
          algorithm: theme === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
          token: theme === 'dark' ? darkTokens : lightTokens,
          components: {
            Button: {
              fontWeight: 600,
              primaryColor: theme === 'dark' ? '#102518' : '#ffffff',
              primaryShadow:
                theme === 'dark'
                  ? '0 6px 18px rgba(26, 104, 59, 0.35)'
                  : '0 6px 18px rgba(26, 104, 59, 0.28)',
            },
            Card: {
              boxShadowTertiary:
                theme === 'dark'
                  ? '0 4px 20px rgba(0,0,0,0.35)'
                  : '0 1px 2px rgba(31,42,34,0.04), 0 8px 24px rgba(31,42,34,0.06)',
            },
            Table: {
              headerBg: theme === 'dark' ? '#232823' : '#e8ece5',
              headerColor: theme === 'dark' ? '#cbd6c8' : '#39443c',
              rowHoverBg: theme === 'dark' ? 'rgba(121,237,146,0.08)' : 'rgba(26,104,59,0.05)',
              headerBorderRadius: 10,
            },
            Input: {
              activeBorderColor: theme === 'dark' ? BRAND.primaryDark : BRAND.primary,
              hoverBorderColor: theme === 'dark' ? BRAND.primaryDark : BRAND.primary,
              activeShadow:
                theme === 'dark'
                  ? '0 0 0 3px rgba(121,237,146,0.16)'
                  : '0 0 0 3px rgba(26,104,59,0.12)',
            },
            Select: {
              optionSelectedBg:
                theme === 'dark' ? 'rgba(121,237,146,0.18)' : 'rgba(26,104,59,0.12)',
              optionActiveBg: theme === 'dark' ? 'rgba(121,237,146,0.12)' : 'rgba(26,104,59,0.08)',
              optionSelectedColor: theme === 'dark' ? '#edf2e9' : '#171d19',
            },
            Message: {
              contentBg: theme === 'dark' ? '#232823' : '#f4f6f2',
              borderRadiusLG: 12,
            },
            Modal: {
              contentBg: theme === 'dark' ? '#222622' : '#f4f6f2',
              headerBg: theme === 'dark' ? '#222622' : '#f4f6f2',
              titleFontSize: 16,
              borderRadiusLG: 16,
            },
            Statistic: {
              contentFontSize: 24,
              titleFontSize: 12.5,
            },
            Segmented: {
              itemSelectedBg: theme === 'dark' ? 'rgba(255,255,255,0.1)' : '#f4f6f2',
            },
            Tabs: {
              titleFontSize: 14,
              inkBarColor: theme === 'dark' ? BRAND.primaryDark : BRAND.primary,
            },
            Menu: {
              darkItemBg: 'transparent',
              darkSubMenuItemBg: 'transparent',
              darkItemColor: 'rgba(232,240,229,0.72)',
              darkItemHoverBg: 'rgba(255,255,255,0.08)',
              darkItemSelectedBg: 'rgba(26,104,59,0.35)',
              darkItemSelectedColor: '#f4f6f2',
            },
            Progress: {
              defaultColor: theme === 'dark' ? BRAND.primaryDark : BRAND.primary,
            },
            Tag: {
              defaultBg: theme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(31,42,34,0.06)',
              defaultColor: theme === 'dark' ? '#cbd6c8' : '#39443c',
            },
            Tooltip: {
              colorBgSpotlight: theme === 'dark' ? '#232823' : '#1b211c',
            },
          },
        }}
      >
        {children}
      </ConfigProvider>
    </ThemeContext.Provider>
  );
}
