import type { SpotCategory } from './engine';

export const VIEWBOX_W = 880;
export const VIEWBOX_H = 404;

export const LANE_Y = 204;
export const SPAWN_X = -48;
export const QUEUE_X = 34;
export const ENTRY_STOP_X = 114;
export const ENTRY_BARRIER_X = 152;
export const EXIT_QUEUE_X = 678;
export const EXIT_STOP_X = 758;
export const EXIT_BARRIER_X = 796;
export const DEPART_X = 936;

export type BayRow = 'north' | 'south';

export interface BayGeometry {
  spotId: string;
  shortLabel: string;
  category: SpotCategory;
  row: BayRow;
  col: number;
  x: number;
  y: number;
  width: number;
  height: number;
  parkX: number;
  parkY: number;
  parkAngleDeg: number;
}

const COL_CENTERS = [248, 342, 436, 530, 624] as const;
const BAY_W = 84;
const BAY_H = 108;
const NORTH_TOP_Y = 42;
const SOUTH_TOP_Y = 258;

export const FLOORPLAN_BAYS: BayGeometry[] = [
  // North Row (facing North -90deg when head-in parked)
  {
    spotId: 'F0-B1',
    shortLabel: 'B1',
    category: 'TwoWheelerSpot',
    row: 'north',
    col: 0,
    x: COL_CENTERS[0] - BAY_W / 2,
    y: NORTH_TOP_Y,
    width: BAY_W,
    height: BAY_H,
    parkX: COL_CENTERS[0],
    parkY: NORTH_TOP_Y + 52,
    parkAngleDeg: -90,
  },
  {
    spotId: 'F0-B2',
    shortLabel: 'B2',
    category: 'TwoWheelerSpot',
    row: 'north',
    col: 1,
    x: COL_CENTERS[1] - BAY_W / 2,
    y: NORTH_TOP_Y,
    width: BAY_W,
    height: BAY_H,
    parkX: COL_CENTERS[1],
    parkY: NORTH_TOP_Y + 52,
    parkAngleDeg: -90,
  },
  {
    spotId: 'F0-S1',
    shortLabel: 'S1',
    category: 'StandardSpot',
    row: 'north',
    col: 2,
    x: COL_CENTERS[2] - BAY_W / 2,
    y: NORTH_TOP_Y,
    width: BAY_W,
    height: BAY_H,
    parkX: COL_CENTERS[2],
    parkY: NORTH_TOP_Y + 52,
    parkAngleDeg: -90,
  },
  {
    spotId: 'F0-S2',
    shortLabel: 'S2',
    category: 'StandardSpot',
    row: 'north',
    col: 3,
    x: COL_CENTERS[3] - BAY_W / 2,
    y: NORTH_TOP_Y,
    width: BAY_W,
    height: BAY_H,
    parkX: COL_CENTERS[3],
    parkY: NORTH_TOP_Y + 52,
    parkAngleDeg: -90,
  },
  {
    spotId: 'F0-E1',
    shortLabel: 'E1',
    category: 'EvChargingSpot',
    row: 'north',
    col: 4,
    x: COL_CENTERS[4] - BAY_W / 2,
    y: NORTH_TOP_Y,
    width: BAY_W,
    height: BAY_H,
    parkX: COL_CENTERS[4],
    parkY: NORTH_TOP_Y + 52,
    parkAngleDeg: -90,
  },

  // South Row (facing South +90deg when head-in parked)
  {
    spotId: 'F0-S3',
    shortLabel: 'S3',
    category: 'StandardSpot',
    row: 'south',
    col: 0,
    x: COL_CENTERS[0] - BAY_W / 2,
    y: SOUTH_TOP_Y,
    width: BAY_W,
    height: BAY_H,
    parkX: COL_CENTERS[0],
    parkY: SOUTH_TOP_Y + 56,
    parkAngleDeg: 90,
  },
  {
    spotId: 'F0-S4',
    shortLabel: 'S4',
    category: 'StandardSpot',
    row: 'south',
    col: 1,
    x: COL_CENTERS[1] - BAY_W / 2,
    y: SOUTH_TOP_Y,
    width: BAY_W,
    height: BAY_H,
    parkX: COL_CENTERS[1],
    parkY: SOUTH_TOP_Y + 56,
    parkAngleDeg: 90,
  },
  {
    spotId: 'F0-T1',
    shortLabel: 'T1',
    category: 'LargeTruckSpot',
    row: 'south',
    col: 2,
    x: COL_CENTERS[2] - BAY_W / 2,
    y: SOUTH_TOP_Y,
    width: BAY_W,
    height: BAY_H,
    parkX: COL_CENTERS[2],
    parkY: SOUTH_TOP_Y + 56,
    parkAngleDeg: 90,
  },
  {
    spotId: 'F0-T2',
    shortLabel: 'T2',
    category: 'LargeTruckSpot',
    row: 'south',
    col: 3,
    x: COL_CENTERS[3] - BAY_W / 2,
    y: SOUTH_TOP_Y,
    width: BAY_W,
    height: BAY_H,
    parkX: COL_CENTERS[3],
    parkY: SOUTH_TOP_Y + 56,
    parkAngleDeg: 90,
  },
  {
    spotId: 'F0-E2',
    shortLabel: 'E2',
    category: 'EvChargingSpot',
    row: 'south',
    col: 4,
    x: COL_CENTERS[4] - BAY_W / 2,
    y: SOUTH_TOP_Y,
    width: BAY_W,
    height: BAY_H,
    parkX: COL_CENTERS[4],
    parkY: SOUTH_TOP_Y + 56,
    parkAngleDeg: 90,
  },
];

