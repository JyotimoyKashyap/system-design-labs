import { cn } from "./lib/utils.ts";

// --- BUTTON VARIANTS (Editorial Monograph) ---

export type ButtonVariant =
  | "default"
  | "primary"
  | "tonal"
  | "secondary"
  | "tertiary"
  | "dark"
  | "accent"
  | "orange"
  | "danger"
  | "outline"
  | "ghost";

export type ButtonSize = "default" | "sm" | "xs" | "lg" | "icon";

export interface ButtonVariantsOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

/**
 * Standard utility function to generate Editorial Monograph button classes.
 * Strict 0px corners, 1px hairline borders, Ink Primary hierarchy, and dark mode parity via CSS tokens.
 */
export function buttonVariants({
  variant = "default",
  size = "default",
  className,
}: ButtonVariantsOptions = {}): string {
  const baseClasses =
    "inline-flex items-center justify-center gap-2 rounded-none font-mono font-medium uppercase tracking-wider border transition-colors duration-150 disabled:pointer-events-none disabled:opacity-45 select-none cursor-pointer no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]";

  const sizes: Record<ButtonSize, string> = {
    default: "px-5 py-2.5 text-xs",
    sm: "px-3.5 py-1.5 text-[11px]",
    xs: "px-2.5 py-1 text-[11px]",
    lg: "px-7 py-3 text-xs",
    icon: "w-9 h-9 p-0 text-sm shrink-0",
  };

  const variants: Record<ButtonVariant, string> = {
    default:
      "bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-alt)]/50 dark:bg-[var(--bg-surface)] dark:text-[var(--ink-primary)] dark:border-[var(--border-subtle)]",
    primary:
      "bg-[var(--ink-primary)] text-[var(--bg-canvas)] border-[var(--ink-primary)] hover:opacity-90 dark:bg-[var(--ink-primary)] dark:text-[var(--bg-canvas)]",
    tonal:
      "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/40 hover:border-[var(--accent)] dark:bg-[var(--accent-soft)] dark:text-[var(--accent)]",
    secondary:
      "bg-[var(--bg-surface-alt)] text-[var(--ink-primary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface)] dark:bg-[var(--bg-surface-alt)] dark:text-[var(--ink-primary)]",
    tertiary:
      "bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-alt)]/50 dark:bg-[var(--bg-surface)] dark:text-[var(--ink-primary)]",
    dark:
      "bg-[var(--ink-primary)] text-[var(--bg-canvas)] border-[var(--ink-primary)] hover:opacity-90 dark:bg-[var(--ink-primary)] dark:text-[var(--bg-canvas)]",
    accent:
      "bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] hover:bg-[var(--accent-hover)] dark:bg-[var(--accent)] dark:text-[var(--accent-ink)]",
    orange:
      "bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] hover:bg-[var(--accent-hover)] dark:bg-[var(--accent)] dark:text-[var(--accent-ink)]",
    danger:
      "bg-[#b43f3f] text-white border-[#913030] hover:bg-[#9c3434] dark:bg-[#c45252] dark:text-[#181817] dark:border-[#e07a7a] dark:hover:bg-[#d86565]",
    outline:
      "bg-transparent text-[var(--ink-primary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-alt)]/50 dark:text-[var(--ink-primary)] dark:border-[var(--border-subtle)]",
    ghost:
      "border-transparent bg-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-surface-alt)]/60 dark:border-transparent dark:text-[var(--ink-muted)] dark:hover:text-[var(--ink-primary)]",
  };

  return cn(baseClasses, sizes[size], variants[variant], className);
}

// --- CARD VARIANTS ---

export type CardVariant = "default" | "interactive" | "panel" | "subtle";

export interface CardVariantsOptions {
  variant?: CardVariant;
  className?: string;
}

