import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  badgeVariants,
  Button,
  buttonVariants,
  filterTabVariants,
  Input,
  Panel,
  tagVariants,
  TextField,
} from '@repo/ui';
import {
  ArrowRight,
  Clock,
  FastForward,
  LogOut,
  Ticket as TicketIcon,
  Zap,
} from 'lucide-react';
import type { LldDemoComponentProps } from '../../components/LldDemoShell';
import {
  DuplicateVehicleError,
  ParkingFullError,
  ParkingLotEngine,
  type ExitReceipt,
  type SpotCategory,
  type Ticket,
  type VehicleSize,
} from './engine';
import {
  BAY_BY_ID,
  buildArrivalPath,
  buildDepartPath,
  buildDriveToBayPath,
  buildDriveToExitBoothPath,
  buildRejectedBackoutPath,
  ENTRY_BARRIER_X,
  ENTRY_STOP_X,
  evaluatePathAtDistance,
  EXIT_BARRIER_X,
  EXIT_QUEUE_X,
  EXIT_STOP_X,
  FLOORPLAN_BAYS,
  getPathLength,
  LANE_Y,
  QUEUE_X,
  SPAWN_X,
  VIEWBOX_H,
  VIEWBOX_W,
  type PathSample,
} from './floorplan';

const VEHICLE_SIZES: Array<{ id: VehicleSize; label: string; samplePlate: string }> = [
  { id: 'TWO_WHEELER', label: 'Bike', samplePlate: 'KA-01-BK-108' },
  { id: 'COMPACT', label: 'Compact', samplePlate: 'KA-05-CP-204' },
  { id: 'SEDAN', label: 'Sedan', samplePlate: 'KA-03-SD-512' },
  { id: 'SUV', label: 'SUV', samplePlate: 'KA-04-SV-889' },
  { id: 'TRUCK', label: 'Truck', samplePlate: 'KA-02-TR-901' },
];

const SPOT_SHORT_LABEL: Record<SpotCategory, string> = {
  TwoWheelerSpot: 'BIKE',
  StandardSpot: 'STD',
  LargeTruckSpot: 'TRUCK',
  EvChargingSpot: 'EV',
};

type ActorStage =
  | 'TO_ENTRY_GATE'
  | 'AT_ENTRY_GATE'
  | 'REJECTED_EXIT'
  | 'TO_BAY'
  | 'PARKED'
  | 'TO_EXIT_GATE'
  | 'AT_EXIT_GATE'
  | 'DEPARTING';

interface VehicleActor {
  actorId: string;
  plate: string;
  size: VehicleSize;
  isElectric: boolean;
  stage: ActorStage;
  ticket: Ticket | null;
  rejectedReason: string | null;
  previewReceipt: ExitReceipt | null;
  path: PathSample[];
  dist: number;
  x: number;
  y: number;
  angleDeg: number;
  reverse: boolean;
  pauseRemainingMs: number;
  pausedForQueue: boolean;
}

interface GateLogItem {
  seq: number;
  kind: 'ENTRY' | 'EXIT' | 'REJECTED';
  detail: string;
}

const DRIVE_SPEED_PX_PER_SEC = 215;
const ENTRY_PAUSE_MS = 720;
const REJECT_PAUSE_MS = 820;
const EXIT_PAUSE_MS = 980;

