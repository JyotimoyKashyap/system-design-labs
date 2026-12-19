import { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  badgeVariants,
  buttonVariants,
  filterTabVariants,
  inputVariants,
  metricPanelVariants,
  panelVariants,
  segmentedGroupVariants,
  tagVariants,
  TextField,
} from '@repo/ui';
import {
  ArrowRightLeft,
  Check,
  Lock,
  Plus,
  Receipt,
  Users,
  Wallet,
} from 'lucide-react';
import type { LldDemoComponentProps } from '../../components/LldDemoShell';
import {
  SplitwiseEngine,
  calculateSplits,
  formatMoney,
  type EventTone,
  type SplitInput,
  type SplitType,
} from './engine';

type WorkbenchTab = 'EXPENSE' | 'BALANCES' | 'GROUPS';
type GraphView = 'PAIRWISE' | 'SIMPLIFIED';

interface NodePos {
  x: number;
  y: number;
}

// Explicit 300x380 SVG coordinates: u1..u4 arranged around an orbital arc inside Goa Trip,
// u5 (Kabir) positioned cleanly outside below the dashed ellipse boundary.
const NODE_POSITIONS: Record<string, NodePos> = {
  u1: { x: 84, y: 108 },
  u2: { x: 216, y: 108 },
  u3: { x: 222, y: 224 },
  u4: { x: 78, y: 224 },
  u5: { x: 150, y: 326 },
};

const TOP_ROW_IDS = new Set(['u1', 'u2']);

const NODE_RADIUS = 22;

const EVENT_TONE_CLASS: Record<EventTone, string> = {
  neutral: 'text-[var(--ink-secondary)]',
  success: 'text-[var(--brand-emerald)]',
  warning: 'text-[#8c6409] dark:text-[#e3b962]',
  error: 'text-[var(--brand-rose)]',
};

/**
 * Computes a quadratic Bezier arc between two circular nodes, bowing gracefully outward
 * like a great-circle route on a globe so crossing diagonals and opposing pairs stay readable.
 */