export function cardVariants({
  variant = "default",
  className,
}: CardVariantsOptions = {}): string {
  const variants: Record<CardVariant, string> = {
    default:
      "rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] dark:bg-[var(--bg-surface)] dark:text-[var(--ink-primary)] dark:border-[var(--border-subtle)]",
    interactive:
      "rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] transition-colors duration-150 hover:border-[var(--border-strong)] flex flex-col justify-between dark:bg-[var(--bg-surface)] dark:text-[var(--ink-primary)] dark:border-[var(--border-subtle)] dark:hover:border-[var(--border-strong)]",
    panel:
      "rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] dark:bg-[var(--bg-surface)] dark:text-[var(--ink-primary)] dark:border-[var(--border-subtle)]",
    subtle:
      "rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--ink-primary)] dark:bg-[var(--bg-surface-alt)] dark:text-[var(--ink-primary)] dark:border-[var(--border-subtle)]",
  };

  return cn(variants[variant], className);
}

// --- PANEL VARIANTS (Sub-panels, Visualizer Widgets, Callouts, Inset Boxes) ---

export type PanelVariant =
  | "default"
  | "muted"
  | "inset"
  | "callout"
  | "status-info"
  | "status-success"
  | "status-warning"
  | "status-error";

export interface PanelVariantsOptions {
  variant?: PanelVariant;
  className?: string;
}

export function panelVariants({
  variant = "default",
  className,
}: PanelVariantsOptions = {}): string {
  const baseClasses = "rounded-none border text-[var(--ink-primary)] transition-colors";

  const variants: Record<PanelVariant, string> = {
    default:
      "border-[var(--border-subtle)] bg-[var(--bg-surface)] dark:border-[var(--border-subtle)] dark:bg-[var(--bg-surface)]",
    muted:
      "border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] dark:border-[var(--border-subtle)] dark:bg-[var(--bg-surface-alt)]",
    inset:
      "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] dark:border-[var(--border-subtle)] dark:bg-[var(--bg-surface-subtle)]",
    callout:
      "border-[var(--border-subtle)] border-l-2 border-l-[var(--accent)] bg-[var(--bg-callout-amber)] dark:border-[var(--border-subtle)] dark:border-l-[var(--accent)]",
    "status-info":
      "border-[var(--border-subtle)] border-l-2 border-l-[var(--brand-blue)] bg-[var(--bg-callout-info)] text-[var(--ink-primary)]",
    "status-success":
      "border-[var(--border-subtle)] border-l-2 border-l-[var(--brand-emerald)] bg-[var(--bg-callout-success)] text-[var(--ink-primary)]",
    "status-warning":
      "border-[var(--border-subtle)] border-l-2 border-l-[#b8860b] dark:border-l-[#d4a64a] bg-[var(--bg-callout-amber)] text-[var(--ink-primary)]",
    "status-error":
      "border-[var(--border-subtle)] border-l-2 border-l-[var(--brand-rose)] bg-[var(--bg-callout-danger)] text-[var(--ink-primary)]",
  };

  return cn(baseClasses, variants[variant], className);
}

// --- BADGE VARIANTS ---

export type BadgeVariant =
  | "default"
  | "primary"
  | "secondary"
  | "accent"
  | "dark"
  | "outline"
  | "destructive"
  | "success"
  | "warning"
  | "orange"
  | "blue"
  | "purple"
  | "pink"
  | "emerald"
  | "amber";

export type BadgeSize = "default" | "sm" | "xs";

export interface BadgeVariantsOptions {
  variant?: BadgeVariant;
  size?: BadgeSize;
  className?: string;
}

