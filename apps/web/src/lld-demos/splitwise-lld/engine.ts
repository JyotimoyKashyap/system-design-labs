export type SplitType = 'EQUAL' | 'EXACT' | 'PERCENT';
export type EventTone = 'neutral' | 'success' | 'warning' | 'error';

export interface SplitUser {
  id: string;
  name: string;
  initials: string;
  color: string;
}

export interface Group {
  id: string;
  name: string;
  memberIds: string[];
}

export interface SplitInput {
  userId: string;
  exactCents?: number;
  percent?: number; // 0..100
}

export interface SplitShare {
  userId: string;
  amountCents: number;
  remainderCent: boolean;
}

export interface ExpenseRecord {
  id: string;
  description: string;
  amountCents: number;
  paidByUserId: string;
  groupId: string | null;
  splitType: SplitType;
  splits: SplitShare[];
  locksAcquired: string[];
  createdAt: number;
}

export interface DebtEdge {
  fromUserId: string; // debtor
  toUserId: string;   // creditor
  amountCents: number;
}

export interface TraceEvent {
  id: number;
  action: string;
  detail: string;
  tone: EventTone;
}

export interface UserBalanceSummary {
  userId: string;
  totalBackCents: number;
  totalOweCents: number;
  netCents: number;
  pairwise: Array<{ friendId: string; netCents: number }>; // +ve = friend owes user, -ve = user owes friend
}

export interface SplitwiseSnapshot {
  users: SplitUser[];
  groups: Group[];
  expenses: ExpenseRecord[];
  pairwiseEdges: DebtEdge[];
  simplifiedEdges: DebtEdge[];
  trace: TraceEvent[];
  lastUpdatedEdgeKeys: string[]; // `${from}->${to}` for animation pulses
  updateVersion: number;
  metrics: {
    expenseCount: number;
    systemDriftCents: number;
    activeEdgeCount: number;
    locksAcquired: number;
  };
}

