import React from 'react';
import { visualizerRegistry, hasVisualizer } from '../labs/registry';
import { url } from '../utils/url';
import { Card, buttonVariants } from '@repo/ui';

export { hasVisualizer };

interface DynamicVisualizerProps {
  slug: string;
}

export default function DynamicVisualizer({ slug }: DynamicVisualizerProps) {
  const Component = visualizerRegistry[slug];

  if (!Component) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
        <Card variant="default" className="max-w-md p-6">
          <span className="text-3xl mb-2 block">🧪</span>
          <h2 className="text-lg font-silkscreen not-italic font-bold text-[var(--ink-primary)] mb-2">
            Simulation In Development
          </h2>
          <p className="font-mono text-xs text-[var(--ink-muted)] mb-4">
            Interactive simulation component not found for slug{' '}
            <code className="bg-[var(--bg-surface-muted)] px-1 py-0.5 border border-[var(--border-muted)] font-bold text-[var(--ink-primary)]">
              {slug}
            </code>
            .
          </p>
          <a
            href={url(`/labs/${slug}/docs`)}
            className={buttonVariants({ variant: 'dark', size: 'sm' })}
          >
            <span>📖 Read Documentation</span>
          </a>
        </Card>
      </div>
    );
  }

  return <Component />;
}
