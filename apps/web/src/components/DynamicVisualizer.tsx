import React from 'react';
import { visualizerRegistry, hasVisualizer } from '../labs/registry';
import { url } from '../utils/url';
import { Card, TextField, buttonVariants } from '@repo/ui';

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
          <TextField type="heading" size="sm" as="h2" className="mb-2">
            Simulation In Development
          </TextField>
          <TextField type="small" as="p" className="mb-4">
            Interactive simulation component not found for slug{' '}
            <code className="bg-[var(--bg-surface-muted)] px-1 py-0.5 border border-[var(--border-muted)] font-bold text-[var(--ink-primary)]">
              {slug}
            </code>
            .
          </TextField>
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
