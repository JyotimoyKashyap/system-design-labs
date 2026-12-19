import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { buttonVariants, cardVariants, badgeVariants, panelVariants, TextField, type PanelVariant } from '@repo/ui';
import { RotateCcw, ChevronUp, ChevronDown, Terminal, Maximize2, RotateCw, X, Share2, Check } from 'lucide-react';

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
  shareUrl?: string;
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
  shareUrl,
  children,
}: LldDemoShellProps) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRotated, setIsRotated] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
  };

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inlineSlotRef = useRef<HTMLDivElement | null>(null);
  const fullscreenStageRef = useRef<HTMLDivElement | null>(null);
  const movableRef = useRef<HTMLDivElement | null>(null);

  const openFullscreen = () => {
    const isPortrait = typeof window !== 'undefined' && window.innerHeight > window.innerWidth;
    setIsRotated(isPortrait);
    setIsFullscreen(true);
  };

  const closeFullscreen = () => {
    setIsFullscreen(false);
  };

  // Preserve exact React component state by reparenting the single live demo node
  // between the inline card and the native top-layer <dialog> stage.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const inlineSlot = inlineSlotRef.current;
    const stage = fullscreenStageRef.current;
    const movable = movableRef.current;
    if (!dialog || !inlineSlot || !stage || !movable) return;

    if (isFullscreen) {
      if (!dialog.open) {
        dialog.showModal();
      }
      stage.appendChild(movable);
      return () => {
        inlineSlot.appendChild(movable);
        if (dialog.open) {
          dialog.close();
        }
      };
    } else {
      if (movable.parentNode !== inlineSlot) {
        inlineSlot.appendChild(movable);
      }
      if (dialog.open) {
        dialog.close();
      }
    }
  }, [isFullscreen]);

  // Sync Escape key / browser back close back into React state
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      setIsFullscreen(false);
    };

    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  return (
    <>
      <section
        aria-label={title}
        className={cardVariants({
          variant: 'panel',
          className: 'w-full overflow-hidden',
        })}
      >
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 px-3.5 sm:px-4 py-2.5 bg-[var(--bg-surface-alt)] border-b border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 min-w-0">
            <span className={badgeVariants({ variant: 'secondary', size: 'xs' })}>
              Try It Live
            </span>
            <TextField type="code" className="font-medium truncate">
              {title}
            </TextField>
            {subtitle && (
              <TextField type="small" className="hidden sm:inline truncate">
                · {subtitle}
              </TextField>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            {!collapsed && (
              <button
                type="button"
                data-lld-fullscreen-btn
                onClick={openFullscreen}
                className={buttonVariants({
                  variant: 'primary',
                  size: 'xs',
                  className: 'md:hidden',
                })}
                aria-label="Open interactive demo in fullscreen or rotated landscape mode"
              >
                <Maximize2 size={12} />
                <span>Fullscreen / Rotate</span>
              </button>
            )}

            {shareUrl && (
              <button
                type="button"
                data-lld-share-btn
                onClick={handleCopyShareUrl}
                className={buttonVariants({
                  variant: copied ? 'tonal' : 'tertiary',
                  size: 'xs',
                })}
                aria-label={`Copy shareable link ${shareUrl}`}
                title={copied ? 'Copied!' : `Copy link: ${shareUrl}`}
              >
                {copied ? <Check size={12} /> : <Share2 size={12} />}
                <span>{copied ? 'Copied' : 'Share'}</span>
              </button>
            )}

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
            <div ref={inlineSlotRef} className="bg-[var(--bg-canvas)] p-3 sm:p-6">
              <div ref={movableRef} className="w-full">
                {children}
              </div>
            </div>

            {/* Terse Outcome Strip */}
            {status && (
              <div
                role="status"
                aria-live="polite"
                className={panelVariants({
                  variant: STATUS_PANEL_VARIANT[status.tone],
                  className: 'px-3.5 sm:px-4 py-2 border-x-0 border-b-0 shadow-none font-mono text-xs flex items-start sm:items-center gap-2',
                })}
              >
                <Terminal size={13} className="shrink-0 mt-0.5 sm:mt-0 opacity-80" />
                <span className="font-medium break-words sm:truncate">{status.message}</span>
              </div>
            )}
          </>
        )}
      </section>

      {/* Mobile Fullscreen / Rotated Landscape Dialog */}
      <dialog
        ref={dialogRef}
        data-lld-fullscreen-dialog
        aria-label={`${title} fullscreen mode`}
        className="fixed inset-0 w-screen h-dvh max-w-none max-h-none m-0 p-0 bg-[var(--bg-canvas)] text-[var(--ink-primary)] border-0 rounded-none overflow-hidden"
      >
        <div
          data-lld-fullscreen-stage
          data-rotated={isRotated ? 'true' : 'false'}
          className={
            isRotated
              ? 'fixed top-1/2 left-1/2 w-[100dvh] h-[100dvw] -translate-x-1/2 -translate-y-1/2 rotate-90 flex flex-col bg-[var(--bg-canvas)]'
              : 'w-full h-dvh flex flex-col bg-[var(--bg-canvas)]'
          }
        >
          {/* Compact Fullscreen Chrome */}
          <div className="px-3 py-2 bg-[var(--bg-surface-alt)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className={badgeVariants({ variant: 'secondary', size: 'xs' })}>
                {isRotated ? 'Landscape 90°' : 'Fullscreen'}
              </span>
              <TextField type="code" className="font-medium truncate text-xs">
                {title}
              </TextField>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-lld-rotate-btn
                onClick={() => setIsRotated((r) => !r)}
                className={buttonVariants({
                  variant: isRotated ? 'primary' : 'tertiary',
                  size: 'xs',
                })}
                aria-pressed={isRotated}
                aria-label="Toggle 90 degree landscape rotation"
              >
                <RotateCw size={12} />
                <span>{isRotated ? 'Portrait' : 'Rotate 90°'}</span>
              </button>

              {onReset && (
                <button
                  type="button"
                  onClick={onReset}
                  className={buttonVariants({ variant: 'tertiary', size: 'xs' })}
                  aria-label="Reset interactive demo"
                >
                  <RotateCcw size={12} />
                  <span>Reset</span>
                </button>
              )}

              <button
                type="button"
                data-lld-close-btn
                autoFocus
                onClick={closeFullscreen}
                className={buttonVariants({ variant: 'default', size: 'xs' })}
                aria-label="Exit fullscreen mode"
              >
                <X size={13} />
                <span>Close</span>
              </button>
            </div>
          </div>

          {/* Scrollable Interactive Stage */}
          <div
            ref={fullscreenStageRef}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 sm:p-4 overscroll-contain bg-[var(--bg-canvas)]"
          />

          {status && (
            <div
              role="status"
              aria-live="polite"
              className={panelVariants({
                variant: STATUS_PANEL_VARIANT[status.tone],
                className: 'px-3 py-1.5 border-x-0 border-b-0 shadow-none font-mono text-[11px] flex items-center gap-2 shrink-0',
              })}
            >
              <Terminal size={12} className="shrink-0 opacity-80" />
              <span className="truncate font-medium">{status.message}</span>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
