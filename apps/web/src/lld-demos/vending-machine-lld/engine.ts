export type MachineStateName =
  | 'IDLE'
  | 'ITEM_SELECTED'
  | 'PAYMENT'
  | 'DISPENSING'
  | 'MAINTENANCE';

export type ItemCategory = 'BEVERAGE' | 'SNACK';

export type RefundReason = 'DISPENSE_JAM' | 'LATE_CAPTURE';

export type EventTone = 'neutral' | 'success' | 'warning' | 'error';

export interface Item {
  id: string;
  name: string;
  price: number; // INR whole rupees for clean UPI amounts
  category: ItemCategory;
}

export interface Slot {
  slotCode: string;
  item: Item;
  quantity: number;
  capacity: number;
  isJammed: boolean;
}

export interface PaymentAttempt {
  qrRef: string;
  upiUri: string;
  amount: number;
  attempt: number;
  status: 'PENDING' | 'FAILED' | 'CAPTURED' | 'EXPIRED';
  transactionId?: string;
  failureReason?: string;
  createdAt: number;
  expiresAt: number;
}

export interface VendingSession {
  sessionId: string;
  slotCodes: string[];
  items: Item[];
  totalAmount: number;
  status: 'SELECTING' | 'PAYMENT_PENDING' | 'PAID' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';
  createdAt: number;
  expiresAt: number;
}

export interface RefundRecord {
  refundId: string;
  qrRef: string;
  transactionId: string;
  amount: number;
  reason: RefundReason;
  detail: string;
  status: 'DLQ_QUEUED';
  createdAt: number;
}

export interface ExpiredQrRecord {
  qrRef: string;
  sessionId: string;
  amount: number;
  expiredAt: number;
  lateCaptured: boolean;
}

export interface MachineEvent {
  id: number;
  timestamp: number;
  from: MachineStateName;
  to: MachineStateName;
  action: string;
  detail: string;
  tone: EventTone;
}

export interface MachineSnapshot {
  state: MachineStateName;
  slots: Slot[];
  session: VendingSession | null;
  payment: PaymentAttempt | null;
  lastFailureReason: string | null;
  activeTransactionId: string | null;
  lastDispensed: { items: Item[]; slotCodes: string[]; transactionId: string; at: number } | null;
  expiredQrs: ExpiredQrRecord[];
  dlqRefunds: RefundRecord[];
  events: MachineEvent[];
  metrics: {
    ordersDispensed: number;
    totalRevenue: number;
    failedPayments: number;
    dlqRefundCount: number;
  };
}

export class InvalidTransitionError extends Error {
  constructor(state: MachineStateName, action: string, detail?: string) {
    super(
      detail
        ? `Cannot perform ${action} in state ${state}: ${detail}`
        : `Cannot perform ${action} in state ${state}`,
    );
    this.name = 'InvalidTransitionError';
  }
}

export const MERCHANT_UPI_ID = 'systemdesign@upi';
export const MERCHANT_NAME = 'SmartVendingLab';
export const MAX_ITEMS_PER_SESSION = 4;
export const PAYMENT_TTL_MS = 60_000;
export const SELECTION_TTL_MS = 90_000;
const MAX_EVENTS = 40;

export function buildUpiUri(params: {
  qrRef: string;
  amount: number;
  sessionId: string;
}): string {
  const { qrRef, amount, sessionId } = params;
  return `upi://pay?pa=${MERCHANT_UPI_ID}&pn=${MERCHANT_NAME}&tr=${qrRef}&am=${amount.toFixed(2)}&cu=INR&tn=Order-${sessionId}`;
}

/**
 * Generates a crisp 21x21 deterministic QR-style module matrix (Version 1 dimensions)
 * with canonical 7x7 finder patterns, separators, timing patterns, and seeded data modules.
 * For interactive LLD visualization only (not intended for real banking apps).
 */
