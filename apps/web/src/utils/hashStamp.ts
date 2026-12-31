/**
 * Deterministic FNV-1a 32-bit slug hash utilities for catalog cards (Specs & Labs).
 * Zero dependencies; single source of truth for the 4x4 asymmetric matrix stamp
 * and matching border/halo hue.
 */
const STAMP_HUES = [
  'var(--brand-blue)',
  'var(--brand-emerald)',
  'var(--accent)',
  'var(--brand-purple)',
] as const;

export function hashSlug(slug: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function getStampHue(slug: string): string {
  const h = hashSlug(slug);
  return STAMP_HUES[h % STAMP_HUES.length];
}

export interface StampMatrixCell {
  x: string;
  y: string;
  size: string;
  active: boolean;
}

/**
 * Generates an asymmetric 4x4 cell matrix from the slug hash.
 * Guarantees at least 4 active cells so no stamp ever looks blank.
 */
export function buildStampMatrix(slug: string): { cells: StampMatrixCell[]; hue: string } {
  const h = hashSlug(slug);
  const hue = STAMP_HUES[h % STAMP_HUES.length];
  const n = 4;
  const activeSet = new Set<string>();

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const bitIdx = (r * 2 + c + c) % 32;
      if (((h >>> bitIdx) & 1) === 1) {
        activeSet.add(`${r},${c}`);
      }
    }
  }

  if (activeSet.size < 4) {
    activeSet.add('0,0');
    activeSet.add(`0,${n - 1}`);
    activeSet.add(`${n - 1},0`);
    activeSet.add(`${n - 1},${n - 1}`);
  }

  const step = 100 / n;
  const gap = 7;
  const size = (step - gap).toFixed(2);
  const cells: StampMatrixCell[] = [];

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      cells.push({
        x: (c * step + gap / 2).toFixed(2),
        y: (r * step + gap / 2).toFixed(2),
        size,
        active: activeSet.has(`${r},${c}`),
      });
    }
  }

  return { cells, hue };
}
