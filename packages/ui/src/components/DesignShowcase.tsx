import * as React from "react";
import { Button } from "./ui/Button";
import { Badge } from "./ui/Badge";
import { Card } from "./ui/Card";
import { Panel } from "./ui/Panel";
import { Input } from "./ui/Input";
import { colors, darkColors } from "../tokens";

export function DesignShowcase() {
  const [clickedButton, setClickedButton] = React.useState<string | null>(null);

  const handleButtonClick = (name: string) => {
    setClickedButton(name);
    setTimeout(() => setClickedButton(null), 1500);
  };

  const lightSwatches = [
    { name: "Primary", hex: colors.primary.bg, desc: "Launch App / CTAs" },
    { name: "Secondary", hex: colors.secondary.bg, desc: "Read Docs / Docs" },
    { name: "Accent Amber", hex: colors.accent.amber, desc: "Navbar CTA" },
    { name: "Paper Surface", hex: colors.surface, desc: "Light Cards" },
    { name: "Dark Pitch", hex: colors.ink, desc: "Borders / Ink" },
    { name: "Canvas", hex: colors.background, desc: "Warm Grid Base" },
  ];

  const darkSwatches = [
    { name: "Obsidian Canvas", hex: darkColors.background, desc: "Dark Grid Base" },
    { name: "Card Surface", hex: darkColors.surface, desc: "Stone 900 Surface" },
    { name: "Surface Muted", hex: darkColors.surfaceMuted, desc: "Stone 800 Inset" },
    { name: "Paper Ink", hex: darkColors.ink, desc: "Primary Text" },
    { name: "Dark Border", hex: darkColors.border, desc: "Stone 700 Outline" },
    { name: "Black Shadow", hex: darkColors.shadow, desc: "Brutalist Depth" },
  ];

  return (
    <div className="w-full max-w-6xl mx-auto space-y-16 pb-20">
      {/* Header Banner */}
      <Card variant="default" className="p-8 sm:p-12">
        <div className="flex items-center gap-2 font-mono text-xs font-bold text-orange-600 dark:text-orange-500 uppercase tracking-widest mb-3">
          <span>DESIGN SYSTEM</span>
          <span>•</span>
          <span>SINGLE SOURCE OF TRUTH</span>
        </div>
        <h1 className="font-silkscreen not-italic text-3xl sm:text-5xl text-[var(--ink-primary)] mb-4 leading-tight">
          Paper Brutalist Standards
        </h1>
        <p className="text-[var(--ink-muted)] font-sans text-base sm:text-lg max-w-3xl leading-relaxed">
          This living style guide defines the universal tokens, button variants, card geometry, and typography
          used across the portfolio, blog, and all distributed systems visualizers in both Light and Dark modes.
        </p>
      </Card>

      {/* 1. Color Palette Tokens */}
      <section className="space-y-6">
        <div className="border-b-3 border-stone-900 dark:border-stone-800 pb-3">
          <h2 className="font-silkscreen not-italic text-2xl text-[var(--ink-primary)]">
            01. Brand Color Palette (Light &amp; Dark)
          </h2>
          <p className="text-[var(--ink-muted)] font-sans text-sm mt-1">
            Managed centrally in <code>packages/ui/src/tokens.ts</code> &amp; <code>tokens.css</code>
          </p>
        </div>

        {/* Light Theme Tokens */}
        <div>
          <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)] mb-3">
            Light Mode Tokens
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {lightSwatches.map((swatch) => (
              <Panel key={swatch.name} variant="default" className="p-4">
                <div
                  className="h-16 w-full border-2 border-stone-900 dark:border-stone-700 mb-3"
                  style={{ backgroundColor: swatch.hex }}
                />
                <h4 className="font-mono font-bold text-xs text-[var(--ink-primary)] uppercase">
                  {swatch.name}
                </h4>
                <p className="font-mono text-[11px] text-[var(--ink-muted)] uppercase">{swatch.hex}</p>
                <p className="font-sans text-xs text-[var(--ink-secondary)] mt-1">{swatch.desc}</p>
              </Panel>
            ))}
          </div>
        </div>

        {/* Dark Theme Tokens Specimen */}
        <div className="pt-4">
          <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)] mb-3">
            Dark Mode Tokens (Dark Blueprint / Obsidian Paper)
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {darkSwatches.map((swatch) => (
              <Panel key={swatch.name} variant="default" className="p-4">
                <div
                  className="h-16 w-full border-2 border-stone-900 dark:border-stone-700 mb-3"
                  style={{ backgroundColor: swatch.hex }}
                />
                <h4 className="font-mono font-bold text-xs text-[var(--ink-primary)] uppercase">
                  {swatch.name}
                </h4>
                <p className="font-mono text-[11px] text-[var(--ink-muted)] uppercase">{swatch.hex}</p>
                <p className="font-sans text-xs text-[var(--ink-secondary)] mt-1">{swatch.desc}</p>
              </Panel>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Button Component Matrix */}
      <section className="space-y-6">
        <div className="border-b-3 border-stone-900 dark:border-stone-800 pb-3 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-silkscreen not-italic text-2xl text-[var(--ink-primary)]">
              02. Button &amp; Input Matrix
            </h2>
            <p className="text-[var(--ink-muted)] font-sans text-sm mt-1">
              Test hover lift, active press states, inputs, and contrast across all variants.
            </p>
          </div>
          {clickedButton && (
            <Badge variant="success" className="animate-pulse">
              Clicked: {clickedButton}
            </Badge>
          )}
        </div>

        <Card variant="default" className="p-6 sm:p-8 space-y-6">
          <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            Variants (Default Size)
          </h3>
          <div className="flex flex-wrap items-center gap-4">
            <Button variant="primary" onClick={() => handleButtonClick("Primary")}>
              Launch App (Primary)
            </Button>
            <Button variant="secondary" onClick={() => handleButtonClick("Secondary")}>
              Read Docs (Secondary)
            </Button>
            <Button variant="tertiary" onClick={() => handleButtonClick("Tertiary / Default")}>
              Tertiary / Default
            </Button>
            <Button variant="dark" onClick={() => handleButtonClick("Dark")}>
              Dark Variant
            </Button>
            <Button variant="accent" onClick={() => handleButtonClick("Accent")}>
              Accent Amber
            </Button>
            <Button variant="danger" onClick={() => handleButtonClick("Danger")}>
              Danger / Stop
            </Button>
            <Button variant="outline" onClick={() => handleButtonClick("Outline")}>
              Outline
            </Button>
          </div>

          <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)] pt-6 border-t border-[var(--border-subtle)]">
            Sizes (Small &rarr; Default &rarr; Large) &amp; Form Input
          </h3>
          <div className="flex flex-wrap items-center gap-4">
            <Button size="sm" variant="secondary" onClick={() => handleButtonClick("Small")}>
              Small Button (sm)
            </Button>
            <Button size="default" variant="primary" onClick={() => handleButtonClick("Default")}>
              Default Button (default)
            </Button>
            <Button size="lg" variant="dark" onClick={() => handleButtonClick("Large")}>
              Large Hero Action (lg)
            </Button>
          </div>
          <div className="max-w-sm pt-2">
            <Input inputSize="sm" placeholder="Dark-mode aware centralized Input..." />
          </div>
        </Card>
      </section>

      {/* 3. Badge & Tag Matrix */}
      <section className="space-y-6">
        <div className="border-b-3 border-stone-900 dark:border-stone-800 pb-3">
          <h2 className="font-silkscreen not-italic text-2xl text-[var(--ink-primary)]">
            03. Badges &amp; Tag System
          </h2>
          <p className="text-[var(--ink-muted)] font-sans text-sm mt-1">
            Sharp Paper Brutalist label tags with solid drop shadows.
          </p>
        </div>

        <Card variant="default" className="p-6 sm:p-8 flex flex-wrap gap-4">
          <Badge variant="primary">Primary Tag</Badge>
          <Badge variant="secondary">Secondary Tag</Badge>
          <Badge variant="accent">Accent Tag</Badge>
          <Badge variant="dark">Dark Tag</Badge>
          <Badge variant="outline">Outline Tag</Badge>
          <Badge variant="success">Active / Success</Badge>
          <Badge variant="warning">Consensus / Warning</Badge>
          <Badge variant="destructive">Dead / Danger</Badge>
        </Card>
      </section>

      {/* 4. Typography Specimen */}
      <section className="space-y-6">
        <div className="border-b-3 border-stone-900 dark:border-stone-800 pb-3">
          <h2 className="font-silkscreen not-italic text-2xl text-[var(--ink-primary)]">
            04. Typography Hierarchy
          </h2>
          <p className="text-[var(--ink-muted)] font-sans text-sm mt-1">
            Strict non-italic rules: Silkscreen display headers, Inter body copy, and Monospace technical specs.
          </p>
        </div>

        <Card variant="default" className="p-6 sm:p-8 space-y-6">
          <div className="pb-4 border-b border-[var(--border-subtle)]">
            <span className="font-mono text-[11px] text-[var(--ink-muted)] uppercase">
              Display Header (Silkscreen, 400, not-italic)
            </span>
            <h3 className="font-silkscreen not-italic text-2xl sm:text-3xl text-[var(--ink-primary)] mt-1">
              DISTRIBUTED SYSTEMS LABS
            </h3>
          </div>

          <div className="pb-4 border-b border-[var(--border-subtle)]">
            <span className="font-mono text-[11px] text-[var(--ink-muted)] uppercase">
              Card Title (Sans-Serif, Black 900)
            </span>
            <h4 className="font-sans font-black text-2xl text-[var(--ink-primary)] mt-1">
              Raft Leader Election &amp; Consensus State Machine
            </h4>
          </div>

          <div className="pb-4 border-b border-[var(--border-subtle)]">
            <span className="font-mono text-[11px] text-[var(--ink-muted)] uppercase">
              Body Prose (Inter, Regular 400)
            </span>
            <p className="font-sans text-[var(--ink-secondary)] text-base leading-relaxed mt-1">
              Step inside the algorithms. Test node additions, trigger network partitions, inject false positives,
              and watch distributed systems reach consensus in real time with zero hand-waving.
            </p>
          </div>

          <div>
            <span className="font-mono text-[11px] text-[var(--ink-muted)] uppercase">
              Technical Monospace (JetBrains Mono / Space Mono)
            </span>
            <p className="font-mono text-xs font-bold text-[var(--ink-primary)] mt-1">
              RPC_REQUEST_VOTE [term=4, candidateId=Node-2, lastLogIndex=12] &rarr; GRANTED
            </p>
          </div>
        </Card>
      </section>

      {/* 5. Card Geometry & Elevation */}
      <section className="space-y-6">
        <div className="border-b-3 border-stone-900 dark:border-stone-800 pb-3">
          <h2 className="font-silkscreen not-italic text-2xl text-[var(--ink-primary)]">
            05. Card Geometry &amp; Elevation
          </h2>
          <p className="text-[var(--ink-muted)] font-sans text-sm mt-1">
            Always <code>rounded-none</code>, solid borders, and hard offset drop shadows via <code>Card</code> &amp; <code>Panel</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <Card variant="interactive" className="p-6 sm:p-7">
            <div>
              <div className="flex items-center justify-between mb-4">
                <Badge variant="primary">Interactive Simulation</Badge>
                <span className="font-mono text-xs text-[var(--ink-muted)]">Hover Me ↗</span>
              </div>
              <h3 className="font-sans font-black text-2xl text-[var(--ink-primary)] mb-3">
                Interactive Card Variant
              </h3>
              <p className="text-[var(--ink-secondary)] text-sm leading-relaxed mb-6 font-sans">
                Features dynamic translation and shadow expansion on hover. Used across all portfolio cards.
              </p>
            </div>
            <div className="pt-4 border-t-2 border-[var(--border-subtle)] flex gap-3">
              <Button variant="primary">Launch App</Button>
              <Button variant="secondary">Read Docs</Button>
            </div>
          </Card>

          <Panel variant="default" className="p-6 sm:p-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <Badge variant="dark">Static Panel</Badge>
                <span className="font-mono text-xs text-[var(--ink-muted)]">Fixed Elevation</span>
              </div>
              <h3 className="font-sans font-black text-2xl text-[var(--ink-primary)] mb-3">
                Static Container / Panel
              </h3>
              <p className="text-[var(--ink-secondary)] text-sm leading-relaxed mb-6 font-sans">
                Stable container built from <code>@repo/ui</code> Panel variants. Used for simulation sidebars and dashboard widgets.
              </p>
            </div>
            <div className="pt-4 border-t-2 border-[var(--border-subtle)] flex gap-3">
              <Button variant="tertiary">Action A</Button>
              <Button variant="dark">Action B</Button>
            </div>
          </Panel>
        </div>
      </section>

      {/* 6. AI Agent Quick Reference */}
      <Panel variant="callout" className="p-6 sm:p-8 border-3">
        <h3 className="font-silkscreen not-italic text-xl text-[var(--ink-primary)] mb-2">
          🤖 Rules for AI Agents &amp; Pair Programmers
        </h3>
        <ul className="list-disc list-inside space-y-2 text-[var(--ink-secondary)] font-sans text-sm mt-3">
          <li><strong>Never hardcode colors or button classes:</strong> Import <code>buttonVariants</code>, <code>Button</code>, <code>Card</code>, <code>Panel</code>, <code>Badge</code>, and <code>Input</code> from <code>@repo/ui</code>.</li>
          <li><strong>To update tokens:</strong> Modify <code>packages/ui/src/tokens.css</code> &amp; <code>tokens.ts</code>. All components and visualizers inherit from them.</li>
          <li><strong>Preview Live:</strong> Visit <code>http://localhost:4321/design</code> to verify changes across the whole system.</li>
        </ul>
      </Panel>
    </div>
  );
}
