import { cn } from "./lib/utils.ts";

// --- BUTTON VARIANTS ---

export type ButtonVariant =
  | "default"
  | "primary"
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
 * Standard utility function to generate design-system button classes.
 * Can be used in React components or Astro template strings.
 */
export function buttonVariants({
  variant = "default",
  size = "default",
  className,
}: ButtonVariantsOptions = {}): string {
  const baseClasses =
    "inline-flex items-center justify-center gap-2 rounded-none font-mono font-bold uppercase tracking-wider transition-all duration-150 border-2 border-stone-900 shadow-[3px_3px_0px_0px_rgba(28,25,23,1)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0px_0px_rgba(28,25,23,1)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-[1px_1px_0px_0px_rgba(28,25,23,1)] disabled:pointer-events-none disabled:opacity-50 select-none cursor-pointer no-underline dark:border-stone-100 dark:shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] dark:hover:shadow-[5px_5px_0px_0px_rgba(0,0,0,1)] dark:active:shadow-[1px_1px_0px_0px_rgba(0,0,0,1)]";

  const sizes: Record<ButtonSize, string> = {
    default: "px-6 py-2.5 text-xs",
    sm: "px-3.5 py-1.5 text-xs",
    xs: "px-2.5 py-1 text-[11px]",
    lg: "px-8 py-3.5 text-sm",
    icon: "w-9 h-9 p-0 text-sm shrink-0",
  };

  const variants: Record<ButtonVariant, string> = {
    default:
      "bg-white text-stone-900 hover:bg-stone-50 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700",
    primary:
      "bg-[#FF6B6B] text-stone-950 hover:bg-[#fa5252] dark:bg-[#FF6B6B] dark:text-stone-950 dark:hover:bg-[#ff8585]",
    secondary:
      "bg-[#4ECDC4] text-stone-950 hover:bg-[#3dbdb4] dark:bg-[#4ECDC4] dark:text-stone-950 dark:hover:bg-[#6ee7de]",
    tertiary:
      "bg-white text-stone-900 hover:bg-stone-50 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700",
    dark: "bg-stone-900 text-white hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-white",
    accent:
      "bg-amber-400 text-stone-950 hover:bg-amber-300 dark:bg-amber-400 dark:text-stone-950 dark:hover:bg-amber-300",
    orange:
      "bg-orange-500 text-white hover:bg-orange-600 dark:bg-orange-500 dark:text-white dark:hover:bg-orange-600",
    danger:
      "bg-rose-500 text-white hover:bg-rose-600 dark:bg-rose-500 dark:text-white dark:hover:bg-rose-600",
    outline:
      "bg-transparent text-stone-900 hover:bg-stone-100 dark:text-stone-100 dark:hover:bg-stone-800 dark:border-stone-100",
    ghost:
      "border-transparent shadow-none hover:bg-stone-100 hover:shadow-none hover:translate-x-0 hover:translate-y-0 active:translate-x-0 active:translate-y-0 dark:border-transparent dark:shadow-none dark:hover:bg-stone-800 dark:hover:shadow-none dark:text-stone-100",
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
      "rounded-none border-3 border-stone-900 bg-white text-stone-900 shadow-[8px_8px_0px_0px_rgba(28,25,23,1)] dark:bg-stone-900 dark:text-stone-100 dark:border-stone-700 dark:shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]",
    interactive:
      "rounded-none border-3 border-stone-900 bg-white text-stone-900 shadow-[8px_8px_0px_0px_rgba(28,25,23,1)] hover:-translate-x-1 hover:-translate-y-1 hover:shadow-[12px_12px_0px_0px_rgba(28,25,23,1)] transition-all flex flex-col justify-between dark:bg-stone-900 dark:text-stone-100 dark:border-stone-700 dark:shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] dark:hover:shadow-[12px_12px_0px_0px_rgba(0,0,0,1)]",
    panel:
      "rounded-none border-2 border-stone-900 bg-white text-stone-900 shadow-[4px_4px_0px_0px_rgba(28,25,23,1)] dark:bg-stone-900 dark:text-stone-100 dark:border-stone-700 dark:shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]",
    subtle:
      "rounded-none border-2 border-stone-900 bg-stone-50 text-stone-900 shadow-[2px_2px_0px_0px_rgba(28,25,23,1)] dark:bg-stone-800 dark:text-stone-100 dark:border-stone-700 dark:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]",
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
  const baseClasses = "rounded-none border-2 text-[var(--ink-primary)] transition-colors";

  const variants: Record<PanelVariant, string> = {
    default:
      "border-stone-900 dark:border-stone-700 bg-[var(--bg-surface)] shadow-[4px_4px_0px_0px_rgba(28,25,23,1)] dark:shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]",
    muted:
      "border-stone-900 dark:border-stone-700 bg-[var(--bg-surface-muted)]",
    inset:
      "border-stone-300 dark:border-stone-700 bg-[var(--bg-surface-subtle)] border",
    callout:
      "border-stone-900 dark:border-stone-700 bg-[var(--bg-callout-amber)] shadow-[3px_3px_0px_0px_rgba(28,25,23,1)] dark:shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]",
    "status-info":
      "border-stone-900 dark:border-stone-700 border-l-4 border-l-blue-600 bg-[var(--bg-callout-info)] text-blue-950 dark:text-blue-200 shadow-[3px_3px_0px_0px_rgba(28,25,23,1)] dark:shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]",
    "status-success":
      "border-stone-900 dark:border-stone-700 border-l-4 border-l-emerald-600 bg-[var(--bg-callout-success)] text-emerald-950 dark:text-emerald-200 shadow-[3px_3px_0px_0px_rgba(28,25,23,1)] dark:shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]",
    "status-warning":
      "border-stone-900 dark:border-stone-700 border-l-4 border-l-amber-500 bg-[var(--bg-callout-amber)] text-amber-950 dark:text-amber-200 shadow-[3px_3px_0px_0px_rgba(28,25,23,1)] dark:shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]",
    "status-error":
      "border-stone-900 dark:border-stone-700 border-l-4 border-l-rose-600 bg-[var(--bg-callout-danger)] text-rose-950 dark:text-rose-200 shadow-[3px_3px_0px_0px_rgba(28,25,23,1)] dark:shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]",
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
    "inline-flex items-center rounded-none border-2 border-stone-900 font-mono font-black uppercase tracking-wider shadow-[2px_2px_0px_0px_rgba(28,25,23,1)] select-none dark:border-stone-100 dark:shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]";

  const sizes: Record<BadgeSize, string> = {
    default: "px-3 py-1 text-xs",
    sm: "px-2.5 py-0.5 text-[11px]",
    xs: "px-2 py-0.5 text-[10px]",
  };

  const variants: Record<BadgeVariant, string> = {
    default: "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900",
    primary: "bg-[#FF6B6B] text-stone-950",
    secondary: "bg-[#4ECDC4] text-stone-950",
    accent: "bg-amber-400 text-stone-950",
    dark: "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900",
    outline: "bg-white text-stone-900 dark:bg-stone-800 dark:text-stone-100",
    destructive: "bg-rose-500 text-white",
    success: "bg-emerald-400 text-stone-950",
    warning: "bg-orange-500 text-stone-950",
    orange: "bg-orange-500 text-white",
    blue: "bg-blue-600 text-white",
    purple: "bg-purple-600 text-white",
    pink: "bg-pink-600 text-white",
    emerald: "bg-emerald-600 text-white",
    amber: "bg-amber-600 text-white",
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
    "inline-flex items-center gap-1.5 rounded-none font-mono text-[11px] font-bold px-2 py-0.5 border select-none transition-colors";

  const variants: Record<TagVariant, string> = {
    default:
      "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-300 dark:border-stone-700",
    muted:
      "bg-stone-50 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-300 dark:border-stone-700",
    active:
      "bg-amber-100 dark:bg-amber-950/60 text-stone-900 dark:text-amber-200 border-stone-900 dark:border-amber-700",
    success:
      "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700",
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
    "flex w-full rounded-none font-mono bg-[var(--bg-surface)] text-[var(--ink-primary)] placeholder:text-stone-400 dark:placeholder:text-stone-500 transition-all duration-150 focus:outline-none focus:-translate-y-[1px] focus:-translate-x-[1px] disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-[var(--bg-surface-muted)]";

  const sizes: Record<InputSize, string> = {
    default: "px-4 py-2.5 text-sm",
    sm: "h-10 px-3 text-sm",
  };

  const variants: Record<InputVariant, string> = {
    default:
      "border-2 border-stone-900 dark:border-stone-600 focus:shadow-[3px_3px_0px_0px_var(--shadow-color)] focus:border-stone-900 dark:focus:border-stone-300",
    error:
      "border-2 border-rose-500 focus:shadow-[3px_3px_0px_0px_#f43f5e] focus:border-rose-500",
    success:
      "border-2 border-emerald-500 focus:shadow-[3px_3px_0px_0px_#10b981] focus:border-emerald-500",
  };

  return cn(baseClasses, sizes[size], variants[variant], className);
}

// --- NAV LINK & FILTER TAB VARIANTS (Attribute-driven active state) ---

export function navLinkVariants(className?: string): string {
  return cn(
    "px-5 py-2 rounded-none font-mono text-xs uppercase tracking-wider font-bold transition-all border-2 no-underline select-none",
    "bg-transparent text-stone-700 dark:text-stone-300 border-transparent",
    "hover:border-stone-900 dark:hover:border-stone-100 hover:bg-white dark:hover:bg-stone-800 hover:text-stone-900 dark:hover:text-stone-100 hover:shadow-[3px_3px_0px_0px_rgba(28,25,23,1)] dark:hover:shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] hover:-translate-x-0.5 hover:-translate-y-0.5",
    "data-[active=true]:bg-stone-900 data-[active=true]:text-white data-[active=true]:border-stone-900 data-[active=true]:shadow-[3px_3px_0px_0px_rgba(28,25,23,0.3)] dark:data-[active=true]:bg-stone-100 dark:data-[active=true]:text-stone-900 dark:data-[active=true]:border-stone-100 dark:data-[active=true]:shadow-[3px_3px_0px_0px_rgba(0,0,0,0.5)]",
    className
  );
}

export function filterTabVariants({
  size = "sm",
  className,
}: { size?: ButtonSize; className?: string } = {}): string {
  return cn(
    buttonVariants({ variant: "default", size }),
    "data-[active=true]:bg-stone-900 data-[active=true]:text-white data-[active=true]:hover:bg-stone-800 dark:data-[active=true]:bg-stone-100 dark:data-[active=true]:text-stone-900 dark:data-[active=true]:hover:bg-white",
    className
  );
}

// --- BRAND MARK VARIANTS ---

export function brandMarkVariants(size: "sm" | "md" = "md", className?: string): string {
  const dims = size === "sm" ? "w-7 h-7 text-sm shadow-[2px_2px_0px_0px_var(--shadow-color)]" : "w-9 h-9 text-lg shadow-[3px_3px_0px_0px_var(--shadow-color)]";
  return cn(
    "rounded-none bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 font-silkscreen not-italic font-bold flex items-center justify-center shrink-0 transition-transform",
    dims,
    className
  );
}