export function generateQrMatrix(seed: string): boolean[][] {
  const size = 21;
  const matrix: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (row: number, col: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = row + r;
        const cc = col + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        reserved[rr][cc] = true;
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        const inPattern = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        matrix[rr][cc] = inPattern && (isBorder || isCenter);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    matrix[6][i] = i % 2 === 0;
    matrix[i][6] = i % 2 === 0;
  }

  // Dark module
  reserved[size - 8][8] = true;
  matrix[size - 8][8] = true;

  // Deterministic PRNG seeded from UPI URI / ref string
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let x = hash >>> 0;
  const nextBit = () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) & 1) === 1;
  };

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!reserved[r][c]) {
        matrix[r][c] = nextBit();
      }
    }
  }

  return matrix;
}

export function createDefaultSlots(): Slot[] {
  return [
    {
      slotCode: 'A1',
      item: { id: 'ITEM-1', name: 'Cold Brew', price: 120, category: 'BEVERAGE' },
      quantity: 5,
      capacity: 8,
      isJammed: false,
    },
    {
      slotCode: 'A2',
      item: { id: 'ITEM-2', name: 'Coca Cola', price: 45, category: 'BEVERAGE' },
      quantity: 6,
      capacity: 8,
      isJammed: false,
    },
    {
      slotCode: 'A3',
      item: { id: 'ITEM-3', name: 'Sparkling Water', price: 60, category: 'BEVERAGE' },
      quantity: 4,
      capacity: 8,
      isJammed: false,
    },
    {
      slotCode: 'B1',
      item: { id: 'ITEM-4', name: 'Lays Classic', price: 30, category: 'SNACK' },
      quantity: 7,
      capacity: 8,
      isJammed: false,
    },
    {
      slotCode: 'B2',
      item: { id: 'ITEM-5', name: 'Roasted Almonds', price: 90, category: 'SNACK' },
      quantity: 2,
      capacity: 8,
      isJammed: false,
    },
    {
      slotCode: 'B3',
      item: { id: 'ITEM-6', name: 'Dark Chocolate', price: 75, category: 'SNACK' },
      quantity: 0,
      capacity: 8,
      isJammed: false,
    },
  ];
}

export interface VendingMachineOptions {
  slots?: Slot[];
  paymentTtlMs?: number;
  selectionTtlMs?: number;
  maxItemsPerSession?: number;
}

export class VendingMachineEngine {
  private state: MachineStateName = 'IDLE';
  private slots: Map<string, Slot>;
  private session: VendingSession | null = null;
  private payment: PaymentAttempt | null = null;
  private lastFailureReason: string | null = null;
  private activeTransactionId: string | null = null;
  private lastDispensed: MachineSnapshot['lastDispensed'] = null;
  private expiredQrs: ExpiredQrRecord[] = [];
  private dlqRefunds: RefundRecord[] = [];
  private events: MachineEvent[] = [];

  private ordersDispensed = 0;
  private totalRevenue = 0;
  private failedPayments = 0;

  private sessionSeq = 100;
  private qrSeq = 1000;
  private txnSeq = 5000;
  private refundSeq = 900;
  private eventSeq = 1;

  private readonly paymentTtlMs: number;
  private readonly selectionTtlMs: number;
  private readonly maxItemsPerSession: number;

  constructor(options: VendingMachineOptions = {}) {
    const initialSlots = options.slots ?? createDefaultSlots();
    this.slots = new Map(
      initialSlots.map((s) => [s.slotCode, { ...s, item: { ...s.item } }]),
    );
    this.paymentTtlMs = options.paymentTtlMs ?? PAYMENT_TTL_MS;
    this.selectionTtlMs = options.selectionTtlMs ?? SELECTION_TTL_MS;
    this.maxItemsPerSession = options.maxItemsPerSession ?? MAX_ITEMS_PER_SESSION;
  }

