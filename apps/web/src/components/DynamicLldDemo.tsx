import { Component, Suspense, useState, type ReactNode } from 'react';
import { lldDemoRegistry } from '../lld-demos/registry';
import LldDemoShell, { type LldDemoStatus } from './LldDemoShell';
import { buttonVariants } from '@repo/ui';

interface DynamicLldDemoProps {
  slug: string;
  title?: string;
  subtitle?: string;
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

export default function DynamicLldDemo({ slug, title, subtitle }: DynamicLldDemoProps) {
  const DemoComponent = lldDemoRegistry[slug];
  const [resetKey, setResetKey] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [status, setStatus] = useState<LldDemoStatus | null>(null);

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
      status={status}
      collapsed={collapsed}
      onToggleCollapse={() => setCollapsed((prev) => !prev)}
      onReset={handleReset}
    >
      <DemoErrorBoundary onRetry={handleReset}>
        <Suspense
          fallback={
            <div className="min-h-[260px] flex items-center justify-center font-mono text-xs text-stone-500 dark:text-stone-400">
              Loading interactive playground...
            </div>
          }
        >
          <DemoComponent key={resetKey} onStatus={setStatus} />
        </Suspense>
      </DemoErrorBoundary>
    </LldDemoShell>
  );
}
