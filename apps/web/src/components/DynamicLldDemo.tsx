import { Component, Suspense, useEffect, useState, type ReactNode } from 'react';
import { lldDemoRegistry } from '../lld-demos/registry';
import LldDemoShell, { type LldDemoStatus } from './LldDemoShell';
import SandboxBootLoader from './SandboxBootLoader';
import { buttonVariants } from '@repo/ui';

const BOOT_DURATION_MS = 3000;

interface DynamicLldDemoProps {
  slug: string;
  title?: string;
  subtitle?: string;
  shareUrl?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

class DemoErrorBoundary extends Component<{ children: ReactNode; onRetry: () => void }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, errorMessage: error?.message || 'Unknown error' };
  }

  componentDidCatch(error: Error) {
    console.error('[DynamicLldDemo] Demo render error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 text-center font-mono text-xs text-stone-700 dark:text-stone-300">
          <p className="mb-2 font-bold">Interactive demo hit an unexpected state.</p>
          {this.state.errorMessage && (
            <p className="mb-3 text-[11px] text-rose-600 dark:text-rose-400 break-all">
              {this.state.errorMessage}
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              if (this.state.errorMessage?.includes('dynamically imported module')) {
                window.location.reload();
                return;
              }
              this.setState({ hasError: false, errorMessage: null });
              this.props.onRetry();
            }}
            className={buttonVariants({ variant: 'primary', size: 'sm' })}
          >
            Reload Demo
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default function DynamicLldDemo({ slug, title, subtitle, shareUrl }: DynamicLldDemoProps) {
  const DemoComponent = lldDemoRegistry[slug];
  const [resetKey, setResetKey] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [status, setStatus] = useState<LldDemoStatus | null>(null);
  const [clientMounted, setClientMounted] = useState(false);
  const [preloadDemo, setPreloadDemo] = useState(false);
  const [bootComplete, setBootComplete] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    setClientMounted(true);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setReducedMotion(true);
      setPreloadDemo(true);
      setBootComplete(true);
      window.dispatchEvent(new CustomEvent('lld-demo:boot-complete'));
      return;
    }

    // Start preloading the lazy demo shortly after the boot wave begins cleanly
    const preloadTimer = window.setTimeout(() => {
      setPreloadDemo(true);
    }, 240);

    const bootTimer = window.setTimeout(() => {
      setBootComplete(true);
      window.dispatchEvent(new CustomEvent('lld-demo:boot-complete'));
    }, BOOT_DURATION_MS);

    return () => {
      window.clearTimeout(preloadTimer);
      window.clearTimeout(bootTimer);
    };
  }, [slug]);

  if (!DemoComponent) {
    return null;
  }

  const handleReset = () => {
    setResetKey((prev) => prev + 1);
    setStatus(null);
  };

  return (
    <LldDemoShell
      title={title}
      subtitle={subtitle}
      status={bootComplete ? status : null}
      collapsed={collapsed}
      onToggleCollapse={() => setCollapsed((prev) => !prev)}
      onReset={bootComplete ? handleReset : undefined}
      shareUrl={shareUrl}
    >
      <DemoErrorBoundary onRetry={handleReset}>
        <div className="relative">
          {!bootComplete && (
            <SandboxBootLoader
              slug={slug}
              bootDurationMs={BOOT_DURATION_MS}
              animateBoot={clientMounted}
            />
          )}

          {preloadDemo && (
            <Suspense
              fallback={
                bootComplete ? (
                  <SandboxBootLoader slug={slug} animateBoot={false} />
                ) : null
              }
            >
              <div
                key={resetKey}
                className={`transition-[opacity,transform] ease-out ${
                  reducedMotion ? 'duration-0' : 'duration-300'
                } ${
                  bootComplete
                    ? 'relative opacity-100 translate-y-0'
                    : 'opacity-0 translate-y-1.5 pointer-events-none absolute inset-0 overflow-hidden'
                }`}
                aria-hidden={!bootComplete}
              >
                <DemoComponent onStatus={bootComplete ? setStatus : undefined} />
              </div>
            </Suspense>
          )}
        </div>
      </DemoErrorBoundary>
    </LldDemoShell>
  );
}