  private recordEvent(
    from: MachineStateName,
    to: MachineStateName,
    action: string,
    detail: string,
    tone: EventTone = 'neutral',
    now = Date.now(),
  ) {
    this.events.unshift({
      id: this.eventSeq++,
      timestamp: now,
      from,
      to,
      action,
      detail,
      tone,
    });
    if (this.events.length > MAX_EVENTS) {
      this.events.length = MAX_EVENTS;
    }
  }

  private countSelectedInSlot(slotCode: string): number {
    if (!this.session) return 0;
    return this.session.slotCodes.filter((c) => c === slotCode).length;
  }

  private recalcSessionTotals() {
    if (!this.session) return;
    this.session.totalAmount = this.session.items.reduce((sum, item) => sum + item.price, 0);
  }

  private mintQrAttempt(attempt: number, now: number): PaymentAttempt {
    if (!this.session) {
      throw new InvalidTransitionError(this.state, 'mintQrAttempt', 'No active session');
    }
    const qrRef = `UPIQR${this.qrSeq++}`;
    const upiUri = buildUpiUri({
      qrRef,
      amount: this.session.totalAmount,
      sessionId: this.session.sessionId,
    });
    return {
      qrRef,
      upiUri,
      amount: this.session.totalAmount,
      attempt,
      status: 'PENDING',
      createdAt: now,
      expiresAt: now + this.paymentTtlMs,
    };
  }

  private queueDlqRefund(params: {
    qrRef: string;
    transactionId: string;
    amount: number;
    reason: RefundReason;
    detail: string;
    now: number;
  }): RefundRecord {
    const record: RefundRecord = {
      refundId: `RFD-${this.refundSeq++}`,
      qrRef: params.qrRef,
      transactionId: params.transactionId,
      amount: params.amount,
      reason: params.reason,
      detail: params.detail,
      status: 'DLQ_QUEUED',
      createdAt: params.now,
    };
    this.dlqRefunds.unshift(record);
    return record;
  }

  // --- Public State Operations ---

  selectSlot(slotCode: string, now = Date.now()): MachineSnapshot {
    if (this.state !== 'IDLE' && this.state !== 'ITEM_SELECTED') {
      throw new InvalidTransitionError(
        this.state,
        `selectSlot(${slotCode})`,
        this.state === 'MAINTENANCE'
          ? 'Machine is locked in MAINTENANCE mode.'
          : 'Finish or cancel the active payment/dispense flow first.',
      );
    }

    const slot = this.slots.get(slotCode);
    if (!slot) {
      throw new Error(`Unknown slot: ${slotCode}`);
    }
    if (slot.isJammed) {
      throw new Error(`Slot ${slotCode} (${slot.item.name}) is jammed and temporarily disabled.`);
    }
    if (slot.quantity <= 0) {
      throw new Error(`Slot ${slotCode} (${slot.item.name}) is out of stock.`);
    }

    if (this.state === 'IDLE') {
      const sessionId = `S${this.sessionSeq++}`;
      this.session = {
        sessionId,
        slotCodes: [slot.slotCode],
        items: [{ ...slot.item }],
        totalAmount: slot.item.price,
        status: 'SELECTING',
        createdAt: now,
        expiresAt: now + this.selectionTtlMs,
      };
      this.state = 'ITEM_SELECTED';
      this.lastFailureReason = null;
      this.payment = null;
      this.activeTransactionId = null;
      this.recordEvent(
        'IDLE',
        'ITEM_SELECTED',
        `selectSlot(${slot.slotCode})`,
        `Started ${sessionId} with ${slot.item.name} (₹${slot.item.price})`,
        'neutral',
        now,
      );
      return this.getSnapshot();
    }

    // Already in ITEM_SELECTED
    const session = this.session!;
    if (session.slotCodes.length >= this.maxItemsPerSession) {
      throw new Error(`Cart limit reached (max ${this.maxItemsPerSession} items per session).`);
    }
    const alreadySelected = this.countSelectedInSlot(slot.slotCode);
    if (alreadySelected >= slot.quantity) {
      throw new Error(`Only ${slot.quantity} left in slot ${slot.slotCode}.`);
    }

    session.slotCodes.push(slot.slotCode);
    session.items.push({ ...slot.item });
    session.expiresAt = now + this.selectionTtlMs;
    this.recalcSessionTotals();
    this.recordEvent(
      'ITEM_SELECTED',
      'ITEM_SELECTED',
      `selectSlot(${slot.slotCode})`,
      `Added ${slot.item.name} — cart total ₹${session.totalAmount}`,
      'neutral',
      now,
    );
    return this.getSnapshot();
  }