export function badgeVariants({
  variant = "default",
  size = "default",
  className,
}: BadgeVariantsOptions = {}): string {
  const baseClasses =
    "inline-flex items-center rounded-none border font-mono font-medium uppercase tracking-wider select-none";

  const sizes: Record<BadgeSize, string> = {
    default: "px-2.5 py-0.5 text-[11px]",
    sm: "px-2 py-0.5 text-[10px]",
    xs: "px-1.5 py-0.5 text-[10px]",
  };

  const variants: Record<BadgeVariant, string> = {
    default:
      "bg-[var(--ink-primary)] text-[var(--bg-canvas)] border-[var(--ink-primary)] dark:bg-[var(--ink-primary)] dark:text-[var(--bg-canvas)]",
    primary:
      "bg-[var(--ink-primary)] text-[var(--bg-canvas)] border-[var(--ink-primary)]",
    secondary:
      "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/35",
    accent:
      "bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]",
    dark:
      "bg-[var(--ink-primary)] text-[var(--bg-canvas)] border-[var(--ink-primary)] dark:bg-[var(--ink-primary)] dark:text-[var(--bg-canvas)]",
    outline:
      "bg-transparent text-[var(--ink-muted)] border-[var(--border-subtle)] dark:text-[var(--ink-muted)] dark:border-[var(--border-subtle)]",
    destructive:
      "bg-[var(--bg-callout-danger)] text-[var(--brand-rose)] border-[var(--brand-rose)]/40",
    success:
      "bg-[var(--bg-callout-success)] text-[var(--brand-emerald)] border-[var(--brand-emerald)]/40",
    warning:
      "bg-[var(--bg-callout-amber)] text-[#92680a] dark:text-[#e3b962] border-[#b8860b]/40",
    orange:
      "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/40",
    blue:
      "bg-[var(--bg-callout-info)] text-[var(--brand-blue)] border-[var(--brand-blue)]/40",
    purple:
      "bg-[#f3eef6] dark:bg-[#312938] text-[var(--brand-purple)] border-[var(--brand-purple)]/40",
    pink:
      "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/40",
    emerald:
      "bg-[var(--bg-callout-success)] text-[var(--brand-emerald)] border-[var(--brand-emerald)]/40",
    amber:
      "bg-[var(--bg-callout-amber)] text-[#8c6409] dark:text-[#e3b962] border-[#b8860b]/40",
  };

  return cn(baseClasses, sizes[size], variants[variant], className);
}

// --- TAG / META CHIP VARIANTS ---

export type TagVariant = "default" | "muted" | "active" | "success";

export interface TagVariantsOptions {
  variant?: TagVariant;
  className?: string;
}

export function tagVariants({
  variant = "default",
  className,
}: TagVariantsOptions = {}): string {
  const baseClasses =
    "inline-flex items-center gap-1.5 rounded-none font-mono text-[11px] font-normal px-2 py-0.5 border select-none transition-colors";

  const variants: Record<TagVariant, string> = {
    default:
      "bg-[var(--bg-surface-alt)] text-[var(--ink-muted)] border-[var(--border-subtle)] dark:bg-[var(--bg-surface-alt)] dark:text-[var(--ink-muted)]",
    muted:
      "bg-transparent text-[var(--ink-muted)] border-[var(--border-subtle)] dark:text-[var(--ink-muted)]",
    active:
      "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/45",
    success:
      "bg-[var(--bg-callout-success)] text-[var(--brand-emerald)] border-[var(--brand-emerald)]/35",
  };

  return cn(baseClasses, variants[variant], className);
}

// --- INPUT VARIANTS ---

export type InputVariant = "default" | "error" | "success";
export type InputSize = "default" | "sm";

export interface InputVariantsOptions {
  variant?: InputVariant;
  size?: InputSize;
  className?: string;
}

export function inputVariants({
  variant = "default",
  size = "default",
  className,
}: InputVariantsOptions = {}): string {
  const baseClasses =
    "flex w-full rounded-none font-mono bg-[var(--bg-surface)] text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] transition-colors duration-150 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-[var(--bg-surface-alt)] dark:bg-[var(--bg-surface)] dark:text-[var(--ink-primary)]";

  const sizes: Record<InputSize, string> = {
    default: "px-3.5 py-2 text-sm",
    sm: "h-9 px-3 text-xs",
  };

  const variants: Record<InputVariant, string> = {
    default:
      "border border-[var(--border-subtle)] focus:border-[var(--border-strong)] dark:border-[var(--border-subtle)] dark:focus:border-[var(--border-strong)]",
    error:
      "border border-[var(--brand-rose)] focus:border-[var(--brand-rose)]",
    success:
      "border border-[var(--brand-emerald)] focus:border-[var(--brand-emerald)]",
  };

  return cn(baseClasses, sizes[size], variants[variant], className);
}