export const BAY_BY_ID: Record<string, BayGeometry> = Object.fromEntries(
  FLOORPLAN_BAYS.map((bay) => [bay.spotId, bay]),
);

export interface PathSample {
  x: number;
  y: number;
  angleDeg: number;
  reverse: boolean;
  cumDist: number;
}

interface RawPoint {
  x: number;
  y: number;
  reverse: boolean;
}

function sampleQuadratic(
  p0: { x: number; y: number },
  ctrl: { x: number; y: number },
  p1: { x: number; y: number },
  steps: number,
  reverse: boolean,
): RawPoint[] {
  const out: RawPoint[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    out.push({
      x: mt * mt * p0.x + 2 * mt * t * ctrl.x + t * t * p1.x,
      y: mt * mt * p0.y + 2 * mt * t * ctrl.y + t * t * p1.y,
      reverse,
    });
  }
  return out;
}

function compilePolyline(raw: RawPoint[], fallbackAngleDeg: number): PathSample[] {
  if (raw.length === 0) return [];
  const samples: PathSample[] = [];
  let cumDist = 0;

  for (let i = 0; i < raw.length; i++) {
    const curr = raw[i];
    if (i > 0) {
      const prev = raw[i - 1];
      cumDist += Math.hypot(curr.x - prev.x, curr.y - prev.y);
    }

    let angleDeg = fallbackAngleDeg;
    const neighborNext = raw[i + 1];
    const neighborPrev = raw[i - 1];

    if (neighborNext && Math.hypot(neighborNext.x - curr.x, neighborNext.y - curr.y) > 0.01) {
      const rawRad = Math.atan2(neighborNext.y - curr.y, neighborNext.x - curr.x);
      angleDeg = (rawRad * 180) / Math.PI + (curr.reverse ? 180 : 0);
    } else if (neighborPrev && Math.hypot(curr.x - neighborPrev.x, curr.y - neighborPrev.y) > 0.01) {
      const rawRad = Math.atan2(curr.y - neighborPrev.y, curr.x - neighborPrev.x);
      angleDeg = (rawRad * 180) / Math.PI + (curr.reverse ? 180 : 0);
    }

    samples.push({
      x: curr.x,
      y: curr.y,
      angleDeg,
      reverse: curr.reverse,
      cumDist,
    });
  }

  return samples;
}

function normalizeAngleDeg(deg: number): number {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}

export function lerpAngleDeg(a: number, b: number, t: number): number {
  const diff = normalizeAngleDeg(b - a);
  return a + diff * t;
}

export function getPathLength(path: PathSample[]): number {
  return path.length > 0 ? path[path.length - 1].cumDist : 0;
}