function VehicleTopSprite({
  size,
  isElectric,
  movingForward,
  reversingOrBraking,
  highlighted,
}: {
  size: VehicleSize;
  isElectric: boolean;
  movingForward: boolean;
  reversingOrBraking: boolean;
  highlighted: boolean;
}) {
  const accentStroke = highlighted
    ? 'var(--accent)'
    : 'var(--ink-primary)';

  if (size === 'TWO_WHEELER') {
    return (
      <g>
        {/* Rear & Front Tires */}
        <rect x={-16} y={-4} width={9} height={8} fill="var(--ink-primary)" />
        <rect x={8} y={-4} width={9} height={8} fill="var(--ink-primary)" />
        {/* Frame */}
        <rect
          x={-12}
          y={-6}
          width={24}
          height={12}
          fill={highlighted ? 'var(--accent-soft)' : 'var(--bg-surface)'}
          stroke={accentStroke}
          strokeWidth={1.6}
        />
        {/* Handlebars */}
        <line
          x1={7}
          y1={-10}
          x2={7}
          y2={10}
          stroke={accentStroke}
          strokeWidth={2}
        />
        {/* Saddle */}
        <rect x={-8} y={-4} width={10} height={8} fill="var(--ink-secondary)" />
        {movingForward && (
          <circle cx={17} cy={0} r={2.2} fill="var(--accent)" />
        )}
        {reversingOrBraking && (
          <circle cx={-16} cy={0} r={2.2} fill="var(--accent)" />
        )}
      </g>
    );
  }

  if (size === 'TRUCK') {
    return (
      <g>
        {/* Wheels */}
        <rect x={-26} y={-15} width={11} height={4} fill="var(--ink-primary)" />
        <rect x={-26} y={11} width={11} height={4} fill="var(--ink-primary)" />
        <rect x={-6} y={-15} width={11} height={4} fill="var(--ink-primary)" />
        <rect x={-6} y={11} width={11} height={4} fill="var(--ink-primary)" />
        <rect x={16} y={-15} width={10} height={4} fill="var(--ink-primary)" />
        <rect x={16} y={11} width={10} height={4} fill="var(--ink-primary)" />
        {/* Cargo Box */}
        <rect
          x={-32}
          y={-13}
          width={42}
          height={26}
          fill={highlighted ? 'var(--accent-soft)' : 'var(--bg-surface-alt)'}
          stroke={accentStroke}
          strokeWidth={1.6}
        />
        <line
          x1={-22}
          y1={-13}
          x2={-22}
          y2={13}
          stroke="var(--border-subtle)"
          strokeWidth={1}
        />
        <line
          x1={-10}
          y1={-13}
          x2={-10}
          y2={13}
          stroke="var(--border-subtle)"
          strokeWidth={1}
        />
        {/* Cab */}
        <rect
          x={11}
          y={-12}
          width={21}
          height={24}
          fill={highlighted ? 'var(--accent-soft)' : 'var(--bg-surface)'}
          stroke={accentStroke}
          strokeWidth={1.6}
        />
        {/* Windshield */}
        <polygon
          points="20,-9 28,-8 28,8 20,9"
          fill="var(--ink-primary)"
          opacity={0.78}
        />
        {movingForward && (
          <>
            <rect x={31} y={-10} width={2.5} height={4} fill="var(--accent)" />
            <rect x={31} y={6} width={2.5} height={4} fill="var(--accent)" />
          </>
        )}
        {reversingOrBraking && (
          <>
            <rect x={-33} y={-10} width={2.5} height={5} fill="var(--accent)" />
            <rect x={-33} y={5} width={2.5} height={5} fill="var(--accent)" />
          </>
        )}
      </g>
    );
  }

  const len = size === 'COMPACT' ? 44 : size === 'SUV' ? 54 : 50;
  const halfLen = len / 2;
  const halfWid = size === 'SUV' ? 12.5 : 11;

  return (
    <g>
      {/* 4 Tires */}
      <rect x={-halfLen + 5} y={-halfWid - 2} width={9} height={3} fill="var(--ink-primary)" />
      <rect x={-halfLen + 5} y={halfWid - 1} width={9} height={3} fill="var(--ink-primary)" />
      <rect x={halfLen - 14} y={-halfWid - 2} width={9} height={3} fill="var(--ink-primary)" />
      <rect x={halfLen - 14} y={halfWid - 1} width={9} height={3} fill="var(--ink-primary)" />

      {/* Chassis */}
      <rect
        x={-halfLen}
        y={-halfWid}
        width={len}
        height={halfWid * 2}
        fill={highlighted ? 'var(--accent-soft)' : 'var(--bg-surface)'}
        stroke={accentStroke}
        strokeWidth={1.6}
      />

      {/* Side mirrors */}
      <rect x={5} y={-halfWid - 2.5} width={3.5} height={2.5} fill={accentStroke} />
      <rect x={5} y={halfWid} width={3.5} height={2.5} fill={accentStroke} />

      {/* Cabin Glass & Roof */}
      <rect
        x={-halfLen + 7}
        y={-halfWid + 3}
        width={len - 19}
        height={(halfWid - 3) * 2}
        fill="var(--ink-primary)"
        opacity={0.78}
      />
      <rect
        x={-halfLen + 11}
        y={-halfWid + 4.5}
        width={len - 30}
        height={(halfWid - 4.5) * 2}
        fill={highlighted ? 'var(--accent-soft)' : 'var(--bg-surface-alt)'}
        stroke={accentStroke}
        strokeWidth={0.9}
      />

      {/* EV Roof Bolt Indicator */}
      {isElectric && (
        <polygon
          points="0,-5 -3,1 0,1 -1,5 4,-1 1,-1"
          fill="var(--accent)"
        />
      )}

      {/* Headlights / Brake Lights */}
      {movingForward && (
        <>
          <rect x={halfLen - 2} y={-halfWid + 2} width={2.5} height={4} fill="var(--accent)" />
          <rect x={halfLen - 2} y={halfWid - 6} width={2.5} height={4} fill="var(--accent)" />
        </>
      )}
      {reversingOrBraking && (
        <>
          <rect x={-halfLen - 0.5} y={-halfWid + 2} width={2.5} height={4} fill="var(--accent)" />
          <rect x={-halfLen - 0.5} y={halfWid - 6} width={2.5} height={4} fill="var(--accent)" />
        </>
      )}
    </g>
  );
}