export function formatMoney(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}$${dollars}.${String(rem).padStart(2, '0')}`;
}

export function createDefaultUsers(): SplitUser[] {
  return [
    { id: 'u1', name: 'Alice', initials: 'AL', color: '#c2593f' },
    { id: 'u2', name: 'Bob', initials: 'BO', color: '#2f5d8c' },
    { id: 'u3', name: 'Charlie', initials: 'CH', color: '#2e6f57' },
    { id: 'u4', name: 'Diya', initials: 'DI', color: '#6d597a' },
    { id: 'u5', name: 'Kabir', initials: 'KA', color: '#8c6409' },
  ];
}

/**
 * Pure cent-accurate split calculator guaranteeing zero penny drift:
 * sum(splits.map(s => s.amountCents)) === totalCents
 */
export function calculateSplits(
  totalCents: number,
  splitType: SplitType,
  inputs: SplitInput[],
): SplitShare[] {
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    throw new Error('Total amount must be greater than $0.00.');
  }
  if (inputs.length === 0) {
    throw new Error('Select at least one participant.');
  }

  if (splitType === 'EQUAL') {
    const n = inputs.length;
    const base = Math.floor(totalCents / n);
    const remainder = totalCents - base * n;
    return inputs.map((inp, idx) => ({
      userId: inp.userId,
      amountCents: base + (idx < remainder ? 1 : 0),
      remainderCent: idx < remainder,
    }));
  }

  if (splitType === 'EXACT') {
    const shares = inputs.map((inp) => {
      const c = Math.round(inp.exactCents ?? 0);
      if (c < 0) throw new Error('Exact amounts cannot be negative.');
      return { userId: inp.userId, amountCents: c, remainderCent: false };
    });
    const sum = shares.reduce((acc, s) => acc + s.amountCents, 0);
    if (sum !== totalCents) {
      throw new Error(
        `Exact split sum (${formatMoney(sum)}) must equal total (${formatMoney(totalCents)}).`,
      );
    }
    return shares;
  }

  // PERCENT strategy with deterministic remainder-cent distribution
  const rawPercents = inputs.map((inp) => inp.percent ?? 0);
  const percentSum = Math.round(rawPercents.reduce((a, b) => a + b, 0) * 100) / 100;
  if (rawPercents.some((p) => p < 0)) {
    throw new Error('Percentages cannot be negative.');
  }
  if (Math.abs(percentSum - 100) > 0.01) {
    throw new Error(`Percentages must sum to 100% (currently ${percentSum.toFixed(2)}%).`);
  }

  const shares: SplitShare[] = inputs.map((inp) => ({
    userId: inp.userId,
    amountCents: Math.floor((totalCents * (inp.percent ?? 0)) / 100),
    remainderCent: false,
  }));
  let remainder = totalCents - shares.reduce((acc, s) => acc + s.amountCents, 0);
  for (let i = 0; remainder > 0; i = (i + 1) % shares.length) {
    shares[i].amountCents += 1;
    shares[i].remainderCent = true;
    remainder -= 1;
  }
  return shares;
}

/**
 * Computes minimum-transfer simplified debt graph from net user balances (greedy max creditor/debtor).
 */
export function simplifyDebts(netByUser: Map<string, number>): DebtEdge[] {
  const debtors: Array<{ userId: string; amount: number }> = [];
  const creditors: Array<{ userId: string; amount: number }> = [];

  for (const [userId, net] of netByUser.entries()) {
    if (net < 0) debtors.push({ userId, amount: -net });
    else if (net > 0) creditors.push({ userId, amount: net });
  }

  debtors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));
  creditors.sort((a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId));

  const edges: DebtEdge[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const settle = Math.min(debtors[i].amount, creditors[j].amount);
    if (settle > 0) {
      edges.push({
        fromUserId: debtors[i].userId,
        toUserId: creditors[j].userId,
        amountCents: settle,
      });
    }
    debtors[i].amount -= settle;
    creditors[j].amount -= settle;
    if (debtors[i].amount === 0) i++;
    if (creditors[j].amount === 0) j++;
  }
  return edges;
}

export interface SplitwiseOptions {
  seed?: boolean;
}

const MAX_TRACE = 35;

export class SplitwiseEngine {
  private users: SplitUser[];
  private groups: Group[];
  private balances = new Map<string, number>(); // key `${userA}|${userB}` => +cents means B owes A
  private expenses: ExpenseRecord[] = [];
  private trace: TraceEvent[] = [];
  private lastUpdatedEdgeKeys: string[] = [];
  private locksAcquired = 0;
  private updateVersion = 0;
  private expenseSeq = 1;
  private traceSeq = 1;

  constructor(options: SplitwiseOptions = {}) {
    this.users = createDefaultUsers();
    this.groups = [
      {
        id: 'g1',
        name: 'Goa Trip',
        memberIds: ['u1', 'u2', 'u3', 'u4'], // Kabir (u5) starts outside for clear group boundary visual
      },
    ];

    if (options.seed !== false) {
      // Seed classic $100.00 ÷ 3 zero-penny-drift split inside Goa Trip
      this.createExpense({
        description: 'Hotel Villa',
        amountCents: 10000,
        paidByUserId: 'u1',
        groupId: 'g1',
        splitType: 'EQUAL',
        inputs: [
          { userId: 'u1' },
          { userId: 'u2' },
          { userId: 'u3' },
        ],
      });
    }
  }

  private balKey(userId: string, friendId: string): string {
    return `${userId}|${friendId}`;
  }

  private addTrace(action: string, detail: string, tone: EventTone = 'neutral') {
    this.trace.unshift({ id: this.traceSeq++, action, detail, tone });
    if (this.trace.length > MAX_TRACE) this.trace.length = MAX_TRACE;
  }

  private applyCanonicalPairwiseUpdate(payerId: string, friendId: string, deltaCents: number): string {
    if (payerId === friendId || deltaCents === 0) return '';
    // Canonical lock ordering: always acquire smaller userId row lock first
    const [first, second] = payerId < friendId ? [payerId, friendId] : [friendId, payerId];
    this.locksAcquired += 2;

    const k1 = this.balKey(payerId, friendId);
    const k2 = this.balKey(friendId, payerId);
    const cur1 = this.balances.get(k1) ?? 0;
    const cur2 = this.balances.get(k2) ?? 0;
    this.balances.set(k1, cur1 + deltaCents);
    this.balances.set(k2, cur2 - deltaCents);

    return `${first} < ${second}`;
  }

  createExpense(params: {
    description: string;
    amountCents: number;
    paidByUserId: string;
    groupId: string | null;
    splitType: SplitType;
    inputs: SplitInput[];
  }): ExpenseRecord {
    const description = params.description.trim() || 'Shared Expense';
    if (!this.users.some((u) => u.id === params.paidByUserId)) {
      throw new Error(`Unknown payer: ${params.paidByUserId}`);
    }

    const splits = calculateSplits(params.amountCents, params.splitType, params.inputs);
    const locksAcquired: string[] = [];
    const updatedKeys: string[] = [];

    // Sort non-payer participants canonically by userId
    const sortedSplits = [...splits]
      .filter((s) => s.userId !== params.paidByUserId && s.amountCents > 0)
      .sort((a, b) => a.userId.localeCompare(b.userId));

    for (const s of sortedSplits) {
      const lockLabel = this.applyCanonicalPairwiseUpdate(
        params.paidByUserId,
        s.userId,
        s.amountCents,
      );
      if (lockLabel) locksAcquired.push(lockLabel);
      updatedKeys.push(`${s.userId}->${params.paidByUserId}`);
      updatedKeys.push(`${params.paidByUserId}->${s.userId}`);
    }

    const record: ExpenseRecord = {
      id: `EXP-${this.expenseSeq++}`,
      description,
      amountCents: params.amountCents,
      paidByUserId: params.paidByUserId,
      groupId: params.groupId,
      splitType: params.splitType,
      splits,
      locksAcquired,
      createdAt: Date.now(),
    };
    this.expenses.unshift(record);
    this.lastUpdatedEdgeKeys = updatedKeys;
    this.updateVersion += 1;

    const payerName = this.users.find((u) => u.id === params.paidByUserId)?.name ?? params.paidByUserId;
    const remCount = splits.filter((s) => s.remainderCent).length;
    this.addTrace(
      'EXPENSE',
      `${description} ${formatMoney(params.amountCents)} paid by ${payerName} [${params.splitType}]` +
        (remCount > 0 ? ` · +1¢×${remCount} distributed` : '') +
        (locksAcquired.length > 0 ? ` · locks(${locksAcquired.join(', ')})` : ''),
      'success',
    );
    return record;
  }

  settlePair(debtorId: string, creditorId: string): boolean {
    if (debtorId === creditorId) return false;
    // If creditorId has positive balance vs debtorId, debtorId owes creditorId
    const owed = this.balances.get(this.balKey(creditorId, debtorId)) ?? 0;
    if (owed <= 0) return false;

    const lockLabel = this.applyCanonicalPairwiseUpdate(debtorId, creditorId, owed);
    this.lastUpdatedEdgeKeys = [`${debtorId}->${creditorId}`, `${creditorId}->${debtorId}`];
    this.updateVersion += 1;

    const dName = this.users.find((u) => u.id === debtorId)?.name ?? debtorId;
    const cName = this.users.find((u) => u.id === creditorId)?.name ?? creditorId;
    this.addTrace(
      'SETTLE',
      `${dName} settled ${formatMoney(owed)} to ${cName} · lock(${lockLabel})`,
      'warning',
    );
    return true;
  }

  toggleGroupMember(groupId: string, userId: string): SplitwiseSnapshot {
    const group = this.groups.find((g) => g.id === groupId);
    if (!group) throw new Error(`Unknown group: ${groupId}`);
    const exists = group.memberIds.includes(userId);
    const name = this.users.find((u) => u.id === userId)?.name ?? userId;
    if (exists) {
      group.memberIds = group.memberIds.filter((id) => id !== userId);
      this.addTrace('GROUP', `Removed ${name} from ${group.name}`, 'neutral');
    } else {
      group.memberIds.push(userId);
      this.addTrace('GROUP', `Added ${name} to ${group.name}`, 'success');
    }
    this.updateVersion += 1;
    return this.getSnapshot();
  }

  getUserBalanceSheet(userId: string): UserBalanceSummary {
    let totalBackCents = 0;
    let totalOweCents = 0;
    const pairwise: Array<{ friendId: string; netCents: number }> = [];

    for (const u of this.users) {
      if (u.id === userId) continue;
      const val = this.balances.get(this.balKey(userId, u.id)) ?? 0;
      if (val > 0) totalBackCents += val;
      if (val < 0) totalOweCents += -val;
      if (val !== 0) pairwise.push({ friendId: u.id, netCents: val });
    }

    return {
      userId,
      totalBackCents,
      totalOweCents,
      netCents: totalBackCents - totalOweCents,
      pairwise,
    };
  }

  private getPairwiseEdges(): DebtEdge[] {
    const edges: DebtEdge[] = [];
    for (let i = 0; i < this.users.length; i++) {
      for (let j = i + 1; j < this.users.length; j++) {
        const a = this.users[i].id;
        const b = this.users[j].id;
        const val = this.balances.get(this.balKey(a, b)) ?? 0;
        if (val > 0) {
          // b owes a
          edges.push({ fromUserId: b, toUserId: a, amountCents: val });
        } else if (val < 0) {
          // a owes b
          edges.push({ fromUserId: a, toUserId: b, amountCents: -val });
        }
      }
    }
    return edges;
  }

  getSnapshot(): SplitwiseSnapshot {
    const pairwiseEdges = this.getPairwiseEdges();
    const netByUser = new Map<string, number>();
    let systemDriftCents = 0;

    for (const u of this.users) {
      const sheet = this.getUserBalanceSheet(u.id);
      netByUser.set(u.id, sheet.netCents);
      systemDriftCents += sheet.netCents;
    }

    const simplifiedEdges = simplifyDebts(netByUser);

    return {
      users: this.users.map((u) => ({ ...u })),
      groups: this.groups.map((g) => ({ ...g, memberIds: [...g.memberIds] })),
      expenses: this.expenses.map((e) => ({
        ...e,
        splits: e.splits.map((s) => ({ ...s })),
        locksAcquired: [...e.locksAcquired],
      })),
      pairwiseEdges,
      simplifiedEdges,
      trace: this.trace.map((t) => ({ ...t })),
      lastUpdatedEdgeKeys: [...this.lastUpdatedEdgeKeys],
      updateVersion: this.updateVersion,
      metrics: {
        expenseCount: this.expenses.length,
        systemDriftCents,
        activeEdgeCount: pairwiseEdges.length,
        locksAcquired: this.locksAcquired,
      },
    };
  }
}
