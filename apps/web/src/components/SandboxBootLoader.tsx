import { useEffect, useMemo, useState } from 'react';

interface SandboxBootLoaderProps {
  slug: string;
  bootDurationMs?: number;
  animateBoot?: boolean;
}

interface WaveNode {
  x: number;
  y: number;
  startT: number;
  endT: number;
  radius: number;
  polarity: 1 | -1;
  amplitude: number;
}

const GRID_W = 800;
const GRID_H = 380;
const GRID_STEP = 28;
const SAMPLE_STEP = 18;

const BOOT_TEXT = 'Loading sandbox...';

const FALLBACK_NODES: WaveNode[] = [
  { x: 220, y: 120, startT: 0.0, endT: 0.58, radius: 135, polarity: 1, amplitude: 20 },
  { x: 580, y: 245, startT: 0.22, endT: 0.80, radius: 145, polarity: -1, amplitude: 22 },
  { x: 390, y: 150, startT: 0.45, endT: 0.99, radius: 140, polarity: 1, amplitude: 19 },
];

function generateRandomWaveNodes(): WaveNode[] {
  const nodes: WaveNode[] = [];
  const windows: Array<[number, number]> = [
    [0.0, 0.56],
    [0.20, 0.78],
    [0.44, 0.99],
  ];

  for (let i = 0; i < windows.length; i++) {
    const [startT, endT] = windows[i];
    let x = 140 + Math.random() * (GRID_W - 280);
    let y = 78 + Math.random() * (GRID_H - 156);

    // Keep consecutive wave centers separated across different regions of the paper
    if (nodes.length > 0) {
      const prev = nodes[nodes.length - 1];
      for (let attempt = 0; attempt < 6; attempt++) {
        if (Math.hypot(x - prev.x, y - prev.y) >= 180) break;
        x = 140 + Math.random() * (GRID_W - 280);
        y = 78 + Math.random() * (GRID_H - 156);
      }
    }

    nodes.push({
      x,
      y,
      startT,
      endT,
      radius: 120 + Math.random() * 45,
      polarity: i % 2 === 0 ? (Math.random() > 0.4 ? 1 : -1) : -nodes[i - 1].polarity as 1 | -1,
      amplitude: 18 + Math.random() * 7,
    });
  }

  return nodes;
}

function warpPoint(px: number, py: number, progress: number, nodes: WaveNode[]): { x: number; y: number } {
  if (progress <= 0.001 || progress >= 0.999) {
    return { x: px, y: py };
  }

  let totalDx = 0;
  let totalDy = 0;

  for (const node of nodes) {
    if (progress <= node.startT || progress >= node.endT) continue;

    const u = (progress - node.startT) / (node.endT - node.startT);
    const bell = Math.sin(u * Math.PI);

    const dx = px - node.x;
    const dy = py - node.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.001) continue;

    const falloff = Math.exp(-(dist * dist) / (2 * node.radius * node.radius));
    const ripple = Math.sin(dist * 0.034 - u * Math.PI * 1.35) * 0.45 + node.polarity * 0.65;
    const disp = ripple * falloff * bell * node.amplitude;

    totalDx += (dx / dist) * disp;
    totalDy += (dy / dist) * disp;
  }

  // Keep outer perimeter pinned cleanly inside the 1px frame
  const edgePinX = Math.min(1, Math.min(px, GRID_W - px) / 56);
  const edgePinY = Math.min(1, Math.min(py, GRID_H - py) / 48);
  const pin = edgePinX * edgePinY;

  return {
    x: px + totalDx * pin,
    y: py + totalDy * pin,
  };
}

