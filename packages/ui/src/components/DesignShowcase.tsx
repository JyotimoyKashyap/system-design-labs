import * as React from "react";
import { Button } from "./ui/Button";
import { Badge } from "./ui/Badge";
import { Card } from "./ui/Card";
import { Panel } from "./ui/Panel";
import { Input } from "./ui/Input";
import { Callout } from "./ui/Callout";
import { SegmentedControl } from "./ui/SegmentedControl";
import { MetricPanel } from "./ui/MetricPanel";
import { TextField } from "./ui/TextField";
import { colors, darkColors } from "../tokens";

export function DesignShowcase() {
  const [clickedButton, setClickedButton] = React.useState<string | null>(null);
  const [segmentValue, setSegmentValue] = React.useState<"light" | "graphite" | "specs">("light");

  const handleButtonClick = (name: string) => {
    setClickedButton(name);
    setTimeout(() => setClickedButton(null), 1500);
  };

  const lightSwatches = [
    { name: "Warm Paper", hex: colors.background, desc: "Canvas Ground" },
    { name: "Pure Sheet", hex: colors.surface, desc: "Card Surface" },
    { name: "Surface Alt", hex: colors.surfaceAlt, desc: "Toolbars & Headers" },
    { name: "Code Well", hex: colors.code, desc: "Shiki Code Blocks" },
    { name: "Ink Primary", hex: colors.ink, desc: "Headings & CTAs" },
    { name: "Terracotta", hex: colors.accent.terracotta, desc: "Editorial Accent" },
  ];

  const darkSwatches = [
    { name: "Warm Graphite", hex: darkColors.background, desc: "Dark Canvas Base" },
    { name: "Elevated Surface", hex: darkColors.surface, desc: "Card & Spec Panels" },
    { name: "Graphite Alt", hex: darkColors.surfaceAlt, desc: "Muted Controls" },
    { name: "Dark Code", hex: darkColors.code, desc: "Code Block Ground" },
    { name: "Warm Ivory", hex: darkColors.ink, desc: "Primary Ink" },
    { name: "Ember Clay", hex: darkColors.accent.terracotta, desc: "Dark Mode Accent" },
  ];

  return (
    <div className="w-full space-y-16 pb-20">
      {/* Header Banner */}
      <header className="pb-8 border-b border-[var(--border-subtle)]">
        <TextField type="label" tone="accent" className="block mb-3">
          Design System &middot; Single Source of Truth
        </TextField>
        <TextField type="heading" size="hero" className="mb-4 leading-tight">
          Editorial Monograph Standards
        </TextField>
        <TextField type="subheading" className="max-w-3xl">
          Living style guide defining universal Warm Paper &amp; Warm Graphite tokens, 0px geometry, Ink Primary controls, and centralized TextField typography roles.
        </TextField>
      </header>

      {/* 1. Color Palette Tokens */}
      <section className="space-y-6">
        <div className="border-b border-[var(--border-subtle)] pb-3">
          <TextField type="heading" size="md">
            01. Color Palette (Warm Paper &amp; Warm Graphite)
          </TextField>
          <TextField type="body" size="sm" tone="muted" className="mt-1">
            Managed centrally in <code>packages/ui/src/tokens.css</code> &amp; <code>tokens.ts</code>
          </TextField>
        </div>

        <div>
          <TextField type="label" as="h3" className="mb-3 block">
            Light Mode Tokens (Warm Paper)
          </TextField>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {lightSwatches.map((swatch) => (
              <Panel key={swatch.name} variant="default" className="p-3.5">
                <div
                  className="h-14 w-full border border-[var(--border-subtle)] mb-3"
                  style={{ backgroundColor: swatch.hex }}
                />
                <TextField type="label" tone="primary" as="h4" className="block">
                  {swatch.name}
                </TextField>
                <TextField type="small" tone="muted" as="p" className="uppercase">
                  {swatch.hex}
                </TextField>
                <TextField type="small" tone="subtle" as="p" className="mt-1">
                  {swatch.desc}
                </TextField>
              </Panel>
            ))}
          </div>
        </div>

        <div className="pt-2">
          <TextField type="label" as="h3" className="mb-3 block">
            Dark Mode Tokens (Warm Graphite)
          </TextField>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {darkSwatches.map((swatch) => (
              <Panel key={swatch.name} variant="default" className="p-3.5">
                <div
                  className="h-14 w-full border border-[var(--border-subtle)] mb-3"
                  style={{ backgroundColor: swatch.hex }}
                />
                <TextField type="label" tone="primary" as="h4" className="block">
                  {swatch.name}
                </TextField>
                <TextField type="small" tone="muted" as="p" className="uppercase">
                  {swatch.hex}
                </TextField>
                <TextField type="small" tone="subtle" as="p" className="mt-1">
                  {swatch.desc}
                </TextField>
              </Panel>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Button, Segmented Control & Metric Primitives */}
      <section className="space-y-6">
        <div className="border-b border-[var(--border-subtle)] pb-3 flex flex-wrap items-center justify-between gap-4">
          <div>
            <TextField type="heading" size="md">
              02. Action Hierarchy &amp; Controls
            </TextField>
            <TextField type="body" size="sm" tone="muted" className="mt-1">
              Ink Primary for execution, Tonal Surface for secondary actions, Quiet Outline for utilities.
            </TextField>
          </div>
          {clickedButton && <Badge variant="success">Triggered: {clickedButton}</Badge>}
        </div>

        <Card variant="default" className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" onClick={() => handleButtonClick("Ink Primary")}>
              Ink Primary
            </Button>
            <Button variant="tonal" onClick={() => handleButtonClick("Soft Clay Tonal")}>
              Soft Clay Tonal
            </Button>
            <Button variant="secondary" onClick={() => handleButtonClick("Secondary")}>
              Secondary Surface
            </Button>
            <Button variant="outline" onClick={() => handleButtonClick("Outline")}>
              Quiet Outline
            </Button>
            <Button variant="accent" onClick={() => handleButtonClick("Accent")}>
              Editorial Accent
            </Button>
            <Button variant="danger" onClick={() => handleButtonClick("Danger")}>
              Stop / Danger
            </Button>
          </div>

          <div className="pt-5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-4">
            <SegmentedControl
              label="Mode"
              options={[
                { id: "light", label: "Warm Paper" },
                { id: "graphite", label: "Warm Graphite" },
                { id: "specs", label: "Specs" },
              ]}
              value={segmentValue}
              onChange={setSegmentValue}
            />
            <div className="w-full sm:w-72">
              <Input inputSize="sm" placeholder="Monograph input field..." />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <MetricPanel label="Corner Radius" value="0px" hint="Strict architectural edge" />
            <MetricPanel label="Dark Surface" value="#232321" hint="Warm Graphite canvas" accent />
            <MetricPanel label="Border Rule" value="1px" hint="--border-subtle hairline" />
          </div>
        </Card>
      </section>

      {/* 3. Typography Specimen (TextField Roles) */}
      <section className="space-y-6">
        <div className="border-b border-[var(--border-subtle)] pb-3">
          <TextField type="heading" size="md">
            03. Centralized TextField Roles
          </TextField>
          <TextField type="body" size="sm" tone="muted" className="mt-1">
            Six canonical typography roles managed centrally in <code>textVariants</code> &amp; <code>TextField</code>.
          </TextField>
        </div>

        <Card variant="default" className="p-6 sm:p-8 space-y-5">
          <div className="pb-4 border-b border-[var(--border-subtle)]">
            <TextField type="label" className="block mb-1">
              heading (Display Serif)
            </TextField>
            <TextField type="heading" as="h3">
              Distributed Systems Architecture &amp; Trade-Offs
            </TextField>
          </div>

          <div className="pb-4 border-b border-[var(--border-subtle)]">
            <TextField type="label" className="block mb-1">
              subheading (Deck / UI Headline)
            </TextField>
            <TextField type="subheading">
              Interactive state machines paired with first-principles engineering walkthroughs.
            </TextField>
          </div>

          <div className="pb-4 border-b border-[var(--border-subtle)]">
            <TextField type="label" className="block mb-1">
              body (Prose Copy)
            </TextField>
            <TextField type="body" className="max-w-3xl">
              Step inside the algorithms. Watch partitions heal, caches evict, and sliding-window rate limiters replenish tokens smoothly with zero distracting chrome.
            </TextField>
          </div>

          <div className="pb-4 border-b border-[var(--border-subtle)] flex flex-wrap gap-8">
            <div>
              <TextField type="label" className="block mb-1">
                label (Section Key / Eyebrow)
              </TextField>
              <TextField type="label" tone="accent">
                LOW-LEVEL DESIGN &middot; SPECIFICATION
              </TextField>
            </div>
            <div>
              <TextField type="label" className="block mb-1">
                small (Dense Metadata)
              </TextField>
              <TextField type="small">
                Updated Dec 2026 &middot; 8 min read
              </TextField>
            </div>
          </div>

          <div>
            <TextField type="label" className="block mb-1">
              code (Monospace Telemetry)
            </TextField>
            <TextField type="code" as="p">
              RPC_REQUEST_VOTE [term=04, candidate=node-2, lastLogIndex=12] &rarr; GRANTED
            </TextField>
          </div>
        </Card>
      </section>

      {/* 4. Engineering Rules Callout */}
      <Callout tone="note" eyebrow="Single Source of Truth">
        <ul className="list-disc list-inside space-y-1.5 text-[var(--ink-secondary)] font-sans text-sm">
          <li>
            <strong>Always use @repo/ui primitives:</strong> Import <code>TextField</code>, <code>textVariants</code>, <code>Button</code>, <code>Card</code>, <code>Panel</code>, <code>Callout</code>, <code>SegmentedControl</code>, and <code>MetricPanel</code>.
          </li>
          <li>
            <strong>One-place font switching:</strong> Updating <code>--font-display</code>, <code>--font-sans</code>, <code>--font-mono</code>, or <code>textVariants</code> updates every page across the monorepo.
          </li>
        </ul>
      </Callout>
    </div>
  );
}