  removeSlotFromCart(slotCode: string, now = Date.now()): MachineSnapshot {
    if (this.state !== 'ITEM_SELECTED' || !this.session) {
      throw new InvalidTransitionError(this.state, `removeSlotFromCart(${slotCode})`);
    }
    const idx = this.session.slotCodes.lastIndexOf(slotCode);
    if (idx === -1) return this.getSnapshot();

    const [removedItem] = this.session.items.splice(idx, 1);
    this.session.slotCodes.splice(idx, 1);

    if (this.session.slotCodes.length === 0) {
      const sid = this.session.sessionId;
      this.session = null;
      this.state = 'IDLE';
      this.recordEvent(
        'ITEM_SELECTED',
        'IDLE',
        `remove(${slotCode})`,
        `Cart emptied (${sid}) — returned to IDLE`,
        'neutral',
        now,
      );
      return this.getSnapshot();
    }

    this.recalcSessionTotals();
    this.recordEvent(
      'ITEM_SELECTED',
      'ITEM_SELECTED',
      `remove(${slotCode})`,
      `Removed ${removedItem.name} — cart total ₹${this.session.totalAmount}`,
      'neutral',
      now,
    );
    return this.getSnapshot();
  }

  proceedToPay(now = Date.now()): MachineSnapshot {
    if (this.state !== 'ITEM_SELECTED' || !this.session) {
      throw new InvalidTransitionError(this.state, 'proceedToPay(UPI_QR)');
    }

    this.session.status = 'PAYMENT_PENDING';
    this.session.expiresAt = now + this.paymentTtlMs;
    this.lastFailureReason = null;
    this.payment = this.mintQrAttempt(1, now);
    this.state = 'PAYMENT';
    this.recordEvent(
      'ITEM_SELECTED',
      'PAYMENT',
      'proceedToPay(UPI_QR)',
      `Generated dynamic QR ${this.payment.qrRef} for ₹${this.payment.amount}`,
      'neutral',
      now,
    );
    return this.getSnapshot();
  }

  regenerateQr(now = Date.now()): MachineSnapshot {
    if (this.state !== 'PAYMENT' || !this.session || !this.payment) {
      throw new InvalidTransitionError(this.state, 'regenerateQr()');
    }

    const nextAttempt = this.payment.attempt + 1;
    this.payment = this.mintQrAttempt(nextAttempt, now);
    this.lastFailureReason = null;
    this.session.status = 'PAYMENT_PENDING';
    this.session.expiresAt = now + this.paymentTtlMs;
    this.recordEvent(
      'PAYMENT',
      'PAYMENT',
      'regenerateQr()',
      `Attempt #${nextAttempt}: issued fresh QR ${this.payment.qrRef}`,
      'neutral',
      now,
    );
    return this.getSnapshot();
  }

  handlePaymentSuccess(transactionId?: string, now = Date.now()): MachineSnapshot {
    if (this.state !== 'PAYMENT' || !this.session || !this.payment) {
      throw new InvalidTransitionError(this.state, 'handlePaymentSuccess()');
    }

    const txnId = transactionId ?? `TXN-UPI-${this.txnSeq++}`;
    this.payment.status = 'CAPTURED';
    this.payment.transactionId = txnId;
    this.lastFailureReason = null;
    this.session.status = 'PAID';
    this.activeTransactionId = txnId;
    this.state = 'DISPENSING';
    this.recordEvent(
      'PAYMENT',
      'DISPENSING',
      'handlePaymentSuccess()',
      `UPI webhook confirmed ${txnId} (₹${this.payment.amount})`,
      'success',
      now,
    );
    return this.getSnapshot();
  }

