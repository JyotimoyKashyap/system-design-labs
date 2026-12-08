/**
 * Editorial Monograph Design System Tokens
 * Single source of truth for palette colors, typography, borders, and theme utilities
 * across all apps, templates, LLD mini-labs, and distributed visualizers.
 * Runtime CSS custom properties live in ./tokens.css and mirror these canonical tokens.
 */

export const colors = {
  // Base Canvas & Neutral Surfaces (Warm Paper)
  background: "#faf9f5",
  surface: "#ffffff",
  surfaceAlt: "#f2f0e8",
  surfaceMuted: "#f2f0e8",
  code: "#f4f2ea",
  ink: "#181817",
  inkMuted: "#5e5d58",
  border: "#dcd9ce",
  borderStrong: "#181817",

  // Editorial Accent & Primary Action Tokens
  accent: {
    terracotta: "#c2593f",
    soft: "#f3eae5",
    amber: "#b8860b",
    orange: "#c2593f",
    emerald: "#2e6f57",
    rose: "#b43f3f",
    purple: "#6d597a",
    blue: "#2f5d8c",
  },
  primary: {
    bg: "#181817", // Ink Primary
    hover: "#302f2c",
    text: "#faf9f5",
  },
  secondary: {
    bg: "#f2f0e8", // Tonal Warm Surface
    hover: "#e7e4d8",
    text: "#181817",
  },
  tertiary: {
    bg: "#ffffff",
    hover: "#f2f0e8",
    text: "#181817",
  },
  dark: {
    bg: "#181817",
    hover: "#302f2c",
    text: "#faf9f5",
  },
} as const;

export const shadows = {
  sm: "none",
  default: "none",
  md: "none",
  lg: "none",
  xl: "none",
} as const;

export const typography = {
  display: "'Newsreader', Georgia, 'Times New Roman', serif",
  body: "'Instrument Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
} as const;

export const borders = {
  thin: "1px solid #dcd9ce",
  default: "1px solid #dcd9ce",
  strong: "1px solid #181817",
  thick: "2px solid #181817",
} as const;

/**
 * Dark Theme Tokens (Warm Graphite)
 * Balanced warm charcoal-graphite surfaces (#232321) without harsh jet-black contrast.
 */
export const darkColors = {
  background: "#232321",
  surface: "#2b2b28",
  surfaceAlt: "#333330",
  surfaceMuted: "#333330",
  code: "#1b1b19",
  ink: "#f2f1ec",
  inkMuted: "#aba9a0",
  border: "#44443f",
  borderStrong: "#e5e3dc",
  borderContrast: "#e5e3dc",
  shadow: "none",

  accent: {
    terracotta: "#e07d5c",
    soft: "#352a25",
    amber: "#d4a64a",
    orange: "#e07d5c",
    emerald: "#68b89a",
    rose: "#e07a7a",
    purple: "#b19cd9",
    blue: "#82aadf",
  },
  primary: {
    bg: "#f2f1ec", // Inverted Ink Primary
    hover: "#dedcd4",
    text: "#232321",
  },
  secondary: {
    bg: "#333330",
    hover: "#3e3e3a",
    text: "#f2f1ec",
  },
  tertiary: {
    bg: "#2b2b28",
    hover: "#333330",
    text: "#f2f1ec",
  },
  dark: {
    bg: "#f2f1ec",
    hover: "#dedcd4",
    text: "#232321",
  },
} as const;

export const darkShadows = {
  sm: "none",
  default: "none",
  md: "none",
  lg: "none",
  xl: "none",
} as const;

export const themeTokens = {
  light: {
    colors,
    shadows,
  },
  dark: {
    colors: darkColors,
    shadows: darkShadows,
  },
} as const;

/**
 * Centralized Mermaid configuration derived directly from the active CSS tokens
 * so diagrams blend cleanly onto both Warm Paper (#FAF9F5) and Warm Graphite (#232321).
 */
export function getMermaidThemeConfig(isDark: boolean) {
  const palette = isDark ? darkColors : colors;
  const readVar = (name: string, fallback: string) => {
    if (typeof document === "undefined") return fallback;
    const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return val || fallback;
  };

  const bg = readVar("--mermaid-bg", palette.surface);
  const nodeBg = readVar("--mermaid-node-bg", isDark ? palette.surface : palette.background);
  const nodeSec = readVar("--mermaid-node-secondary", palette.surfaceAlt);
  const border = readVar("--mermaid-border", isDark ? "#5e5d58" : "#c9c5b8");
  const line = readVar("--mermaid-line", palette.inkMuted);
  const ink = readVar("--ink-primary", palette.ink);
  const accent = readVar("--accent", palette.accent.terracotta);
  const noteBg = readVar("--mermaid-note-bg", palette.accent.soft);
  const noteBorder = readVar("--mermaid-note-border", accent);
  const noteInk = readVar("--mermaid-note-ink", ink);
  const actBg = readVar("--mermaid-activation-bg", palette.surfaceAlt);
  const actBorder = readVar("--mermaid-activation-border", isDark ? accent : palette.borderStrong);

  return {
    startOnLoad: false,
    securityLevel: "loose" as const,
    fontFamily: readVar("--font-mono", typography.mono),
    fontSize: 13,
    theme: "base" as const,
    themeVariables: {
      darkMode: isDark,
      background: bg,
      mainBkg: nodeBg,
      primaryColor: nodeBg,
      primaryTextColor: ink,
      primaryBorderColor: border,
      lineColor: line,
      secondaryColor: nodeSec,
      secondaryTextColor: ink,
      secondaryBorderColor: border,
      tertiaryColor: bg,
      tertiaryTextColor: ink,
      tertiaryBorderColor: border,
      nodeBorder: border,
      nodeTextColor: ink,
      clusterBkg: bg,
      clusterBorder: border,
      defaultLinkColor: line,
      titleColor: ink,
      edgeLabelBackground: bg,
      actorBorder: border,
      actorBkg: nodeBg,
      actorTextColor: ink,
      actorLineColor: line,
      signalColor: line,
      signalTextColor: ink,
      labelBoxBkgColor: nodeBg,
      labelBoxBorderColor: border,
      labelTextColor: ink,
      loopTextColor: ink,
      noteBorderColor: noteBorder,
      noteBkgColor: noteBg,
      noteTextColor: noteInk,
      activationBorderColor: actBorder,
      activationBkgColor: actBg,
      sequenceNumberColor: isDark ? "#232321" : "#faf9f5",
      classText: ink,
    },
  };
}
