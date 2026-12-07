import React from 'react';
import { buttonVariants, cardVariants, badgeVariants } from '@repo/ui';
import { RotateCcw, ChevronUp, ChevronDown, Terminal } from 'lucide-react';

export interface LldDemoStatus {
  tone: 'neutral' | 'success' | 'warning' | 'error';
  message: string;
}

export interface LldDemoComponentProps {
  onStatus?: (status: LldDemoStatus | null) => void;
}

interface LldDemoShellProps {
  title?: string;
  subtitle?: string;
  status?: LldDemoStatus | null;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onReset?: () => void;
  children: React.ReactNode;
}

const STATUS_TONE_CLASSES: Record<LldDemoStatus['tone'], string> = {
  neutral:
    'bg-stone-100 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-700',
  success:
    'bg-emerald-50 text-emerald-900 border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700',
  warning:
    'bg-amber-50 text-amber-950 border-amber-400 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700',
  error:
    'bg-rose-50 text-rose-900 border-rose-400 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-700',
};

export default function LldDemoShell({
  title = 'Interactive Playground',
  subtitle,
  status,
  collapsed = false,
  onToggleCollapse,
  onReset,
  children,
}: LldDemoShellProps) {
  return (
    <section
      aria-label={title}
      className={cardVariants({
        variant: 'panel',
        className: 'w-full overflow-hidden rounded-none',
      })}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-stone-50 dark:bg-stone-900 border-b-2 border-stone-900 dark:border-stone-700">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className={badgeVariants({ variant: 'secondary', className: 'py-0.5 px-2 text-[10px]' })}>
            Try It Live
          </span>
          <span className="font-mono text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
            {title}
          </span>
          {subtitle && (
            <span className="hidden sm:inline font-mono text-[11px] text-stone-500 dark:text-stone-400 truncate">
              · {subtitle}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onReset && !collapsed && (
            <button
              type="button"
              onClick={onReset}
              className={buttonVariants({
                variant: 'tertiary',
                size: 'sm',
                className: 'px-2.5 py-1 text-[11px]',
              })}
              aria-label="Reset interactive demo"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
          )}

          {onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className={buttonVariants({
                variant: 'ghost',
                size: 'sm',
                className: 'px-2.5 py-1 text-[11px] border border-stone-300 dark:border-stone-700',
              })}
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Expand interactive demo' : 'Collapse interactive demo'}
            >
              {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              <span>{collapsed ? 'Show' : 'Hide'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Surface */}
      {!collapsed && (
        <>
          <div className="bg-[#fdfcfb] dark:bg-[#0c0a09] p-4 sm:p-6">
            {children}
          </div>

          {/* Terse 1-Line Outcome Strip */}
          {status && (
            <div
              role="status"
              aria-live="polite"
              className={`px-4 py-2 border-t-2 font-mono text-xs flex items-center gap-2 ${STATUS_TONE_CLASSES[status.tone]}`}
            >
              <Terminal size={13} className="shrink-0 opacity-80" />
              <span className="truncate font-medium">{status.message}</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}