// --- SEGMENTED CONTROL VARIANTS (Editorial Monograph Tabs & Controls) ---

export function segmentedGroupVariants(className?: string): string {
  return cn(
    "inline-flex flex-wrap items-center rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]/60 p-0.5 gap-0.5",
    className
  );
}

export function filterTabVariants({
  size = "sm",
  className,
}: { size?: ButtonSize; className?: string } = {}): string {
  const sizes: Record<ButtonSize, string> = {
    default: "px-4 py-2 text-xs",
    sm: "px-3 py-1.5 text-[11px]",
    xs: "px-2.5 py-1 text-[11px]",
    lg: "px-5 py-2.5 text-xs",
    icon: "w-9 h-9 p-0 text-sm",
  };
  return cn(
    "inline-flex items-center justify-center gap-1.5 rounded-none font-mono uppercase tracking-wider font-medium transition-colors duration-150 border select-none cursor-pointer",
    "bg-[var(--bg-surface)] text-[var(--ink-muted)] border-[var(--border-subtle)]",
    "hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)]",
    "data-[active=true]:bg-[var(--ink-primary)] data-[active=true]:text-[var(--bg-canvas)] data-[active=true]:border-[var(--ink-primary)]",
    sizes[size],
    className
  );
}

// --- CALLOUT & METRIC PANEL VARIANTS ---

export type CalloutTone = "note" | "tip" | "important" | "warning";

export function calloutVariants(tone: CalloutTone = "note", className?: string): string {
  const tones: Record<CalloutTone, string> = {
    note: "border-l-[var(--accent)] bg-[var(--accent-soft)]/50",
    tip: "border-l-[var(--brand-emerald)] bg-[var(--bg-callout-success)]",
    important: "border-l-[var(--brand-blue)] bg-[var(--bg-callout-info)]",
    warning: "border-l-[#b8860b] dark:border-l-[#d4a64a] bg-[var(--bg-callout-amber)]",
  };
  return cn(
    "rounded-none border border-[var(--border-subtle)] border-l-2 p-4 sm:p-5 text-[var(--ink-secondary)]",
    tones[tone],
    className
  );
}

export function metricPanelVariants(className?: string): string {
  return cn(
    "rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3 flex flex-col justify-between gap-1",
    className
  );
}

// --- NAV LINK & BRAND MARK VARIANTS ---

export function navLinkVariants(className?: string): string {
  return cn(
    "px-2.5 py-1.5 rounded-none font-sans text-sm font-medium transition-colors border-b-2 border-transparent no-underline select-none",
    "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]",
    "data-[active=true]:text-[var(--ink-primary)] data-[active=true]:border-[var(--accent)]",
    className
  );
}

export function brandMarkVariants(size: "sm" | "md" = "md", className?: string): string {
  const dims = size === "sm" ? "w-1.5 h-6" : "w-2 h-8";
  return cn(
    "brand-spine relative overflow-hidden rounded-none shrink-0 block bg-[linear-gradient(180deg,#2F5D8C_0%,#2E6F57_45%,#C2593F_80%,#E5B469_100%)]",
    dims,
    className
  );
}

export function brandWordmarkVariants(size: "sm" | "md" = "md", className?: string): string {
  const sizeClass = size === "sm" ? "text-base" : "text-lg sm:text-xl";
  return cn(
    "font-display font-medium uppercase tracking-[-0.015em] leading-none bg-[linear-gradient(90deg,var(--ink-muted)_0%,var(--ink-primary)_48%,var(--accent)_100%)] bg-clip-text text-transparent select-none",
    sizeClass,
    className
  );
}

// --- TYPOGRAPHY / TEXT FIELD VARIANTS (Single Source of Truth for Fonts) ---

