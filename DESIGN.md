# System Design Labs — Editorial Monograph Design System

All web pages, documentation templates (`EditorialLayout` & `SpecLayout`), interactive visualizers, and LLD mini-labs inside this monorepo follow the **Editorial Monograph** design system.

---

## Single Source of Truth

All design tokens, component variants, and CSS custom properties are centralized in `@repo/ui`:
- **Runtime CSS Tokens**: [`packages/ui/src/tokens.css`](./packages/ui/src/tokens.css) (`:root` + `html.dark`)
- **TypeScript Tokens & Mermaid Helper**: [`packages/ui/src/tokens.ts`](./packages/ui/src/tokens.ts)
- **Component Variants & Primitives**: [`packages/ui/src/variants.ts`](./packages/ui/src/variants.ts) & [`packages/ui/src/components/ui/`](./packages/ui/src/components/ui)
- **Living Style Guide**: [`apps/web/src/pages/design.astro`](./apps/web/src/pages/design.astro) (`/design`)

---

## Color Palette

### Light Mode — Warm Paper
| Token | CSS Variable | Value | Purpose |
|---|---|---|---|
| Canvas | `--bg-canvas` | `#FAF9F5` | Open reading canvas & page background |
| Surface | `--bg-surface` | `#FFFFFF` | Catalog cards, metadata matrices, panels |
| Alt Surface | `--bg-surface-alt` | `#F2F0E8` | Toolbars, table headers, secondary controls |
| Code Well | `--bg-code` | `#F4F2EA` | Shiki code blocks & inline `<code>` |
| Ink Primary | `--ink-primary` | `#181817` | Headlines, body contrast, Ink Primary CTAs |
| Ink Muted | `--ink-muted` | `#5E5D58` | Eyebrows, metadata, inactive outline links |
| Hairline Rule | `--border-subtle` | `#DCD9CE` | Crisp `1px` architectural borders |
| Accent | `--accent` | `#C2593F` | Warm terracotta eyebrow, active TOC bar |
| Accent Soft | `--accent-soft` | `#F3EAE5` | Tonal badge & callout fills |

### Dark Mode — Warm Graphite
| Token | CSS Variable | Value | Purpose |
|---|---|---|---|
| Canvas | `--bg-canvas` | `#232321` | Warm charcoal-graphite canvas |
| Surface | `--bg-surface` | `#2B2B28` | Cards, metadata tables, simulation panels |
| Alt Surface | `--bg-surface-alt` | `#333330` | Toolbars & secondary controls |
| Code Well | `--bg-code` | `#1B1B19` | Recessed Shiki `github-dark-dimmed` code wells |
| Ink Primary | `--ink-primary` | `#F2F1EC` | Warm ivory text & inverted primary buttons |
| Ink Muted | `--ink-muted` | `#ABA9A0` | Muted metadata & inactive outline items |
| Hairline Rule | `--border-subtle` | `#44443F` | Crisp `1px` dark dividers |
| Accent | `--accent` | `#E07D5C` | Luminous clay editorial accent |

---

## Geometry & Elevation

- **Strict `0px` Corners (`rounded-none`)**: All cards, buttons, badges, code wells, inputs, and panels enforce `0px` border radius.
- **`1px` Structural Hairlines**: Replace heavy offset drop shadows and `3px` outlines with clean `1px solid var(--border-subtle)` and `var(--border-strong)` hover states.
- **Unboxed Long-Form Templates**:
  - `EditorialLayout.astro` (`/learning/[slug]`, `/notes/[slug]`): Open-canvas prose (`65ch`) paired with a sticky clickable `Contents` rail.
  - `SpecLayout.astro` (`/lld/[slug]`, `/labs/[slug]/docs`): Masthead + metadata matrix + sticky clickable `Spec Outline`, with strict isolation (no `Full Lab` link on LLD pages).

---

## Typography Hierarchy (Centralized `TextField` / `textVariants`)

All display, editorial, UI, label, metadata, and code typography roles are managed centrally in `packages/ui/src/variants.ts` (`textVariants`) and `packages/ui/src/components/ui/TextField.tsx` / `apps/web/src/components/TextField.astro` (`<TextField type="..." />`):

| Role (`type`) | Font Family Token | Default Usage |
|---|---|---|
| `heading` | `--font-display` (`Newsreader`) | Page hero titles (`size="hero"`), section headings (`size="lg"`), card titles (`size="md"`) |
| `subheading` | `--font-sans` (`Instrument Sans`) | Masthead decks & secondary headings |
| `body` | `--font-sans` (`Instrument Sans`) | Prose paragraphs & card descriptions |
| `label` | `--font-mono` (`JetBrains Mono`) | Eyebrows, uppercase section keys, field labels |
| `small` | `--font-mono` (`JetBrains Mono`) | Dense timestamps, read time, hints |
| `code` | `--font-mono` (`JetBrains Mono`) | Inline identifiers & telemetry readouts |

Changing a font family in `packages/ui/src/tokens.css` or adjusting a scale inside `textVariants` updates every page, layout, mini-lab, and visualizer at once.

---

## Automated Enforcement Tests

Verify tokens, variants, `0px` corners, Mermaid/Shiki wiring, metadata, and content isolation with:
```bash
npm test
```