function buildWarpedMesh(progress: number, nodes: WaveNode[]): {
  minorPath: string;
  majorPath: string;
} {
  const minorSegments: string[] = [];
  const majorSegments: string[] = [];

  // Vertical grid lines
  let colIdx = 0;
  for (let x = GRID_STEP; x < GRID_W; x += GRID_STEP) {
    colIdx += 1;
    const pts: string[] = [];
    for (let y = 0; y <= GRID_H; y += SAMPLE_STEP) {
      const p = warpPoint(x, y, progress, nodes);
      pts.push(`${pts.length === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    }
    const last = warpPoint(x, GRID_H, progress, nodes);
    pts.push(`L${last.x.toFixed(1)},${last.y.toFixed(1)}`);
    const d = pts.join(' ');
    if (colIdx % 4 === 0) {
      majorSegments.push(d);
    } else {
      minorSegments.push(d);
    }
  }

  // Horizontal grid lines
  let rowIdx = 0;
  for (let y = GRID_STEP; y < GRID_H; y += GRID_STEP) {
    rowIdx += 1;
    const pts: string[] = [];
    for (let x = 0; x <= GRID_W; x += SAMPLE_STEP) {
      const p = warpPoint(x, y, progress, nodes);
      pts.push(`${pts.length === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    }
    const last = warpPoint(GRID_W, y, progress, nodes);
    pts.push(`L${last.x.toFixed(1)},${last.y.toFixed(1)}`);
    const d = pts.join(' ');
    if (rowIdx % 4 === 0) {
      majorSegments.push(d);
    } else {
      minorSegments.push(d);
    }
  }

  return {
    minorPath: minorSegments.join(' '),
    majorPath: majorSegments.join(' '),
  };
}

export default function SandboxBootLoader({
  slug,
  bootDurationMs = 3000,
  animateBoot = true,
}: SandboxBootLoaderProps) {
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [waveNodes, setWaveNodes] = useState<WaveNode[]>(FALLBACK_NODES);

  useEffect(() => {
    if (!animateBoot) return;

    setWaveNodes(generateRandomWaveNodes());
    setElapsedMs(0);
    const start = performance.now();
    let rafId: number | null = null;

    const tick = (now: number) => {
      const nextElapsed = Math.min(bootDurationMs, now - start);
      setElapsedMs(nextElapsed);
      if (nextElapsed < bootDurationMs) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [animateBoot, bootDurationMs]);

  const progress = animateBoot ? Math.min(1, Math.max(0, elapsedMs / bootDurationMs)) : 0;

  const { minorPath, majorPath } = useMemo(
    () => buildWarpedMesh(progress, waveNodes),
    [progress, waveNodes],
  );

  // Type calmly across ~2.1s of the 3s boot, starting on character 1 immediately on Frame 1
  const typedCount = animateBoot
    ? Math.min(BOOT_TEXT.length, 1 + Math.floor((elapsedMs / 2100) * (BOOT_TEXT.length - 1)))
    : 0;

  return (
    <div
      className="relative min-h-[380px] w-full overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-canvas)] select-none flex items-center justify-center"
      aria-busy="true"
      aria-label={`Loading ${slug} sandbox`}
    >
      {/* Space-time Graph Paper Wave Mesh */}
      <svg
        viewBox={`0 0 ${GRID_W} ${GRID_H}`}
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <path
          d={minorPath}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth={0.85}
          opacity={0.72}
        />
        <path
          d={majorPath}
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth={1}
          opacity={0.45}
        />
      </svg>

      {/* Soft paper vignette around text so monospace characters read cleanly without a box */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 260px 90px at 50% 50%, var(--bg-canvas) 0%, transparent 100%)',
        }}
      />

      {/* Minimal Bare Typewriter Prompt */}
      <div className="relative z-10 px-4 font-mono text-xs sm:text-sm tracking-[0.04em] text-[var(--ink-primary)] flex items-center">
        <span>{BOOT_TEXT.slice(0, typedCount)}</span>
        <span
          aria-hidden="true"
          className="inline-block w-[7px] h-[15px] ml-1 bg-[var(--accent)] animate-pulse"
        />
      </div>
    </div>
  );
}