function computeCurvedArc(from: NodePos, to: NodePos, fromId: string, toId: string) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy) || 1;
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;

  // Center of the globe canvas to gently push arcs outward
  const centerX = 150;
  const centerY = 178;

  // Two unit normals perpendicular to the chord
  const nx = -dy / dist;
  const ny = dx / dist;

  // Pick the outward-facing normal (away from graph center) for clean globe curvature
  const dotOut = (mx + nx * 10 - centerX) ** 2 + (my + ny * 10 - centerY) ** 2
    - ((mx - nx * 10 - centerX) ** 2 + (my - ny * 10 - centerY) ** 2);

  let sign = dotOut >= 0 ? 1 : -1;
  // For diagonals passing near the center, deterministically bend apart by pair ordering
  const pairKey = [fromId, toId].sort().join('-');
  if (pairKey === 'u1-u3') sign = 1;
  if (pairKey === 'u2-u4') sign = -1;

  const isDiagonal = Math.abs(dx) > 60 && Math.abs(dy) > 60;
  const curvature = isDiagonal
    ? Math.min(58, dist * 0.30)
    : Math.min(40, Math.max(24, dist * 0.28));

  const cx = mx + nx * curvature * sign;
  const cy = my + ny * curvature * sign;

  // Trim start & end along the actual Bezier tangents so arrowheads land squarely on circle rims
  const tStartDx = cx - from.x;
  const tStartDy = cy - from.y;
  const tStartLen = Math.hypot(tStartDx, tStartDy) || 1;
  const x1 = from.x + (tStartDx / tStartLen) * (NODE_RADIUS + 3);
  const y1 = from.y + (tStartDy / tStartLen) * (NODE_RADIUS + 3);

  const tEndDx = to.x - cx;
  const tEndDy = to.y - cy;
  const tEndLen = Math.hypot(tEndDx, tEndDy) || 1;
  const x2 = to.x - (tEndDx / tEndLen) * (NODE_RADIUS + 7);
  const y2 = to.y - (tEndDy / tEndLen) * (NODE_RADIUS + 7);

  // Midpoint right on the curve (t = 0.5)
  const lx = 0.25 * x1 + 0.5 * cx + 0.25 * x2;
  const ly = 0.25 * y1 + 0.5 * cy + 0.25 * y2;

  return {
    d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`,
    lx,
    ly,
  };
}

function computeGroupEllipse(memberIds: string[]) {
  const pts = memberIds.map((id) => NODE_POSITIONS[id]).filter(Boolean);
  if (pts.length === 0) return null;
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2 + 2;
  const rx = Math.max(66, (maxX - minX) / 2 + 54);
  const ry = Math.max(66, (maxY - minY) / 2 + 72);
  return { cx, cy, rx: Math.min(144, rx), ry: Math.min(186, ry) };
}

export default function SplitwiseDemo({ onStatus }: LldDemoComponentProps) {
  const engineRef = useRef<SplitwiseEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new SplitwiseEngine({ seed: true });
  }
  const engine = engineRef.current;

  const [snap, setSnap] = useState(() => engine.getSnapshot());
  const [tab, setTab] = useState<WorkbenchTab>('EXPENSE');
  const [graphView, setGraphView] = useState<GraphView>('PAIRWISE');

  // Shared user selection (two-way synced with clicking avatars in the graph!)
  const [focusedUserId, setFocusedUserId] = useState<string>('u1');
  const [description, setDescription] = useState('Scuba Diving');
  const [amountStr, setAmountStr] = useState('100.00');
  const [paidByUserId, setPaidByUserId] = useState<string>('u2');
  const [splitType, setSplitType] = useState<SplitType>('EQUAL');
  const [selectedParticipantIds, setSelectedParticipantIds] = useState<string[]>(['u1', 'u2', 'u3']);
  const [exactInputs, setExactInputs] = useState<Record<string, string>>({
    u1: '40.00',
    u2: '30.00',
    u3: '30.00',
    u4: '0.00',
    u5: '0.00',
  });
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>({
    u1: '50',
    u2: '25',
    u3: '25',
    u4: '0',
    u5: '0',
  });

  const group = snap.groups[0];
  const groupMemberSet = useMemo(() => new Set(group?.memberIds ?? []), [group]);
  const userById = useMemo(
    () => new Map(snap.users.map((u) => [u.id, u])),
    [snap.users],
  );

  const amountCents = useMemo(() => {
    const num = Number.parseFloat(amountStr);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return Math.round(num * 100);
  }, [amountStr]);

  const splitInputs: SplitInput[] = useMemo(
    () =>
      selectedParticipantIds.map((userId) => ({
        userId,
        exactCents: Math.round((Number.parseFloat(exactInputs[userId] || '0') || 0) * 100),
        percent: Number.parseFloat(percentInputs[userId] || '0') || 0,
      })),
    [selectedParticipantIds, exactInputs, percentInputs],
  );

  const previewResult = useMemo(() => {
    try {
      const shares = calculateSplits(amountCents, splitType, splitInputs);
      return { shares, error: null as string | null };
    } catch (err) {
      return { shares: [], error: err instanceof Error ? err.message : String(err) };
    }
  }, [amountCents, splitType, splitInputs]);

  const balanceSheet = useMemo(
    () => engine.getUserBalanceSheet(focusedUserId),
    [engine, focusedUserId, snap.updateVersion],
  );

  const activeEdges = graphView === 'PAIRWISE' ? snap.pairwiseEdges : snap.simplifiedEdges;
  const groupEllipse = useMemo(() => computeGroupEllipse(group?.memberIds ?? []), [group]);
  const updatedEdgeSet = useMemo(
    () => new Set(snap.lastUpdatedEdgeKeys),
    [snap.lastUpdatedEdgeKeys],
  );

  const toggleParticipant = (userId: string) => {
    setSelectedParticipantIds((prev) => {
      if (prev.includes(userId)) {
        return prev.length > 1 ? prev.filter((id) => id !== userId) : prev;
      }
      return [...prev, userId];
    });
  };

  const handleAvatarClick = (userId: string) => {
    setFocusedUserId(userId);
    const name = userById.get(userId)?.name ?? userId;
    if (tab === 'EXPENSE') {
      toggleParticipant(userId);
      onStatus?.({
        tone: 'neutral',
        message: `SELECTED · Focused ${name} and toggled in current split`,
      });
    } else if (tab === 'GROUPS') {
      const next = engine.toggleGroupMember(group.id, userId);
      setSnap(next);
      const latest = next.trace[0];
      if (latest) onStatus?.({ tone: latest.tone, message: `${latest.action} · ${latest.detail}` });
    } else {
      onStatus?.({
        tone: 'neutral',
        message: `BALANCE SHEET · Inspecting ${name}`,
      });
    }
  };

  const handleRecordExpense = () => {
    try {
      const allInGroup = selectedParticipantIds.every((id) => groupMemberSet.has(id));
      engine.createExpense({
        description,
        amountCents,
        paidByUserId,
        groupId: allInGroup ? group.id : null,
        splitType,
        inputs: splitInputs,
      });
      const next = engine.getSnapshot();
      setSnap(next);
      setDescription('');
      if (next.trace[0]) {
        onStatus?.({
          tone: next.trace[0].tone,
          message: `${next.trace[0].action} · ${next.trace[0].detail}`,
        });
      }
    } catch (err) {
      onStatus?.({
        tone: 'error',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleSettle = (debtorId: string, creditorId: string) => {
    if (engine.settlePair(debtorId, creditorId)) {
      const next = engine.getSnapshot();
      setSnap(next);
      if (next.trace[0]) {
        onStatus?.({
          tone: next.trace[0].tone,
          message: `${next.trace[0].action} · ${next.trace[0].detail}`,
        });
      }
    }
  };

  const handleToggleGroup = (userId: string) => {
    const next = engine.toggleGroupMember(group.id, userId);
    setSnap(next);
    if (next.trace[0]) {
      onStatus?.({
        tone: next.trace[0].tone,
        message: `${next.trace[0].action} · ${next.trace[0].detail}`,
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* MAIN SPLIT: ~2/3 (3/4 feel) LEFT WORKBENCH + ~1/3 (1/4 feel) RIGHT CONNECTED GRAPH */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT: EXPENSE, BALANCES & GROUPS WORKBENCH (8 of 12 cols) */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          {/* Tab Strip */}
          <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className={segmentedGroupVariants()}>
              <button
                type="button"
                data-active={tab === 'EXPENSE' ? 'true' : 'false'}
                onClick={() => setTab('EXPENSE')}
                className={filterTabVariants({ size: 'xs' })}
              >
                <Receipt size={11} />
                <span>Add Split</span>
              </button>
              <button
                type="button"
                data-active={tab === 'BALANCES' ? 'true' : 'false'}
                onClick={() => setTab('BALANCES')}
                className={filterTabVariants({ size: 'xs' })}
              >
                <Wallet size={11} />
                <span>Balances</span>
              </button>
              <button
                type="button"
                data-active={tab === 'GROUPS' ? 'true' : 'false'}
                onClick={() => setTab('GROUPS')}
                className={filterTabVariants({ size: 'xs' })}
              >
                <Users size={11} />
                <span>Groups</span>
              </button>
            </div>

            <span className={tagVariants({ variant: 'default' })}>
              {group.name}: {group.memberIds.length} members
            </span>
          </div>

          {/* TAB 1: ADD EXPENSE */}
          {tab === 'EXPENSE' && (
            <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-7 space-y-1">
                  <TextField type="label" size="sm" as="label">
                    Description
                  </TextField>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g. Scuba Diving, Dinner"
                    className={inputVariants({ size: 'sm' })}
                  />
                </div>
                <div className="sm:col-span-5 space-y-1">
                  <TextField type="label" size="sm" as="label">
                    Total Amount (USD)
                  </TextField>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className={inputVariants({ size: 'sm' })}
                  />
                </div>
              </div>

              {/* Paid By */}
              <div className="space-y-1.5">
                <TextField type="label" size="sm" as="div">
                  Paid By
                </TextField>
                <div className="flex flex-wrap gap-1.5">
                  {snap.users.map((u) => {
                    const active = paidByUserId === u.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        data-active={active ? 'true' : 'false'}
                        onClick={() => setPaidByUserId(u.id)}
                        className={filterTabVariants({ size: 'xs', className: 'normal-case tracking-normal' })}
                      >
                        <span
                          className="w-2 h-2 inline-block shrink-0"
                          style={{ backgroundColor: u.color }}
                          aria-hidden="true"
                        />
                        <span>{u.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Split Strategy + Participants (Synced with graph avatars!) */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-5 space-y-1.5">
                  <TextField type="label" size="sm" as="div">
                    Split Strategy
                  </TextField>
                  <div className={segmentedGroupVariants()}>
                    {(['EQUAL', 'EXACT', 'PERCENT'] as SplitType[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        data-active={splitType === st ? 'true' : 'false'}
                        onClick={() => setSplitType(st)}
                        className={filterTabVariants({ size: 'xs' })}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-7 space-y-1.5">
                  <TextField type="label" size="sm" as="div">
                    Participants (or click avatars on right →)
                  </TextField>
                  <div className="flex flex-wrap gap-1.5">
                    {snap.users.map((u) => {
                      const included = selectedParticipantIds.includes(u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => toggleParticipant(u.id)}
                          className={buttonVariants({
                            variant: included ? 'tonal' : 'outline',
                            size: 'xs',
                            className: 'normal-case tracking-normal',
                          })}
                        >
                          {included && <Check size={10} />}
                          <span>{u.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Per-Participant Strategy Inputs (EXACT / PERCENT) */}
              {splitType !== 'EQUAL' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                  {selectedParticipantIds.map((uid) => {
                    const u = userById.get(uid);
                    if (!u) return null;
                    return (
                      <div key={uid} className="space-y-1">
                        <TextField type="small" as="label">
                          {u.name} ({splitType === 'EXACT' ? '$' : '%'})
                        </TextField>
                        <input
                          type="number"
                          step={splitType === 'EXACT' ? '0.01' : '0.1'}
                          min="0"
                          value={splitType === 'EXACT' ? exactInputs[uid] ?? '0' : percentInputs[uid] ?? '0'}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (splitType === 'EXACT') {
                              setExactInputs((prev) => ({ ...prev, [uid]: val }));
                            } else {
                              setPercentInputs((prev) => ({ ...prev, [uid]: val }));
                            }
                          }}
                          className={inputVariants({ size: 'sm' })}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Live Zero-Penny-Drift Preview */}
              <div
                className={panelVariants({
                  variant: previewResult.error ? 'status-error' : 'inset',
                  className: 'p-3 space-y-2',
                })}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <TextField type="label" size="sm" as="span">
                    Split Preview · Zero Penny Drift
                  </TextField>
                  {!previewResult.error && (
                    <span className={badgeVariants({ variant: 'success', size: 'xs' })}>
                      Sum = {formatMoney(amountCents)} ✓
                    </span>
                  )}
                </div>

                {previewResult.error ? (
                  <TextField type="small" tone="danger" as="p">
                    {previewResult.error}
                  </TextField>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {previewResult.shares.map((s) => {
                      const u = userById.get(s.userId);
                      return (
                        <span
                          key={s.userId}
                          className={tagVariants({ variant: s.remainderCent ? 'active' : 'default' })}
                        >
                          {u?.name}: {formatMoney(s.amountCents)}
                          {s.remainderCent && ' (+1¢)'}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={Boolean(previewResult.error)}
                onClick={handleRecordExpense}
                className={buttonVariants({ variant: 'primary', size: 'sm', className: 'w-full sm:w-auto' })}
              >
                <Plus size={13} />
                <span>Record Split &amp; Update Graph</span>
              </button>
            </div>
          )}

          {/* TAB 2: BALANCE SHEET */}
          {tab === 'BALANCES' && (
            <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
                <TextField type="label" size="md" as="span" className="text-[var(--ink-primary)]">
                  Balance Sheet · {userById.get(focusedUserId)?.name}
                </TextField>
                <div className="flex flex-wrap gap-1">
                  {snap.users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      data-active={focusedUserId === u.id ? 'true' : 'false'}
                      onClick={() => setFocusedUserId(u.id)}
                      className={filterTabVariants({ size: 'xs', className: 'normal-case tracking-normal' })}
                    >
                      {u.initials}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className={metricPanelVariants()}>
                  <TextField type="label" size="sm" as="span">Gets Back</TextField>
                  <span className="font-mono text-base font-semibold text-[var(--brand-emerald)] tabular-nums">
                    {formatMoney(balanceSheet.totalBackCents)}
                  </span>
                </div>
                <div className={metricPanelVariants()}>
                  <TextField type="label" size="sm" as="span">Owes</TextField>
                  <span className="font-mono text-base font-semibold text-[var(--brand-rose)] tabular-nums">
                    {formatMoney(balanceSheet.totalOweCents)}
                  </span>
                </div>
                <div className={metricPanelVariants()}>
                  <TextField type="label" size="sm" as="span">Net</TextField>
                  <span className="font-mono text-base font-semibold text-[var(--ink-primary)] tabular-nums">
                    {formatMoney(balanceSheet.netCents)}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)]">
                {balanceSheet.pairwise.length === 0 ? (
                  <div className="p-3 font-mono text-xs text-[var(--ink-subtle)]">
                    All settled up for {userById.get(focusedUserId)?.name}!
                  </div>
                ) : (
                  balanceSheet.pairwise.map((row) => {
                    const friend = userById.get(row.friendId);
                    const theyOweMe = row.netCents > 0;
                    return (
                      <div key={row.friendId} className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-canvas)]">
                        <div className="font-sans text-sm text-[var(--ink-primary)]">
                          {theyOweMe ? (
                            <>
                              <strong>{friend?.name}</strong> owes {userById.get(focusedUserId)?.name}{' '}
                              <span className="font-mono font-semibold text-[var(--brand-emerald)]">
                                {formatMoney(row.netCents)}
                              </span>
                            </>
                          ) : (
                            <>
                              {userById.get(focusedUserId)?.name} owes <strong>{friend?.name}</strong>{' '}
                              <span className="font-mono font-semibold text-[var(--brand-rose)]">
                                {formatMoney(-row.netCents)}
                              </span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            theyOweMe
                              ? handleSettle(row.friendId, focusedUserId)
                              : handleSettle(focusedUserId, row.friendId)
                          }
                          className={buttonVariants({ variant: 'secondary', size: 'xs' })}
                        >
                          Settle Up
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 3: GROUPS */}
          {tab === 'GROUPS' && (
            <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="pb-2.5 border-b border-[var(--border-subtle)] space-y-1">
                <TextField type="label" size="md" as="div" className="text-[var(--ink-primary)]">
                  Group · {group.name}
                </TextField>
                <TextField type="small" as="p">
                  Toggle members in or out of {group.name} — watch the faint dashed boundary around avatars in the graph update live.
                </TextField>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {snap.users.map((u) => {
                  const inGroup = groupMemberSet.has(u.id);
                  return (
                    <div
                      key={u.id}
                      className={panelVariants({
                        variant: inGroup ? 'callout' : 'default',
                        className: 'px-3 py-2 flex items-center justify-between gap-2',
                      })}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-6 h-6 inline-flex items-center justify-center font-mono text-[10px] font-bold text-white shrink-0"
                          style={{ backgroundColor: u.color }}
                        >
                          {u.initials}
                        </span>
                        <div>
                          <div className="font-sans text-sm font-medium text-[var(--ink-primary)] leading-none">
                            {u.name}
                          </div>
                          <TextField type="small" as="div">
                            {inGroup ? `In ${group.name}` : 'Outside group'}
                          </TextField>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleGroup(u.id)}
                        className={buttonVariants({
                          variant: inGroup ? 'outline' : 'secondary',
                          size: 'xs',
                        })}
                      >
                        {inGroup ? 'Remove' : 'Add'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bottom Invariant Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className={metricPanelVariants()}>
              <TextField type="label" size="sm" as="span">Expenses</TextField>
              <span className="font-mono text-base font-semibold text-[var(--ink-primary)] tabular-nums">
                {snap.metrics.expenseCount}
              </span>
            </div>
            <div className={metricPanelVariants()}>
              <TextField type="label" size="sm" as="span">System Drift</TextField>
              <span className="font-mono text-base font-semibold text-[var(--brand-emerald)] tabular-nums">
                {formatMoney(snap.metrics.systemDriftCents)}
              </span>
            </div>
            <div className={metricPanelVariants()}>
              <TextField type="label" size="sm" as="span">Active Edges</TextField>
              <span className="font-mono text-base font-semibold text-[var(--ink-primary)] tabular-nums">
                {activeEdges.length}
              </span>
            </div>
            <div className={metricPanelVariants()}>
              <TextField type="label" size="sm" as="span">Row Locks</TextField>
              <span className="font-mono text-base font-semibold text-[var(--ink-primary)] tabular-nums">
                {snap.metrics.locksAcquired}
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT: LIVE CONNECTED DEBT GRAPH (4 of 12 cols — ~1/3 / 1/4 visual panel) */}
        <div className="lg:col-span-4 border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col">
          <div className="px-3 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ArrowRightLeft size={12} className="text-[var(--accent)]" aria-hidden="true" />
              <TextField type="label" size="sm" as="span" className="text-[var(--ink-primary)]">
                Debt Graph
              </TextField>
            </div>
            <div className={segmentedGroupVariants()}>
              <button
                type="button"
                data-active={graphView === 'PAIRWISE' ? 'true' : 'false'}
                onClick={() => setGraphView('PAIRWISE')}
                className={filterTabVariants({ size: 'xs', className: 'px-1.5 py-0.5 text-[9px]' })}
              >
                Pair
              </button>
              <button
                type="button"
                data-active={graphView === 'SIMPLIFIED' ? 'true' : 'false'}
                onClick={() => setGraphView('SIMPLIFIED')}
                className={filterTabVariants({ size: 'xs', className: 'px-1.5 py-0.5 text-[9px]' })}
              >
                Min
              </button>
            </div>
          </div>

          <div className="p-2 bg-[var(--bg-canvas)]">
            <svg
              viewBox="0 0 300 382"
              className="w-full h-auto block select-none"
              role="img"
              aria-label="Interactive Splitwise debt relationship graph"
            >
              <defs>
                <marker
                  id="sw-arrow"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ink-muted)" />
                </marker>
                <marker
                  id="sw-arrow-accent"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent)" />
                </marker>
              </defs>

              {/* Subtle Globe Meridian Rings (Atlas backdrop) */}
              <g pointerEvents="none" opacity={0.18}>
                <circle cx={150} cy={176} r={108} fill="none" stroke="var(--border-muted)" strokeWidth={0.8} strokeDasharray="2 3" />
                <ellipse cx={150} cy={176} rx={56} ry={108} fill="none" stroke="var(--border-muted)" strokeWidth={0.8} />
                <line x1={42} y1={176} x2={258} y2={176} stroke="var(--border-muted)" strokeWidth={0.8} />
              </g>

              {/* Faint Dashed Curved Group Boundary (Orbital Ellipse) */}
              {groupEllipse && (
                <g>
                  <motion.ellipse
                    fill="var(--accent-soft)"
                    fillOpacity={0.28}
                    stroke="var(--accent)"
                    strokeOpacity={0.45}
                    strokeWidth={1.25}
                    strokeDasharray="5 4"
                    animate={{
                      cx: groupEllipse.cx,
                      cy: groupEllipse.cy,
                      rx: groupEllipse.rx,
                      ry: groupEllipse.ry,
                    }}
                    transition={{ duration: 0.32, ease: 'easeOut' }}
                  />
                  <motion.text
                    textAnchor="middle"
                    fill="var(--accent)"
                    fontSize="8.5"
                    fontFamily="var(--font-mono)"
                    fontWeight="600"
                    letterSpacing="0.1em"
                    animate={{
                      x: groupEllipse.cx,
                      y: Math.max(18, groupEllipse.cy - groupEllipse.ry + 15),
                    }}
                    transition={{ duration: 0.32, ease: 'easeOut' }}
                  >
                    {group.name.toUpperCase()}
                  </motion.text>
                </g>
              )}

              {/* Animated Curved Directed Debt Arcs (Great-Circle Style) */}
              {activeEdges.map((edge) => {
                const fromPos = NODE_POSITIONS[edge.fromUserId];
                const toPos = NODE_POSITIONS[edge.toUserId];
                if (!fromPos || !toPos) return null;
                const arc = computeCurvedArc(fromPos, toPos, edge.fromUserId, edge.toUserId);
                const key = `${edge.fromUserId}->${edge.toUserId}`;
                const isRecent = updatedEdgeSet.has(key);
                return (
                  <g key={`${key}-${snap.updateVersion}`}>
                    <motion.path
                      d={arc.d}
                      fill="none"
                      stroke={isRecent ? 'var(--accent)' : 'var(--ink-muted)'}
                      strokeWidth={isRecent ? 2.1 : 1.45}
                      strokeLinecap="round"
                      markerEnd={isRecent ? 'url(#sw-arrow-accent)' : 'url(#sw-arrow)'}
                      initial={{ pathLength: 0, opacity: 0.25 }}
                      animate={{ pathLength: 1, opacity: 1 }}
                      transition={{ duration: 0.5, ease: 'easeOut' }}
                    />
                    <motion.g
                      initial={{ opacity: 0, scale: 0.88 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.3, delay: 0.16 }}
                    >
                      <rect
                        x={arc.lx - 22}
                        y={arc.ly - 8.5}
                        width={44}
                        height={17}
                        rx={8.5}
                        fill="var(--bg-surface)"
                        stroke={isRecent ? 'var(--accent)' : 'var(--border-muted)'}
                        strokeWidth={1}
                      />
                      <text
                        x={arc.lx}
                        y={arc.ly + 3.2}
                        textAnchor="middle"
                        fontSize="8.75"
                        fontFamily="var(--font-mono)"
                        fontWeight="600"
                        fill={isRecent ? 'var(--accent)' : 'var(--ink-primary)'}
                      >
                        {formatMoney(edge.amountCents)}
                      </text>
                    </motion.g>
                  </g>
                );
              })}

              {/* Clickable Circular User Avatar Nodes */}
              {snap.users.map((u) => {
                const pos = NODE_POSITIONS[u.id];
                const isTopRow = TOP_ROW_IDS.has(u.id);
                const isSelected =
                  tab === 'EXPENSE'
                    ? selectedParticipantIds.includes(u.id)
                    : focusedUserId === u.id;
                const isPayer = tab === 'EXPENSE' && paidByUserId === u.id;
                const net = engine.getUserBalanceSheet(u.id).netCents;
                const nameY = isTopRow ? -NODE_RADIUS - 23 : NODE_RADIUS + 17;
                const netY = isTopRow ? -NODE_RADIUS - 11 : NODE_RADIUS + 29;

                return (
                  <g
                    key={u.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    onClick={() => handleAvatarClick(u.id)}
                    style={{ cursor: 'pointer' }}
                    role="button"
                    tabIndex={0}
                    aria-label={`${u.name}, net balance ${formatMoney(net)}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleAvatarClick(u.id);
                      }
                    }}
                  >
                    {isSelected && (
                      <circle
                        cx={0}
                        cy={0}
                        r={NODE_RADIUS + 5}
                        fill="none"
                        stroke="var(--accent)"
                        strokeWidth={1.75}
                        strokeDasharray="3 2"
                      />
                    )}
                    <circle
                      cx={0}
                      cy={0}
                      r={NODE_RADIUS}
                      fill={u.color}
                      stroke={isPayer ? 'var(--ink-primary)' : 'var(--bg-surface)'}
                      strokeWidth={isPayer ? 2.25 : 2}
                    />
                    <text
                      x={0}
                      y={4}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="12"
                      fontFamily="var(--font-mono)"
                      fontWeight="700"
                    >
                      {u.initials}
                    </text>
                    <text
                      x={0}
                      y={nameY}
                      textAnchor="middle"
                      fill="var(--ink-primary)"
                      fontSize="10"
                      fontFamily="var(--font-sans)"
                      fontWeight="600"
                    >
                      {u.name}
                    </text>
                    <text
                      x={0}
                      y={netY}
                      textAnchor="middle"
                      fill={
                        net > 0
                          ? 'var(--brand-emerald)'
                          : net < 0
                            ? 'var(--brand-rose)'
                            : 'var(--ink-subtle)'
                      }
                      fontSize="9"
                      fontFamily="var(--font-mono)"
                      fontWeight="600"
                    >
                      {net > 0 ? `+${formatMoney(net)}` : formatMoney(net)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="px-3 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-2 whitespace-nowrap">
            <TextField type="small" size="sm" as="span">
              Debtor → Creditor
            </TextField>
            <TextField type="small" size="sm" as="span">
              Click avatar
            </TextField>
          </div>
        </div>
      </div>

      {/* BOTTOM: CANONICAL LOCK & EXPENSE TRACE */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="px-3.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Lock size={12} className="text-[var(--ink-muted)]" aria-hidden="true" />
            <TextField type="label" size="sm" as="span">
              Canonical Lock &amp; Expense Trace
            </TextField>
          </div>
          <TextField type="small" as="span">
            {snap.trace.length} events
          </TextField>
        </div>
        <div className="max-h-36 overflow-y-auto divide-y divide-[var(--border-subtle)] font-mono text-[11px]">
          {snap.trace.slice(0, 10).map((t) => (
            <div key={t.id} className="px-3.5 py-1.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5">
              <span className="font-semibold text-[var(--ink-subtle)] shrink-0 sm:w-20">
                {t.action}
              </span>
              <span className={`${EVENT_TONE_CLASS[t.tone]} break-words`}>
                {t.detail}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