export function evaluatePathAtDistance(
  path: PathSample[],
  dist: number,
): { x: number; y: number; angleDeg: number; reverse: boolean } {
  if (path.length === 0) {
    return { x: ENTRY_STOP_X, y: LANE_Y, angleDeg: 0, reverse: false };
  }
  if (dist <= 0) {
    const first = path[0];
    return { x: first.x, y: first.y, angleDeg: first.angleDeg, reverse: first.reverse };
  }
  const total = path[path.length - 1].cumDist;
  if (dist >= total) {
    const last = path[path.length - 1];
    return { x: last.x, y: last.y, angleDeg: last.angleDeg, reverse: last.reverse };
  }

  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1];
    const curr = path[i];
    if (dist <= curr.cumDist) {
      const segLen = curr.cumDist - prev.cumDist;
      const t = segLen > 0.0001 ? (dist - prev.cumDist) / segLen : 1;
      return {
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
        angleDeg: lerpAngleDeg(prev.angleDeg, curr.angleDeg, t),
        reverse: curr.reverse,
      };
    }
  }

  const last = path[path.length - 1];
  return { x: last.x, y: last.y, angleDeg: last.angleDeg, reverse: last.reverse };
}

/** Approach from left spawn road up to Entry Kiosk */
export function buildArrivalPath(startX = SPAWN_X): PathSample[] {
  return compilePolyline(
    [
      { x: startX, y: LANE_Y, reverse: false },
      { x: ENTRY_STOP_X, y: LANE_Y, reverse: false },
    ],
    0,
  );
}

/** Reject path: reverse straight back out of the Entry Gate off-canvas */
export function buildRejectedBackoutPath(): PathSample[] {
  return compilePolyline(
    [
      { x: ENTRY_STOP_X, y: LANE_Y, reverse: true },
      { x: SPAWN_X - 16, y: LANE_Y, reverse: true },
    ],
    0,
  );
}

/** Drive from Entry Kiosk along main aisle and pull head-in into assigned bay */
export function buildDriveToBayPath(bay: BayGeometry): PathSample[] {
  const turnRadiusX = 36;
  const aisleTurnEndY = bay.row === 'north' ? LANE_Y - 38 : LANE_Y + 38;
  const raw: RawPoint[] = [
    { x: ENTRY_STOP_X, y: LANE_Y, reverse: false },
    { x: bay.parkX - turnRadiusX, y: LANE_Y, reverse: false },
    ...sampleQuadratic(
      { x: bay.parkX - turnRadiusX, y: LANE_Y },
      { x: bay.parkX, y: LANE_Y },
      { x: bay.parkX, y: aisleTurnEndY },
      14,
      false,
    ),
    { x: bay.parkX, y: bay.parkY, reverse: false },
  ];
  const samples = compilePolyline(raw, bay.parkAngleDeg);
  // Ensure final orientation aligns cleanly with bay heading
  if (samples.length > 0) {
    samples[samples.length - 1].angleDeg = bay.parkAngleDeg;
  }
  return samples;
}

/** Reverse out from bay onto aisle and drive to Exit Checkout Gate */
export function buildDriveToExitBoothPath(bay: BayGeometry): PathSample[] {
  const bayExitMouthY = bay.row === 'north' ? 156 : 252;
  const curveTargetX = bay.parkX - 42;
  const curvePoints = sampleQuadratic(
    { x: bay.parkX, y: bayExitMouthY },
    { x: bay.parkX, y: LANE_Y },
    { x: curveTargetX, y: LANE_Y },
    16,
    true,
  );
  // Final point of reverse arc shifts into forward Drive toward the Exit Gate
  if (curvePoints.length > 0) {
    curvePoints[curvePoints.length - 1].reverse = false;
  }

  const raw: RawPoint[] = [
    { x: bay.parkX, y: bay.parkY, reverse: true },
    { x: bay.parkX, y: bayExitMouthY, reverse: true },
    ...curvePoints,
    { x: EXIT_STOP_X, y: LANE_Y, reverse: false },
  ];
  const samples = compilePolyline(raw, 0);
  if (samples.length > 0) {
    samples[0].angleDeg = bay.parkAngleDeg;
    samples[samples.length - 1].angleDeg = 0;
  }
  return samples;
}

/** Depart from Exit Booth off the right edge after fare settles */
export function buildDepartPath(): PathSample[] {
  return compilePolyline(
    [
      { x: EXIT_STOP_X, y: LANE_Y, reverse: false },
      { x: DEPART_X, y: LANE_Y, reverse: false },
    ],
    0,
  );
}
