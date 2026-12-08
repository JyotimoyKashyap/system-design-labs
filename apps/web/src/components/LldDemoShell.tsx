import React from 'react';
import { buttonVariants, cardVariants, badgeVariants, panelVariants, type PanelVariant } from '@repo/ui';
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

const STATUS_PANEL_VARIANT: Record<LldDemoStatus['tone'], PanelVariant> = {
  neutral: 'muted',
  success: 'status-success',
  warning: 'status-warning',
  error: 'status-error',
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
        className: 'w-full overflow-hidden',
      })}
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[var(--bg-surface-muted)] border-b-2 border-stone-900 dark:border-stone-700">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className={badgeVariants({ variant: 'secondary', size: 'xs' })}>
            Try It Live
          </span>
          <span className="font-mono text-xs font-bold text-[var(--ink-primary)] truncate">
            {title}
          </span>
          {subtitle && (
            <span className="hidden sm:inline font-mono text-[11px] text-[var(--ink-muted)] truncate">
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
                size: 'xs',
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
                size: 'xs',
                className: 'border border-[var(--border-muted)]',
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
          <div className="bg-[var(--bg-canvas)] p-4 sm:p-6">
            {children}
          </div>

          {/* Terse 1-Line Outcome Strip */}
          {status && (
            <div
              role="status"
              aria-live="polite"
              className={panelVariants({
                variant: STATUS_PANEL_VARIANT[status.tone],
                className: 'px-4 py-2 border-x-0 border-b-0 shadow-none font-mono text-xs flex items-center gap-2',
              })}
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