export type TextType = "heading" | "subheading" | "body" | "label" | "small" | "code";
export type TextSize = "hero" | "lg" | "md" | "sm";
export type TextTone =
  | "primary"
  | "secondary"
  | "muted"
  | "subtle"
  | "accent"
  | "success"
  | "danger"
  | "inherit";

export interface TextVariantsOptions {
  type?: TextType;
  variant?: TextType;
  size?: TextSize;
  tone?: TextTone;
  className?: string;
}

const DEFAULT_TONE_BY_TYPE: Record<TextType, TextTone> = {
  heading: "primary",
  subheading: "muted",
  body: "secondary",
  label: "muted",
  small: "muted",
  code: "primary",
};

const TEXT_TYPE_SCALE: Record<TextType, Record<TextSize, string>> = {
  heading: {
    hero: "font-display font-medium text-3xl sm:text-5xl tracking-[-0.025em] leading-[1.08] text-balance",
    lg: "font-display font-medium text-2xl sm:text-3xl tracking-[-0.02em] leading-[1.18] text-balance",
    md: "font-display font-medium text-xl sm:text-2xl tracking-[-0.015em] leading-snug",
    sm: "font-display font-medium text-base sm:text-lg leading-snug tracking-[-0.01em]",
  },
  subheading: {
    hero: "font-sans text-lg sm:text-xl leading-relaxed text-pretty",
    lg: "font-sans text-base sm:text-lg leading-relaxed text-pretty",
    md: "font-sans font-semibold text-base leading-snug",
    sm: "font-sans font-medium text-sm leading-snug",
  },
  body: {
    hero: "font-sans text-base sm:text-[17px] leading-relaxed text-pretty",
    lg: "font-sans text-base sm:text-[17px] leading-relaxed text-pretty",
    md: "font-sans text-sm sm:text-base leading-relaxed text-pretty",
    sm: "font-sans text-sm leading-relaxed text-pretty",
  },
  label: {
    hero: "font-mono text-xs font-medium uppercase tracking-[0.14em] tabular-nums",
    lg: "font-mono text-xs font-medium uppercase tracking-[0.14em] tabular-nums",
    md: "font-mono text-[11px] font-medium uppercase tracking-[0.14em] tabular-nums",
    sm: "font-mono text-[10px] font-medium uppercase tracking-[0.14em] tabular-nums",
  },
  small: {
    hero: "font-mono text-xs leading-snug tabular-nums",
    lg: "font-mono text-xs leading-snug tabular-nums",
    md: "font-mono text-[11px] leading-snug tabular-nums",
    sm: "font-mono text-[10px] leading-snug tabular-nums",
  },
  code: {
    hero: "font-mono text-sm tabular-nums",
    lg: "font-mono text-sm tabular-nums",
    md: "font-mono text-xs tabular-nums",
    sm: "font-mono text-[11px] tabular-nums",
  },
};

const TEXT_TONES: Record<TextTone, string> = {
  primary: "text-[var(--ink-primary)]",
  secondary: "text-[var(--ink-secondary)]",
  muted: "text-[var(--ink-muted)]",
  subtle: "text-[var(--ink-subtle)]",
  accent: "text-[var(--accent)]",
  success: "text-[var(--brand-emerald)]",
  danger: "text-[var(--brand-rose)]",
  inherit: "",
};

/**
 * Single source of truth for typography roles (heading, subheading, body, label, small, code).
 * Changing a font family or scale here updates every page, component, demo, and visualizer.
 */
export function textVariants({
  type,
  variant,
  size,
  tone,
  className,
}: TextVariantsOptions = {}): string {
  const resolvedType: TextType = type ?? variant ?? "body";
  const resolvedSize: TextSize =
    size ?? (resolvedType === "heading" || resolvedType === "subheading" ? "lg" : "md");
  const resolvedTone: TextTone = tone ?? DEFAULT_TONE_BY_TYPE[resolvedType];

  return cn(TEXT_TYPE_SCALE[resolvedType][resolvedSize], TEXT_TONES[resolvedTone], className);
}