export default function ParkingSpotDemo({ onStatus }: LldDemoComponentProps) {
  const engineRef = useRef<ParkingLotEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = ParkingLotEngine.singleFloor();
  }
  const engine = engineRef.current;

  const [vehicleSize, setVehicleSize] = useState<VehicleSize>('SEDAN');
  const [isElectric, setIsElectric] = useState<boolean>(false);
  const [isPeak, setIsPeak] = useState<boolean>(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<1 | 2>(1);
  const [plateInput, setPlateInput] = useState<string>('KA-03-SD-512');
  const [virtualNowMs, setVirtualNowMs] = useState<number>(() => Date.now());
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ExitReceipt | null>(null);
  const [logs, setLogs] = useState<GateLogItem[]>([]);
  const [engineVersion, setEngineVersion] = useState<number>(0);

  const actorsRef = useRef<VehicleActor[]>([]);
  const [renderTick, setRenderTick] = useState<number>(0);
  const speedRef = useRef<1 | 2>(1);
  speedRef.current = speedMultiplier;
  const virtualNowRef = useRef<number>(virtualNowMs);
  virtualNowRef.current = virtualNowMs;

  const seqRef = useRef(1);
  const plateCounterRef = useRef(1);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);

  const appendLog = useCallback((kind: GateLogItem['kind'], detail: string) => {
    const next: GateLogItem = { seq: seqRef.current++, kind, detail };
    setLogs((prev) => [next, ...prev].slice(0, 5));
  }, []);

  const stepAnimationLoop = useCallback(
    (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const rawDtMs = Math.min(48, now - lastFrameRef.current);
      lastFrameRef.current = now;
      const dtMs = rawDtMs * speedRef.current;
      const dtSec = dtMs / 1000;

      const actors = actorsRef.current;
      let anyMoving = false;
      let shouldRemoveIds: Set<string> | null = null;

      // Determine gate occupancy so consecutive cars queue cleanly without overlapping
      const entryGateOccupied = actors.some(
        (a) =>
          (a.stage === 'AT_ENTRY_GATE' ||
            a.stage === 'REJECTED_EXIT' ||
            (a.stage === 'TO_ENTRY_GATE' && a.x > QUEUE_X + 18)) &&
          a.x < ENTRY_BARRIER_X + 26,
      );

      for (const actor of actors) {
        actor.pausedForQueue = false;

        if (actor.stage === 'PARKED') {
          continue;
        }

        anyMoving = true;

        if (actor.stage === 'AT_ENTRY_GATE') {
          actor.pauseRemainingMs -= dtMs;
          if (actor.pauseRemainingMs <= 0) {
            if (actor.ticket) {
              const bay = BAY_BY_ID[actor.ticket.spotId];
              if (bay) {
                actor.stage = 'TO_BAY';
                actor.path = buildDriveToBayPath(bay);
                actor.dist = 0;
                const pose = evaluatePathAtDistance(actor.path, 0);
                actor.x = pose.x;
                actor.y = pose.y;
                actor.angleDeg = pose.angleDeg;
                actor.reverse = pose.reverse;
              }
            } else {
              actor.stage = 'REJECTED_EXIT';
              actor.path = buildRejectedBackoutPath();
              actor.dist = 0;
              appendLog(
                'REJECTED',
                `${actor.plate} turned back · ${actor.rejectedReason ?? 'Gate Rejected'}`,
              );
              onStatus?.({
                tone: 'warning',
                message: actor.rejectedReason ?? `ENTRY REJECTED · ${actor.plate}`,
              });
            }
          }
          continue;
        }

        if (actor.stage === 'AT_EXIT_GATE') {
          actor.pauseRemainingMs -= dtMs;
          if (actor.pauseRemainingMs <= 0 && actor.ticket) {
            const receipt = engine.releaseVehicle(actor.ticket.id, virtualNowRef.current);
            setLastReceipt(receipt);
            setEngineVersion((v) => v + 1);
            appendLog(
              'EXIT',
              `${receipt.ticket.vehicle.licensePlate} · ${receipt.ticket.spotLabel} · ${receipt.durationHours}h · ₹${receipt.fare.totalFare}`,
            );
            onStatus?.({
              tone: 'success',
              message: `EXIT SETTLED · ${receipt.ticket.vehicle.licensePlate} paid ₹${receipt.fare.totalFare} (${receipt.durationHours}h) — ${receipt.ticket.spotLabel} is free.`,
            });
            setSelectedTicketId((prev) =>
              prev === actor.ticket?.id ? null : prev,
            );
            actor.previewReceipt = receipt;
            actor.stage = 'DEPARTING';
            actor.path = buildDepartPath();
            actor.dist = 0;
          }
          continue;
        }

        // Queue hold checks before entering booths
        if (actor.stage === 'TO_ENTRY_GATE') {
          const nearQueueSpot = actor.x >= QUEUE_X - 4 && actor.x <= QUEUE_X + 18;
          const otherInFront = actors.some(
            (other) =>
              other.actorId !== actor.actorId &&
              (other.stage === 'AT_ENTRY_GATE' ||
                other.stage === 'REJECTED_EXIT' ||
                (other.stage === 'TO_ENTRY_GATE' && other.x > actor.x)) &&
              other.x < ENTRY_BARRIER_X + 26,
          );
          if (nearQueueSpot && otherInFront && entryGateOccupied) {
            actor.pausedForQueue = true;
            continue;
          }
        }

        if (actor.stage === 'TO_EXIT_GATE') {
          const approachingBooth = actor.x >= EXIT_QUEUE_X - 6 && actor.x < EXIT_STOP_X - 6;
          const exitBoothBusy = actors.some(
            (other) =>
              other.actorId !== actor.actorId &&
              (other.stage === 'AT_EXIT_GATE' ||
                (other.stage === 'DEPARTING' && other.x < EXIT_BARRIER_X + 26) ||
                (other.stage === 'TO_EXIT_GATE' && !other.reverse && other.x > actor.x)) &&
              other.x >= EXIT_QUEUE_X,
          );
          if (approachingBooth && exitBoothBusy) {
            actor.pausedForQueue = true;
            continue;
          }
        }

        // Advance along path
        const pathLen = getPathLength(actor.path);
        const speedFactor = actor.reverse ? 0.78 : 1;
        actor.dist = Math.min(pathLen, actor.dist + DRIVE_SPEED_PX_PER_SEC * speedFactor * dtSec);
        const pose = evaluatePathAtDistance(actor.path, actor.dist);
        actor.x = pose.x;
        actor.y = pose.y;
        actor.angleDeg = pose.angleDeg;
        actor.reverse = pose.reverse;

        if (actor.dist >= pathLen - 0.1) {
          if (actor.stage === 'TO_ENTRY_GATE') {
            actor.stage = 'AT_ENTRY_GATE';
            actor.pauseRemainingMs = actor.ticket ? ENTRY_PAUSE_MS : REJECT_PAUSE_MS;
            if (actor.ticket) {
              appendLog(
                'ENTRY',
                `${actor.ticket.id} · ${actor.plate} -> ${actor.ticket.spotLabel}`,
              );
              onStatus?.({
                tone: 'success',
                message: `TICKET ISSUED · ${actor.ticket.id} assigned to ${actor.ticket.spotLabel} (${SPOT_SHORT_LABEL[actor.ticket.spotCategory]}).`,
              });
            }
          } else if (actor.stage === 'TO_BAY') {
            actor.stage = 'PARKED';
            actor.reverse = false;
          } else if (actor.stage === 'TO_EXIT_GATE') {
            actor.stage = 'AT_EXIT_GATE';
            actor.pauseRemainingMs = EXIT_PAUSE_MS;
            if (actor.ticket) {
              actor.previewReceipt = engine.previewFare(actor.ticket.id, virtualNowRef.current);
            }
          } else if (actor.stage === 'REJECTED_EXIT' || actor.stage === 'DEPARTING') {
            if (!shouldRemoveIds) shouldRemoveIds = new Set();
            shouldRemoveIds.add(actor.actorId);
          }
        }
      }

      if (shouldRemoveIds) {
        actorsRef.current = actors.filter((a) => !shouldRemoveIds!.has(a.actorId));
      }

      setRenderTick((t) => t + 1);

      if (anyMoving || actorsRef.current.some((a) => a.stage !== 'PARKED')) {
        rafRef.current = requestAnimationFrame(stepAnimationLoop);
      } else {
        rafRef.current = null;
        lastFrameRef.current = null;
      }
    },
    [appendLog, engine, onStatus],
  );

  const ensureLoopRunning = useCallback(() => {
    if (rafRef.current === null) {
      lastFrameRef.current = null;
      rafRef.current = requestAnimationFrame(stepAnimationLoop);
    }
  }, [stepAnimationLoop]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const actors = actorsRef.current;
  void renderTick;

  const poolAvailability = useMemo(() => engine.getPoolAvailability(), [engine, engineVersion]);
  const activeTickets = useMemo(() => engine.getActiveTickets(), [engine, engineVersion]);

  const handleSizeSelect = (size: VehicleSize) => {
    setVehicleSize(size);
    if (size === 'TRUCK') {
      setIsElectric(false);
    }
    const preset = VEHICLE_SIZES.find((v) => v.id === size);
    if (preset) {
      const suffix = String(plateCounterRef.current).padStart(2, '0');
      setPlateInput(`${preset.samplePlate.slice(0, -2)}${suffix}`);
    }
  };

  const handleParkVehicle = (e?: React.FormEvent) => {
    e?.preventDefault();
    const plate = plateInput.trim().toUpperCase();
    if (!plate) {
      onStatus?.({
        tone: 'warning',
        message: 'ENTRY REJECTED · Enter a vehicle license plate first.',
      });
      return;
    }

    const arrivalPath = buildArrivalPath(SPAWN_X);
    const startPose = evaluatePathAtDistance(arrivalPath, 0);

    try {
      const ticket = engine.assignVehicle(
        { licensePlate: plate, size: vehicleSize, isElectric },
        { nowMs: virtualNowMs, isPeak },
      );

      setEngineVersion((v) => v + 1);
      setSelectedTicketId(ticket.id);
      plateCounterRef.current += 1;

      const preset = VEHICLE_SIZES.find((v) => v.id === vehicleSize);
      if (preset) {
        const suffix = String(plateCounterRef.current).padStart(2, '0');
        setPlateInput(`${preset.samplePlate.slice(0, -2)}${suffix}`);
      }

      actorsRef.current = [
        ...actorsRef.current,
        {
          actorId: ticket.id,
          plate,
          size: vehicleSize,
          isElectric,
          stage: 'TO_ENTRY_GATE',
          ticket,
          rejectedReason: null,
          previewReceipt: null,
          path: arrivalPath,
          dist: 0,
          x: startPose.x,
          y: startPose.y,
          angleDeg: startPose.angleDeg,
          reverse: false,
          pauseRemainingMs: 0,
          pausedForQueue: false,
        },
      ];
      onStatus?.({
        tone: 'neutral',
        message: `ARRIVING AT GATE · ${plate} approaching Entry Kiosk...`,
      });
      ensureLoopRunning();
    } catch (err) {
      let reason = 'Entry gate check failed.';
      if (err instanceof DuplicateVehicleError || err instanceof ParkingFullError) {
        reason = err.message;
      } else if (err instanceof Error) {
        reason = err.message;
      }

      actorsRef.current = [
        ...actorsRef.current,
        {
          actorId: `REJ-${Date.now()}-${seqRef.current}`,
          plate,
          size: vehicleSize,
          isElectric,
          stage: 'TO_ENTRY_GATE',
          ticket: null,
          rejectedReason: reason,
          previewReceipt: null,
          path: arrivalPath,
          dist: 0,
          x: startPose.x,
          y: startPose.y,
          angleDeg: startPose.angleDeg,
          reverse: false,
          pauseRemainingMs: 0,
          pausedForQueue: false,
        },
      ];
      onStatus?.({
        tone: 'warning',
        message: `GATE CHECK · ${plate} rolling up to Entry Kiosk...`,
      });
      ensureLoopRunning();
    }
  };

  const handleTriggerExit = useCallback(
    (ticketId: string) => {
      const actor = actorsRef.current.find(
        (a) => a.ticket?.id === ticketId && a.stage === 'PARKED',
      );
      if (!actor || !actor.ticket) return;

      const bay = BAY_BY_ID[actor.ticket.spotId];
      if (!bay) return;

      const exitPath = buildDriveToExitBoothPath(bay);
      const startPose = evaluatePathAtDistance(exitPath, 0);
      actor.stage = 'TO_EXIT_GATE';
      actor.path = exitPath;
      actor.dist = 0;
      actor.x = startPose.x;
      actor.y = startPose.y;
      actor.angleDeg = startPose.angleDeg;
      actor.reverse = startPose.reverse;
      actor.previewReceipt = engine.previewFare(actor.ticket.id, virtualNowRef.current);

      setSelectedTicketId(actor.ticket.id);
      onStatus?.({
        tone: 'neutral',
        message: `EXITING · ${actor.plate} backing out of ${actor.ticket.spotLabel} toward Exit Booth...`,
      });
      ensureLoopRunning();
    },
    [engine, ensureLoopRunning, onStatus],
  );

  const handleAdvanceClock = () => {
    const nextMs = virtualNowMs + 60 * 60 * 1000;
    setVirtualNowMs(nextMs);
    onStatus?.({
      tone: 'neutral',
      message: 'SIMULATED CLOCK · Advanced parking duration by +1.0 hr.',
    });
  };

  // Gate visual states derived from current frame
  const entryActor = actors.find(
    (a) => a.stage === 'AT_ENTRY_GATE' || (a.stage === 'TO_BAY' && a.x < ENTRY_BARRIER_X + 65),
  );
  const entryRejectedActor = actors.find(
    (a) => (a.stage === 'AT_ENTRY_GATE' || a.stage === 'REJECTED_EXIT') && a.ticket === null,
  );
  const entryBarrierOpen = Boolean(
    actors.some(
      (a) =>
        (a.stage === 'AT_ENTRY_GATE' && a.ticket !== null && a.pauseRemainingMs < 240) ||
        (a.stage === 'TO_BAY' && a.x < ENTRY_BARRIER_X + 85),
    ),
  );

  const exitBoothActor = actors.find(
    (a) =>
      a.stage === 'AT_EXIT_GATE' ||
      (a.stage === 'DEPARTING' && a.x < EXIT_BARRIER_X + 90),
  );
  const exitBarrierOpen = Boolean(
    actors.some(
      (a) =>
        (a.stage === 'AT_EXIT_GATE' && a.pauseRemainingMs < 260) ||
        (a.stage === 'DEPARTING' && a.x < EXIT_BARRIER_X + 110),
    ),
  );

  // Active route preview polyline on the blueprint
  const activeRouteActor =
    actors.find((a) => a.stage === 'TO_BAY' || a.stage === 'TO_EXIT_GATE') ?? null;
  const activeRoutePoints = activeRouteActor
    ? activeRouteActor.path.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    : null;

  // Stage tracker for the top telemetry strip
  const featuredActor =
    actors.find((a) => a.ticket?.id === selectedTicketId) ??
    actors.find((a) => a.stage !== 'PARKED') ??
    actors[actors.length - 1] ??
    null;

  const activeStageStep = !featuredActor
    ? 0
    : featuredActor.stage === 'TO_ENTRY_GATE' || featuredActor.stage === 'AT_ENTRY_GATE'
      ? 1
      : featuredActor.stage === 'TO_BAY'
        ? 2
        : featuredActor.stage === 'PARKED'
          ? 3
          : 4;

  // Fare breakdown target: Exit Booth car takes priority, otherwise selected/last parked or settled receipt
  const selectedActiveTicket =
    activeTickets.find((t) => t.id === selectedTicketId) ??
    activeTickets[activeTickets.length - 1] ??
    null;

  const inspectedReceipt: ExitReceipt | null = useMemo(() => {
    if (exitBoothActor?.previewReceipt) return exitBoothActor.previewReceipt;
    if (selectedActiveTicket) {
      return engine.previewFare(selectedActiveTicket.id, virtualNowMs);
    }
    return lastReceipt;
  }, [exitBoothActor, selectedActiveTicket, engine, virtualNowMs, lastReceipt]);

  const bayStageMap = useMemo(() => {
    const map = new Map<string, VehicleActor>();
    for (const actor of actors) {
      if (actor.ticket) {
        map.set(actor.ticket.spotId, actor);
      }
    }
    return map;
  }, [actors]);

  return (
    <div className="space-y-4">
      {/* Control Toolbar */}
      <form
        onSubmit={handleParkVehicle}
        className="flex flex-col gap-3 p-3 bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Vehicle size">
            {VEHICLE_SIZES.map((v) => {
              const active = vehicleSize === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => handleSizeSelect(v.id)}
                  data-active={active ? 'true' : 'false'}
                  aria-pressed={active}
                  className={filterTabVariants({ size: 'sm' })}
                >
                  {v.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(() => {
              const evActive = isElectric && vehicleSize !== 'TRUCK';
              return (
                <button
                  type="button"
                  disabled={vehicleSize === 'TRUCK'}
                  onClick={() => setIsElectric((prev) => !prev)}
                  data-active={evActive ? 'true' : 'false'}
                  aria-pressed={evActive}
                  className={filterTabVariants({
                    size: 'sm',
                    className: 'disabled:opacity-40 disabled:cursor-not-allowed',
                  })}
                  title="Route to EV Charging bay (F0-E1 / F0-E2)"
                >
                  <Zap size={12} />
                  <span>EV</span>
                </button>
              );
            })()}

            <button
              type="button"
              onClick={() => setIsPeak((prev) => !prev)}
              data-active={isPeak ? 'true' : 'false'}
              aria-pressed={isPeak}
              className={filterTabVariants({ size: 'sm' })}
              title="Apply +50% PeakHoursStrategy surcharge on entry"
            >
              <span>Peak 1.5x</span>
            </button>

            <button
              type="button"
              onClick={() => setSpeedMultiplier((s) => (s === 1 ? 2 : 1))}
              data-active={speedMultiplier === 2 ? 'true' : 'false'}
              aria-pressed={speedMultiplier === 2}
              className={filterTabVariants({ size: 'sm' })}
              title="Toggle animation playback speed"
            >
              <FastForward size={12} />
              <span>{speedMultiplier}x</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex-1 min-w-[140px] sm:min-w-[165px] max-w-full sm:max-w-[240px]">
            <Input
              value={plateInput}
              onChange={(e) => setPlateInput(e.target.value.toUpperCase())}
              placeholder="KA-03-SD-512"
              aria-label="Vehicle license plate"
              maxLength={16}
            />
          </div>

          <Button type="submit" variant="primary" size="sm">
            <ArrowRight size={13} />
            <span>Send Car In</span>
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleAdvanceClock}
            title="Advance simulated parking clock by 1 hour"
          >
            <Clock size={13} />
            <span>+1h Clock</span>
          </Button>

          <div className="ml-0 sm:ml-auto flex flex-wrap items-center gap-1.5">
            {(Object.keys(poolAvailability) as SpotCategory[]).map((cat) => {
              const info = poolAvailability[cat];
              return (
                <span key={cat} className={tagVariants({ variant: 'default' })}>
                  {SPOT_SHORT_LABEL[cat]} {info.available}/{info.total}
                </span>
              );
            })}
          </div>
        </div>
      </form>

      {/* Lifecycle Stage Progress Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { step: 1, title: '1. Entry Kiosk', desc: 'Find Spot & Issue Ticket' },
          { step: 2, title: '2. Drive Aisle', desc: 'Route to Allocated Bay' },
          { step: 3, title: '3. Bay Occupied', desc: 'Click Car to Depart' },
          { step: 4, title: '4. Exit Checkout', desc: 'FareCalculator & Open Gate' },
        ].map((item) => {
          const isCurrent = activeStageStep === item.step;
          return (
            <div
              key={item.step}
              className={`px-2.5 py-2 border transition-colors ${
                isCurrent
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
                  {item.title}
                </span>
                {isCurrent && (
                  <span className={badgeVariants({ variant: 'accent', size: 'xs' })}>
                    LIVE
                  </span>
                )}
              </div>
              <TextField type="small" className="text-[11px] block truncate max-sm:whitespace-normal max-sm:overflow-visible max-sm:text-clip mt-0.5">
                {item.desc}
              </TextField>
            </div>
          );
        })}
      </div>

      {/* Single-Floor Top-Down Architectural Blueprint */}
      <Panel variant="default" className="p-2.5 sm:p-3 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2">
            <TextField type="code" className="font-semibold text-[11px] uppercase tracking-wider">
              Floor 0 · Top-Down Blueprint (10 Bays)
            </TextField>
          </div>
          <TextField type="small" className="text-[11px]">
            <span className="sm:hidden">Swipe horizontally or tap Fullscreen / Rotate above</span>
            <span className="hidden sm:inline">Click any parked vehicle on the map (or in the list below) to dispatch it to the Exit Gate</span>
          </TextField>
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
            className="w-full min-w-[680px] h-auto block select-none bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
            role="img"
            aria-label="Top-down single-floor parking lot simulation"
          >
            <defs>
              <pattern
                id="lot-blueprint-grid"
                width="24"
                height="24"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M 24 0 L 0 0 0 24"
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth="0.5"
                  opacity="0.45"
                />
              </pattern>
            </defs>

            {/* Architectural Paper Grid */}
            <rect width={VIEWBOX_W} height={VIEWBOX_H} fill="url(#lot-blueprint-grid)" />

            {/* Outer Lot Boundary */}
            <rect
              x={160}
              y={22}
              width={554}
              height={360}
              fill="none"
              stroke="var(--border-strong)"
              strokeWidth={1.5}
            />

            {/* Zone Headers */}
            <text
              x={295}
              y={35}
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="1.2"
            >
              TWO-WHEELER ZONE
            </text>
            <text
              x={483}
              y={35}
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="1.2"
            >
              STANDARD BAY ZONE
            </text>
            <text
              x={624}
              y={35}
              textAnchor="middle"
              fill="var(--accent)"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="1.2"
            >
              EV CHARGER
            </text>
            <text
              x={295}
              y={379}
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="1.2"
            >
              STANDARD BAY ZONE
            </text>
            <text
              x={483}
              y={379}
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="1.2"
            >
              HEAVY TRUCK ZONE
            </text>
            <text
              x={624}
              y={379}
              textAnchor="middle"
              fill="var(--accent)"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="1.2"
            >
              EV CHARGER
            </text>

            {/* Main Eastbound Driving Lane */}
            <rect
              x={0}
              y={168}
              width={VIEWBOX_W}
              height={72}
              fill="var(--bg-surface-alt)"
              stroke="var(--border-subtle)"
              strokeWidth={1}
            />
            <line
              x1={0}
              y1={LANE_Y}
              x2={VIEWBOX_W}
              y2={LANE_Y}
              stroke="var(--border-strong)"
              strokeWidth={1}
              strokeDasharray="10 10"
              opacity={0.5}
            />

            {/* Directional Lane Flow Arrows */}
            {[55, 295, 483, 680, 840].map((ax) => (
              <g key={ax} transform={`translate(${ax}, ${LANE_Y})`} opacity={0.4}>
                <polyline
                  points="-6,-6 2,0 -6,6"
                  fill="none"
                  stroke="var(--ink-secondary)"
                  strokeWidth={1.6}
                />
                <polyline
                  points="1,-6 9,0 1,6"
                  fill="none"
                  stroke="var(--ink-secondary)"
                  strokeWidth={1.6}
                />
              </g>
            ))}

            <text
              x={38}
              y={160}
              fill="var(--ink-muted)"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="1"
            >
              INBOUND →
            </text>
            <text
              x={868}
              y={160}
              textAnchor="end"
              fill="var(--ink-muted)"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="1"
            >
              OUTBOUND →
            </text>

            {/* Live Route Preview Path */}
            {activeRoutePoints && (
              <polyline
                points={activeRoutePoints}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2}
                strokeDasharray="6 5"
                opacity={0.7}
              />
            )}

            {/* 10 Parking Bays */}
            {FLOORPLAN_BAYS.map((bay) => {
              const actor = bayStageMap.get(bay.spotId);
              const isReserved = Boolean(actor && actor.stage !== 'PARKED' && actor.stage !== 'TO_EXIT_GATE' && actor.stage !== 'AT_EXIT_GATE' && actor.stage !== 'DEPARTING');
              const isParked = Boolean(actor && actor.stage === 'PARKED');
              const isExiting = Boolean(actor && actor.stage === 'TO_EXIT_GATE');
              const isSelected = Boolean(actor?.ticket && actor.ticket.id === selectedTicketId);

              const bayStroke = isReserved || isSelected
                ? 'var(--accent)'
                : isParked
                  ? 'var(--border-strong)'
                  : 'var(--border-subtle)';

              const bayFill = isReserved
                ? 'var(--accent-soft)'
                : isParked
                  ? 'var(--bg-surface)'
                  : 'var(--bg-canvas)';

              return (
                <g
                  key={bay.spotId}
                  onClick={() => {
                    if (isParked && actor?.ticket) {
                      handleTriggerExit(actor.ticket.id);
                    }
                  }}
                  style={{ cursor: isParked ? 'pointer' : 'default' }}
                  role={isParked ? 'button' : undefined}
                  aria-label={
                    isParked && actor
                      ? `Exit ${actor.plate} from ${bay.spotId}`
                      : `Parking bay ${bay.spotId}`
                  }
                >
                  <rect
                    x={bay.x}
                    y={bay.y}
                    width={bay.width}
                    height={bay.height}
                    fill={bayFill}
                    stroke={bayStroke}
                    strokeWidth={isReserved || isSelected ? 1.8 : 1.1}
                    strokeDasharray={isReserved ? '5 3' : undefined}
                  />

                  {/* Concrete Wheel Stop Curb */}
                  <rect
                    x={bay.x + 14}
                    y={bay.row === 'north' ? bay.y + 6 : bay.y + bay.height - 10}
                    width={bay.width - 28}
                    height={4}
                    fill="var(--border-strong)"
                    opacity={0.65}
                  />

                  {/* EV Charging Pedestal */}
                  {bay.category === 'EvChargingSpot' && (
                    <g
                      transform={`translate(${bay.x + bay.width - 14}, ${
                        bay.row === 'north' ? bay.y + 14 : bay.y + bay.height - 24
                      })`}
                    >
                      <rect
                        width={10}
                        height={10}
                        fill={isParked ? 'var(--accent)' : 'var(--bg-surface-alt)'}
                        stroke="var(--accent)"
                        strokeWidth={1}
                      />
                      <polygon
                        points="5,1.5 3,5.5 5.2,5.5 4.2,8.5 7,4.5 5,4.5"
                        fill={isParked ? 'var(--bg-canvas)' : 'var(--accent)'}
                      />
                    </g>
                  )}

                  {/* Spot Header & Status Label */}
                  <text
                    x={bay.x + 8}
                    y={bay.row === 'north' ? bay.y + 22 : bay.y + bay.height - 16}
                    fill="var(--ink-primary)"
                    fontSize="10.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {bay.shortLabel}
                  </text>

                  <text
                    x={bay.x + bay.width / 2}
                    y={bay.row === 'north' ? bay.y + bay.height - 10 : bay.y + 16}
                    textAnchor="middle"
                    fill={
                      isReserved
                        ? 'var(--accent)'
                        : isExiting
                          ? 'var(--ink-muted)'
                          : isParked
                            ? 'var(--ink-secondary)'
                            : 'var(--ink-muted)'
                    }
                    fontSize="8.5"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    {isReserved
                      ? 'RESERVED'
                      : isExiting
                        ? 'CLEARING...'
                        : isParked
                          ? 'CLICK TO EXIT'
                          : SPOT_SHORT_LABEL[bay.category]}
                  </text>
                </g>
              );
            })}

            {/* ENTRY CHECKOUT KIOSK (Left) */}
            <g>
              <rect
                x={72}
                y={104}
                width={84}
                height={56}
                fill={
                  entryRejectedActor
                    ? 'var(--accent-soft)'
                    : entryActor
                      ? 'var(--bg-surface)'
                      : 'var(--bg-surface-alt)'
                }
                stroke={
                  entryRejectedActor
                    ? 'var(--accent)'
                    : entryActor
                      ? 'var(--ink-primary)'
                      : 'var(--border-strong)'
                }
                strokeWidth={entryActor || entryRejectedActor ? 1.8 : 1.2}
              />
              <text
                x={80}
                y={121}
                fill="var(--ink-primary)"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                ENTRY KIOSK
              </text>
              <text
                x={80}
                y={136}
                fill={entryRejectedActor ? 'var(--accent)' : 'var(--ink-secondary)'}
                fontSize="8.5"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="600"
              >
                {entryRejectedActor
                  ? 'DENIED'
                  : entryActor?.ticket
                    ? `${entryActor.ticket.id} → ${entryActor.ticket.spotLabel}`
                    : 'GATE READY'}
              </text>
              <text
                x={80}
                y={150}
                fill="var(--ink-muted)"
                fontSize="8"
                fontFamily="JetBrains Mono, monospace"
              >
                {entryActor?.ticket
                  ? 'Assigning bay...'
                  : entryRejectedActor
                    ? 'ParkingFull / Dup'
                    : 'parkVehicle()'}
              </text>

              {/* Entry Gate Stop Line */}
              <line
                x1={ENTRY_STOP_X + 26}
                y1={172}
                x2={ENTRY_STOP_X + 26}
                y2={236}
                stroke="var(--ink-muted)"
                strokeWidth={1}
                strokeDasharray="3 3"
              />

              {/* Entry Barrier Arm */}
              <g
                style={{
                  transform: entryBarrierOpen ? 'rotate(-88deg)' : 'rotate(0deg)',
                  transformOrigin: `${ENTRY_BARRIER_X}px 168px`,
                  transition: 'transform 240ms ease-out',
                }}
              >
                <rect
                  x={ENTRY_BARRIER_X - 3}
                  y={168}
                  width={6}
                  height={68}
                  fill={entryBarrierOpen ? '#15803d' : 'var(--accent)'}
                />
                <line
                  x1={ENTRY_BARRIER_X}
                  y1={176}
                  x2={ENTRY_BARRIER_X}
                  y2={228}
                  stroke="var(--bg-canvas)"
                  strokeWidth={2}
                  strokeDasharray="6 6"
                />
              </g>
              <circle
                cx={ENTRY_BARRIER_X}
                cy={168}
                r={5}
                fill={entryBarrierOpen ? '#15803d' : 'var(--accent)'}
                stroke="var(--bg-canvas)"
                strokeWidth={1.5}
              />
            </g>

            {/* EXIT CHECKOUT BOOTH (Right) */}
            <g>
              <rect
                x={716}
                y={104}
                width={94}
                height={56}
                fill={exitBoothActor ? 'var(--accent-soft)' : 'var(--bg-surface-alt)'}
                stroke={exitBoothActor ? 'var(--accent)' : 'var(--border-strong)'}
                strokeWidth={exitBoothActor ? 1.8 : 1.2}
              />
              <text
                x={724}
                y={121}
                fill="var(--ink-primary)"
                fontSize="9.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                EXIT TERMINAL
              </text>
              <text
                x={724}
                y={136}
                fill={exitBoothActor ? 'var(--accent)' : 'var(--ink-secondary)'}
                fontSize="8.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {exitBoothActor?.previewReceipt
                  ? `FARE ₹${exitBoothActor.previewReceipt.fare.totalFare}`
                  : 'FARE READY'}
              </text>
              <text
                x={724}
                y={150}
                fill="var(--ink-muted)"
                fontSize="8"
                fontFamily="JetBrains Mono, monospace"
              >
                {exitBoothActor
                  ? exitBarrierOpen
                    ? 'Settled · Open!'
                    : 'FareCalculator...'
                  : 'releaseVehicle()'}
              </text>

              {/* Exit Gate Stop Line */}
              <line
                x1={EXIT_STOP_X + 26}
                y1={172}
                x2={EXIT_STOP_X + 26}
                y2={236}
                stroke="var(--ink-muted)"
                strokeWidth={1}
                strokeDasharray="3 3"
              />

              {/* Exit Barrier Arm */}
              <g
                style={{
                  transform: exitBarrierOpen ? 'rotate(-88deg)' : 'rotate(0deg)',
                  transformOrigin: `${EXIT_BARRIER_X}px 168px`,
                  transition: 'transform 240ms ease-out',
                }}
              >
                <rect
                  x={EXIT_BARRIER_X - 3}
                  y={168}
                  width={6}
                  height={68}
                  fill={exitBarrierOpen ? '#15803d' : 'var(--accent)'}
                />
                <line
                  x1={EXIT_BARRIER_X}
                  y1={176}
                  x2={EXIT_BARRIER_X}
                  y2={228}
                  stroke="var(--bg-canvas)"
                  strokeWidth={2}
                  strokeDasharray="6 6"
                />
              </g>
              <circle
                cx={EXIT_BARRIER_X}
                cy={168}
                r={5}
                fill={exitBarrierOpen ? '#15803d' : 'var(--accent)'}
                stroke="var(--bg-canvas)"
                strokeWidth={1.5}
              />
            </g>

            {/* Dynamic Vehicle Actors Layer */}
            {actors.map((actor) => {
              const isParked = actor.stage === 'PARKED';
              const isSelected = Boolean(actor.ticket && actor.ticket.id === selectedTicketId);
              const movingForward =
                (actor.stage === 'TO_ENTRY_GATE' ||
                  actor.stage === 'TO_BAY' ||
                  (actor.stage === 'TO_EXIT_GATE' && !actor.reverse) ||
                  actor.stage === 'DEPARTING') &&
                !actor.pausedForQueue;
              const reversingOrBraking =
                actor.reverse ||
                actor.stage === 'AT_ENTRY_GATE' ||
                actor.stage === 'AT_EXIT_GATE' ||
                actor.pausedForQueue;

              // Position readable plate tag cleanly near vehicle
              const plateYOffset = isParked ? (BAY_BY_ID[actor.ticket?.spotId ?? '']?.row === 'north' ? -38 : 44) : -26;

              return (
                <g
                  key={actor.actorId}
                  onClick={() => {
                    if (isParked && actor.ticket) {
                      handleTriggerExit(actor.ticket.id);
                    }
                  }}
                  style={{ cursor: isParked ? 'pointer' : 'default' }}
                >
                  <g transform={`translate(${actor.x.toFixed(1)}, ${actor.y.toFixed(1)}) rotate(${actor.angleDeg.toFixed(1)})`}>
                    <VehicleTopSprite
                      size={actor.size}
                      isElectric={actor.isElectric}
                      movingForward={movingForward}
                      reversingOrBraking={reversingOrBraking}
                      highlighted={isSelected || actor.ticket === null}
                    />
                  </g>

                  {/* Upright License Plate Micro-Tag */}
                  <g transform={`translate(${actor.x.toFixed(1)}, ${(actor.y + plateYOffset).toFixed(1)})`}>
                    <rect
                      x={-36}
                      y={-8}
                      width={72}
                      height={14}
                      fill={actor.ticket === null ? 'var(--accent)' : 'var(--ink-primary)'}
                    />
                    <text
                      x={0}
                      y={1.5}
                      textAnchor="middle"
                      fill="var(--bg-canvas)"
                      fontSize="7.8"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {actor.plate}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>
      </Panel>

      {/* Bottom Inspector: Parked Vehicles & Live FareCalculator Strategy Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel variant="default" className="lg:col-span-7 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <TextField type="code" className="font-semibold text-[11px] uppercase tracking-wider">
              Active Facility Vehicles ({activeTickets.length})
            </TextField>
            <TextField type="small" className="text-[11px]">
              Spot pool + FIFO allocation
            </TextField>
          </div>

          {activeTickets.length === 0 ? (
            <div className="py-5 text-center border border-dashed border-[var(--border-subtle)]">
              <TextField type="small">
                Lot is empty — pick a vehicle type above and click Send Car In to watch entry checkout &amp; parking.
              </TextField>
            </div>
          ) : (
            <div className="space-y-1.5">
              {activeTickets.map((ticket) => {
                const actor = actors.find((a) => a.ticket?.id === ticket.id);
                const stage = actor?.stage ?? 'PARKED';
                const preview = engine.previewFare(ticket.id, virtualNowMs);
                const isSelected = ticket.id === selectedTicketId;

                return (
                  <div
                    key={ticket.id}
                    className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 border ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedTicketId(ticket.id)}
                      className={buttonVariants({ variant: 'ghost', size: 'xs' })}
                    >
                      <span className="font-mono font-semibold">{ticket.vehicle.licensePlate}</span>
                      <span className={tagVariants({ variant: 'muted' })}>{ticket.spotLabel}</span>
                    </button>

                    <div className="flex items-center gap-2 ml-auto">
                      <span className={badgeVariants({ variant: 'secondary', size: 'xs' })}>
                        {preview.durationHours}h · ₹{preview.fare.totalFare}
                      </span>

                      {stage === 'PARKED' ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          onClick={() => handleTriggerExit(ticket.id)}
                        >
                          <LogOut size={11} />
                          <span>Exit Car</span>
                        </Button>
                      ) : (
                        <span className={badgeVariants({ variant: 'accent', size: 'xs' })}>
                          {stage === 'TO_EXIT_GATE' || stage === 'AT_EXIT_GATE'
                            ? 'Exiting...'
                            : 'Parking...'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {logs.length > 0 && (
            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
              <TextField type="small" className="text-[10px] font-mono uppercase tracking-wider">
                Gate Telemetry Log
              </TextField>
              {logs.map((entry) => (
                <div
                  key={entry.seq}
                  className="flex items-center gap-2 text-[11px] font-mono"
                >
                  <span
                    className={badgeVariants({
                      variant:
                        entry.kind === 'REJECTED'
                          ? 'destructive'
                          : entry.kind === 'EXIT'
                            ? 'default'
                            : 'secondary',
                      size: 'xs',
                    })}
                  >
                    {entry.kind}
                  </span>
                  <span className="text-[var(--ink-secondary)] truncate">{entry.detail}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel variant="muted" className="lg:col-span-5 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-1.5">
              <TicketIcon size={13} className="text-[var(--accent)]" />
              <TextField type="code" className="font-semibold text-[11px] uppercase tracking-wider">
                FareCalculator Pipeline
              </TextField>
            </div>
            {inspectedReceipt && (
              <span className={badgeVariants({ variant: 'accent', size: 'xs' })}>
                {inspectedReceipt.ticket.exitTimeMs ? 'SETTLED' : 'LIVE QUOTE'}
              </span>
            )}
          </div>

          {inspectedReceipt ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="font-semibold text-[var(--ink-primary)]">
                  {inspectedReceipt.ticket.vehicle.licensePlate}
                </span>
                <span className="text-[var(--ink-secondary)]">
                  {inspectedReceipt.ticket.spotLabel} · {inspectedReceipt.durationHours}h
                </span>
              </div>

              <div className="p-2.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono text-[11px] space-y-1">
                <div className="flex justify-between">
                  <span className="text-[var(--ink-muted)]">BaseFareStrategy</span>
                  <span>₹{inspectedReceipt.fare.baseFare}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--ink-muted)]">PeakHoursStrategy (+50%)</span>
                  <span>₹{inspectedReceipt.fare.serviceFee}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--ink-muted)]">
                    {inspectedReceipt.ticket.spotCategory === 'EvChargingSpot'
                      ? 'EvChargingStrategy'
                      : 'HeavyVehicleStrategy'}
                  </span>
                  <span>₹{inspectedReceipt.fare.additionalFare}</span>
                </div>
                <div className="flex justify-between pt-1.5 mt-1 border-t border-[var(--border-subtle)] font-semibold text-xs text-[var(--ink-primary)]">
                  <span>Total Fare</span>
                  <span>₹{inspectedReceipt.fare.totalFare}</span>
                </div>
              </div>
            </div>
          ) : (
            <TextField type="small">
              Select or park a vehicle to inspect the Strategy fare breakdown calculated at the Exit Terminal.
            </TextField>
          )}
        </Panel>
      </div>
    </div>
  );
}