  handlePaymentFailure(reason = 'UPI_TIMEOUT', now = Date.now()): MachineSnapshot {
    if (this.state !== 'PAYMENT' || !this.session || !this.payment) {
      throw new InvalidTransitionError(this.state, 'handlePaymentFailure()');
    }

    this.failedPayments += 1;
    this.payment.status = 'FAILED';
    this.payment.failureReason = reason;
    this.lastFailureReason = reason;
    this.session.status = 'PAYMENT_PENDING';
    this.recordEvent(
      'PAYMENT',
      'PAYMENT',
      'handlePaymentFailure()',
      `Gateway reported ${reason} — staying in PAYMENT for retry`,
      'warning',
      now,
    );
    return this.getSnapshot();
  }

  cancel(now = Date.now()): MachineSnapshot {
    if (this.state === 'ITEM_SELECTED') {
      const sid = this.session?.sessionId ?? '';
      if (this.session) this.session.status = 'CANCELLED';
      this.session = null;
      this.lastFailureReason = null;
      this.state = 'IDLE';
      this.recordEvent(
        'ITEM_SELECTED',
        'IDLE',
        'cancel()',
        `Cancelled session ${sid} — returned to IDLE`,
        'neutral',
        now,
      );
      return this.getSnapshot();
    }

    if (this.state === 'PAYMENT') {
      this.payment = null;
      this.lastFailureReason = null;
      if (this.session) {
        this.session.status = 'SELECTING';
        this.session.expiresAt = now + this.selectionTtlMs;
      }
      this.state = 'ITEM_SELECTED';
      this.recordEvent(
        'PAYMENT',
        'ITEM_SELECTED',
        'cancel()',
        'Aborted UPI screen — back to cart (items preserved)',
        'neutral',
        now,
      );
      return this.getSnapshot();
    }

    throw new InvalidTransitionError(this.state, 'cancel()');
  }

  onTimeout(now = Date.now()): MachineSnapshot {
    if (this.state === 'ITEM_SELECTED') {
      const sid = this.session?.sessionId ?? '';
      if (this.session) this.session.status = 'EXPIRED';
      this.session = null;
      this.lastFailureReason = null;
      this.state = 'IDLE';
      this.recordEvent(
        'ITEM_SELECTED',
        'IDLE',
        'onTimeout()',
        `Session ${sid} timed out during selection`,
        'warning',
        now,
      );
      return this.getSnapshot();
    }

    if (this.state === 'PAYMENT' && this.payment && this.session) {
      const qrRef = this.payment.qrRef;
      const amount = this.payment.amount;
      const sid = this.session.sessionId;
      this.payment.status = 'EXPIRED';
      this.expiredQrs.unshift({
        qrRef,
        sessionId: sid,
        amount,
        expiredAt: now,
        lateCaptured: false,
      });
      if (this.expiredQrs.length > 5) {
        this.expiredQrs.length = 5;
      }
      this.session.status = 'EXPIRED';
      this.session = null;
      this.payment = null;
      this.lastFailureReason = null;
      this.state = 'IDLE';
      this.recordEvent(
        'PAYMENT',
        'IDLE',
        'onTimeout()',
        `QR ${qrRef} expired (₹${amount}) — session closed`,
        'warning',
        now,
      );
      return this.getSnapshot();
    }

    throw new InvalidTransitionError(this.state, 'onTimeout()');
  }

