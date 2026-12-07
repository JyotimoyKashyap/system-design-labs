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
}

class DemoErrorBoundary extends Component<{ children: ReactNode; onRetry: () => void }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-6 text-center font-mono text-xs text-stone-700 dark:text-stone-300">
          <p className="mb-3">Interactive demo hit an unexpected state.</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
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