  /**
   * Simulates a late UPI capture webhook arriving after the QR session already timed out.
   * Machine stays safe (does not dispense); refund is buffered in the DLQ automatically.
   */
  simulateLateCapture(qrRef: string, now = Date.now()): MachineSnapshot {
    const expired = this.expiredQrs.find((q) => q.qrRef === qrRef);
    if (!expired) {
      throw new Error(`No expired QR found for ref ${qrRef}`);
    }
    if (expired.lateCaptured) {
      throw new Error(`Late capture for ${qrRef} was already processed.`);
    }

    expired.lateCaptured = true;
    const txnId = `TXN-LATE-${this.txnSeq++}`;
    const refund = this.queueDlqRefund({
      qrRef: expired.qrRef,
      transactionId: txnId,
      amount: expired.amount,
      reason: 'LATE_CAPTURE',
      detail: `Orphaned UPI capture ${txnId} after session ${expired.sessionId} expired`,
      now,
    });
    this.recordEvent(
      this.state,
      this.state,
      'lateCaptureWebhook()',
      `Buffered ${refund.refundId} (₹${refund.amount}) in DLQ for expired QR ${qrRef}`,
      'error',
      now,
    );
    return this.getSnapshot();
  }

  onDispenseSuccess(now = Date.now()): MachineSnapshot {
    if (this.state !== 'DISPENSING' || !this.session || !this.activeTransactionId) {
      throw new InvalidTransitionError(this.state, 'onDispenseSuccess()');
    }

    const dispensedItems = this.session.items.map((i) => ({ ...i }));
    const dispensedCodes = [...this.session.slotCodes];
    for (const code of dispensedCodes) {
      const slot = this.slots.get(code);
      if (slot && slot.quantity > 0) {
        slot.quantity -= 1;
      }
    }

    const amount = this.session.totalAmount;
    const txnId = this.activeTransactionId;
    this.ordersDispensed += 1;
    this.totalRevenue += amount;
    this.lastDispensed = {
      items: dispensedItems,
      slotCodes: dispensedCodes,
      transactionId: txnId,
      at: now,
    };

    this.session.status = 'COMPLETED';
    this.session = null;
    this.payment = null;
    this.activeTransactionId = null;
    this.state = 'IDLE';
    this.recordEvent(
      'DISPENSING',
      'IDLE',
      'onDispenseSuccess()',
      `Released [${dispensedCodes.join(', ')}] · ${txnId} · +₹${amount}`,
      'success',
      now,
    );
    return this.getSnapshot();
  }

  onDispenseFailed(reason = 'Spiral actuator jammed', now = Date.now()): MachineSnapshot {
    if (this.state !== 'DISPENSING' || !this.session || !this.activeTransactionId) {
      throw new InvalidTransitionError(this.state, 'onDispenseFailed()');
    }

    const jammedCode = this.session.slotCodes[0];
    const slot = this.slots.get(jammedCode);
    if (slot) {
      slot.isJammed = true;
    }

    const amount = this.session.totalAmount;
    const qrRef = this.payment?.qrRef ?? 'UNKNOWN-QR';
    const txnId = this.activeTransactionId;
    const refund = this.queueDlqRefund({
      qrRef,
      transactionId: txnId,
      amount,
      reason: 'DISPENSE_JAM',
      detail: `Slot ${jammedCode} jam (${reason}) — auto-refund queued for ${txnId}`,
      now,
    });

    this.session.status = 'CANCELLED';
    this.session = null;
    this.payment = null;
    this.activeTransactionId = null;
    this.state = 'IDLE';
    this.recordEvent(
      'DISPENSING',
      'IDLE',
      'onDispenseFailed()',
      `Jam on ${jammedCode} — queued ${refund.refundId} (₹${amount}) in DLQ`,
      'error',
      now,
    );
    return this.getSnapshot();
  }

  enterMaintenance(now = Date.now()): MachineSnapshot {
    if (this.state !== 'IDLE') {
      throw new InvalidTransitionError(
        this.state,
        'enterMaintenance()',
        'Machine must be IDLE before entering maintenance mode.',
      );
    }

    this.state = 'MAINTENANCE';
    this.recordEvent(
      'IDLE',
      'MAINTENANCE',
      'enterMaintenance()',
      'Technician lock engaged — customer transactions blocked',
      'warning',
      now,
    );
    return this.getSnapshot();
  }

  exitMaintenance(now = Date.now()): MachineSnapshot {
    if (this.state !== 'MAINTENANCE') {
      throw new InvalidTransitionError(this.state, 'exitMaintenance()');
    }

    this.state = 'IDLE';
    this.recordEvent(
      'MAINTENANCE',
      'IDLE',
      'exitMaintenance()',
      'Diagnostics cleared — machine back online',
      'success',
      now,
    );
    return this.getSnapshot();
  }

  restockSlot(slotCode: string, qty?: number, now = Date.now()): MachineSnapshot {
    if (this.state !== 'MAINTENANCE') {
      throw new InvalidTransitionError(
        this.state,
        `restockSlot(${slotCode})`,
        'Enter MAINTENANCE mode to restock inventory.',
      );
    }
    const slot = this.slots.get(slotCode);
    if (!slot) throw new Error(`Unknown slot: ${slotCode}`);

    const addQty = qty ?? slot.capacity - slot.quantity;
    if (addQty <= 0) return this.getSnapshot();
    slot.quantity = Math.min(slot.capacity, slot.quantity + addQty);
    this.recordEvent(
      'MAINTENANCE',
      'MAINTENANCE',
      `restockSlot(${slotCode})`,
      `Restocked ${slot.item.name} to ${slot.quantity}/${slot.capacity}`,
      'success',
      now,
    );
    return this.getSnapshot();
  }

  restockAll(now = Date.now()): MachineSnapshot {
    if (this.state !== 'MAINTENANCE') {
      throw new InvalidTransitionError(this.state, 'restockAll()');
    }
    for (const slot of this.slots.values()) {
      slot.quantity = slot.capacity;
      slot.isJammed = false;
    }
    this.recordEvent(
      'MAINTENANCE',
      'MAINTENANCE',
      'restockAll()',
      'Refilled all slots to full capacity and cleared jams',
      'success',
      now,
    );
    return this.getSnapshot();
  }

  toggleSlotJam(slotCode: string, now = Date.now()): MachineSnapshot {
    if (this.state !== 'MAINTENANCE') {
      throw new InvalidTransitionError(this.state, `toggleSlotJam(${slotCode})`);
    }
    const slot = this.slots.get(slotCode);
    if (!slot) throw new Error(`Unknown slot: ${slotCode}`);
    slot.isJammed = !slot.isJammed;
    this.recordEvent(
      'MAINTENANCE',
      'MAINTENANCE',
      `toggleJam(${slotCode})`,
      slot.isJammed ? `Marked ${slotCode} jammed` : `Cleared jam on ${slotCode}`,
      slot.isJammed ? 'warning' : 'success',
      now,
    );
    return this.getSnapshot();
  }

  getSnapshot(): MachineSnapshot {
    return {
      state: this.state,
      slots: Array.from(this.slots.values()).map((s) => ({
        ...s,
        item: { ...s.item },
      })),
      session: this.session
        ? {
            ...this.session,
            slotCodes: [...this.session.slotCodes],
            items: this.session.items.map((i) => ({ ...i })),
          }
        : null,
      payment: this.payment ? { ...this.payment } : null,
      lastFailureReason: this.lastFailureReason,
      activeTransactionId: this.activeTransactionId,
      lastDispensed: this.lastDispensed
        ? {
            ...this.lastDispensed,
            items: this.lastDispensed.items.map((i) => ({ ...i })),
            slotCodes: [...this.lastDispensed.slotCodes],
          }
        : null,
      expiredQrs: this.expiredQrs.map((q) => ({ ...q })),
      dlqRefunds: this.dlqRefunds.map((r) => ({ ...r })),
      events: this.events.map((e) => ({ ...e })),
      metrics: {
        ordersDispensed: this.ordersDispensed,
        totalRevenue: this.totalRevenue,
        failedPayments: this.failedPayments,
        dlqRefundCount: this.dlqRefunds.length,
      },
    };
  }
}
