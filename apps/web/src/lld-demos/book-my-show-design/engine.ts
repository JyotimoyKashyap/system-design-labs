export type SeatTier = 'RECLINER' | 'PREMIUM' | 'STANDARD';
export type SeatStatus = 'AVAILABLE' | 'LOCKED' | 'BOOKED';
export type BookingStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
export type PaymentMethod = 'UPI' | 'CARD';

export interface DemoUser {
  id: number;
  name: string;
  shortLabel: string;
}

export interface ShowInfo {
  id: number;
  movieTitle: string;
  screenName: string;
  showTime: string;
  basePrice: number;
}

export interface SeatDefinition {
  id: number;
  row: string;
  col: number;
  label: string;
  tier: SeatTier;
  multiplier: number;
}

export interface SeatLock {
  userId: number;
  lockedAt: number;
  expiresAt: number;
}

export interface SeatView {
  id: number;
  row: string;
  col: number;
  label: string;
  tier: SeatTier;
  price: number;
  status: SeatStatus;
  lockedByUserId: number | null;
  lockExpiresAt: number | null;
}

export interface BookingRecord {
  id: number;
  reference: string;
  userId: number;
  showId: number;
  seatIds: number[];
  seatLabels: string[];
  totalAmount: number;
  status: BookingStatus;
  paymentMethod: PaymentMethod | null;
  createdAt: number;
  expiresAt: number;
}

export class SeatUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeatUnavailableError';
  }
}

export class SeatLockExpiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeatLockExpiredError';
  }
}

export class BookingNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BookingNotFoundError';
  }
}

export const DEMO_USERS: DemoUser[] = [
  { id: 1, name: 'You (User A)', shortLabel: 'A' },
  { id: 2, name: 'Rival (User B)', shortLabel: 'B' },
];

export const DEFAULT_HOLD_TTL_MS = 30_000;
export const MAX_SEATS_PER_BOOKING = 4;

const TIER_CONFIG: Array<{ row: string; tier: SeatTier; multiplier: number }> = [
  { row: 'A', tier: 'RECLINER', multiplier: 2.0 },
  { row: 'B', tier: 'PREMIUM', multiplier: 1.5 },
  { row: 'C', tier: 'STANDARD', multiplier: 1.0 },
  { row: 'D', tier: 'STANDARD', multiplier: 1.0 },
];

const SEATS_PER_ROW = 8;

function createSeatDefinitions(): SeatDefinition[] {
  const seats: SeatDefinition[] = [];
  let nextId = 1;
  for (const cfg of TIER_CONFIG) {
    for (let col = 1; col <= SEATS_PER_ROW; col++) {
      seats.push({
        id: nextId++,
        row: cfg.row,
        col,
        label: `${cfg.row}${col}`,
        tier: cfg.tier,
        multiplier: cfg.multiplier,
      });
    }
  }
  return seats;
}

const DEFAULT_SHOWS: ShowInfo[] = [
  {
    id: 1,
    movieTitle: 'Interstellar',
    screenName: 'IMAX Screen 1',
    showTime: '19:30',
    basePrice: 250,
  },
  {
    id: 2,
    movieTitle: 'Dune: Part Two',
    screenName: 'Audi 2 · Atmos',
    showTime: '21:15',
    basePrice: 220,
  },
];

// Pre-booked seat IDs per show so auditoriums feel realistic on initial load
const INITIAL_BOOKED_SEATS: Record<number, number[]> = {
  1: [12, 13, 20, 21], // B4, B5, C4, C5
  2: [4, 5, 19], // A4, A5, C3
};

/**
 * Mirrors InMemorySeatLockProvider.java:
 * - Canonical seat ID sorting before acquiring locks
 * - Atomic all-or-nothing hold check
 * - Lazy TTL evaluation without a background sweeper
 */
export class InMemorySeatLockProvider {
  private locks = new Map<string, SeatLock>();

  private key(showId: number, seatId: number): string {
    return `${showId}:${seatId}`;
  }

  lockSeats(
    showId: number,
    seatIds: number[],
    userId: number,
    ttlMs: number,
    nowMs: number = Date.now(),
  ): { acquired: boolean; conflictSeatId: number | null; lockedByUserId: number | null } {
    if (!seatIds || seatIds.length === 0) {
      return { acquired: false, conflictSeatId: null, lockedByUserId: null };
    }

    // Canonical lock ordering (sorted unique seat IDs)
    const canonicalIds = Array.from(new Set(seatIds)).sort((a, b) => a - b);

    // Check all seats before writing any lock (all-or-nothing)
    for (const seatId of canonicalIds) {
      const existing = this.locks.get(this.key(showId, seatId));
      if (existing && existing.expiresAt > nowMs) {
        return {
          acquired: false,
          conflictSeatId: seatId,
          lockedByUserId: existing.userId,
        };
      }
    }

    const newLock: SeatLock = {
      userId,
      lockedAt: nowMs,
      expiresAt: nowMs + ttlMs,
    };

    for (const seatId of canonicalIds) {
      this.locks.set(this.key(showId, seatId), newLock);
    }

    return { acquired: true, conflictSeatId: null, lockedByUserId: null };
  }

  validateLock(showId: number, seatIds: number[], userId: number, nowMs: number = Date.now()): boolean {
    for (const seatId of seatIds) {
      const lock = this.locks.get(this.key(showId, seatId));
      if (!lock || lock.userId !== userId || lock.expiresAt <= nowMs) {
        return false;
      }
    }
    return true;
  }

  unlockSeats(showId: number, seatIds: number[], userId: number): void {
    for (const seatId of seatIds) {
      const k = this.key(showId, seatId);
      const lock = this.locks.get(k);
      if (lock && lock.userId === userId) {
        this.locks.delete(k);
      }
    }
  }

  getActiveLock(showId: number, seatId: number, nowMs: number = Date.now()): SeatLock | null {
    const k = this.key(showId, seatId);
    const lock = this.locks.get(k);
    if (!lock) return null;
    if (lock.expiresAt <= nowMs) {
      // Lazy eviction on read
      this.locks.delete(k);
      return null;
    }
    return lock;
  }
}

/**
 * Mirrors BookingServiceImpl.java for interactive browser simulation.
 */
export class TicketingEngine {
  private readonly shows: ShowInfo[];
  private readonly seats: SeatDefinition[];
  private readonly bookedSeats = new Map<number, Set<number>>();
  private readonly bookings = new Map<number, BookingRecord>();
  private readonly lockProvider = new InMemorySeatLockProvider();
  private readonly holdTtlMs: number;
  private nextBookingId = 1;
  private refCounter = 1042;

  constructor(options: { holdTtlMs?: number } = {}) {
    this.holdTtlMs = options.holdTtlMs ?? DEFAULT_HOLD_TTL_MS;
    this.shows = DEFAULT_SHOWS.map((s) => ({ ...s }));
    this.seats = createSeatDefinitions();

    for (const show of this.shows) {
      this.bookedSeats.set(show.id, new Set(INITIAL_BOOKED_SEATS[show.id] ?? []));
    }
  }

  getShows(): ShowInfo[] {
    return this.shows.map((s) => ({ ...s }));
  }

  getUserName(userId: number): string {
    return DEMO_USERS.find((u) => u.id === userId)?.name ?? `User ${userId}`;
  }

  getSeatLayout(showId: number, nowMs: number = Date.now()): SeatView[] {
    const show = this.shows.find((s) => s.id === showId);
    if (!show) {
      throw new IllegalShowError(`Show ${showId} not found`);
    }
    const permanentlyBooked = this.bookedSeats.get(showId) ?? new Set<number>();

    return this.seats.map((seat) => {
      const price = Math.round(show.basePrice * seat.multiplier);
      if (permanentlyBooked.has(seat.id)) {
        return {
          ...seat,
          price,
          status: 'BOOKED',
          lockedByUserId: null,
          lockExpiresAt: null,
        };
      }

      const activeLock = this.lockProvider.getActiveLock(showId, seat.id, nowMs);
      if (activeLock) {
        return {
          ...seat,
          price,
          status: 'LOCKED',
          lockedByUserId: activeLock.userId,
          lockExpiresAt: activeLock.expiresAt,
        };
      }

      return {
        ...seat,
        price,
        status: 'AVAILABLE',
        lockedByUserId: null,
        lockExpiresAt: null,
      };
    });
  }

  getBooking(bookingId: number, nowMs: number = Date.now()): BookingRecord | null {
    const booking = this.bookings.get(bookingId);
    if (!booking) return null;
    if (booking.status === 'PENDING' && booking.expiresAt <= nowMs) {
      booking.status = 'EXPIRED';
    }
    return { ...booking, seatIds: [...booking.seatIds], seatLabels: [...booking.seatLabels] };
  }

  holdSeats(showId: number, seatIds: number[], userId: number, nowMs: number = Date.now()): BookingRecord {
    const show = this.shows.find((s) => s.id === showId);
    if (!show) {
      throw new Error(`Invalid showId: ${showId}`);
    }

    const canonicalSeatIds = Array.from(new Set(seatIds)).sort((a, b) => a - b);
    if (canonicalSeatIds.length === 0) {
      throw new SeatUnavailableError('Select at least one seat to hold.');
    }
    if (canonicalSeatIds.length > MAX_SEATS_PER_BOOKING) {
      throw new SeatUnavailableError(
        `You can select at most ${MAX_SEATS_PER_BOOKING} seats per booking.`,
      );
    }

    const permanentlyBooked = this.bookedSeats.get(showId) ?? new Set<number>();
    const selectedSeats: SeatDefinition[] = [];

    for (const id of canonicalSeatIds) {
      const def = this.seats.find((s) => s.id === id);
      if (!def) {
        throw new SeatUnavailableError(`Seat #${id} does not exist.`);
      }
      if (permanentlyBooked.has(id)) {
        throw new SeatUnavailableError(`Seat ${def.label} is already permanently booked.`);
      }
      selectedSeats.push(def);
    }

    const lockResult = this.lockProvider.lockSeats(showId, canonicalSeatIds, userId, this.holdTtlMs, nowMs);
    if (!lockResult.acquired) {
      const conflictSeat = this.seats.find((s) => s.id === lockResult.conflictSeatId);
      const seatLabel = conflictSeat ? conflictSeat.label : `#${lockResult.conflictSeatId}`;
      const ownerName =
        lockResult.lockedByUserId === userId
          ? 'you in another pending hold'
          : this.getUserName(lockResult.lockedByUserId ?? 0);
      throw new SeatUnavailableError(`Seat ${seatLabel} is currently held by ${ownerName}.`);
    }

    const totalAmount = selectedSeats.reduce(
      (sum, seat) => sum + Math.round(show.basePrice * seat.multiplier),
      0,
    );

    const id = this.nextBookingId++;
    const refHex = (this.refCounter++ * 2654435761).toString(16).slice(-6).toUpperCase().padStart(6, '0');

    const booking: BookingRecord = {
      id,
      reference: `BMS-${refHex}`,
      userId,
      showId,
      seatIds: canonicalSeatIds,
      seatLabels: selectedSeats.map((s) => s.label),
      totalAmount,
      status: 'PENDING',
      paymentMethod: null,
      createdAt: nowMs,
      expiresAt: nowMs + this.holdTtlMs,
    };

    this.bookings.set(id, booking);
    return { ...booking, seatIds: [...booking.seatIds], seatLabels: [...booking.seatLabels] };
  }

  confirmBooking(
    bookingId: number,
    userId: number,
    paymentMethod: PaymentMethod,
    nowMs: number = Date.now(),
  ): BookingRecord {
    const booking = this.bookings.get(bookingId);
    if (!booking) {
      throw new BookingNotFoundError(`Booking #${bookingId} not found.`);
    }
    if (booking.userId !== userId) {
      throw new Error('Cannot confirm another user’s booking.');
    }
    if (booking.status !== 'PENDING') {
      throw new SeatLockExpiredError(`Booking ${booking.reference} is already ${booking.status}.`);
    }

    const lockStillValid =
      booking.expiresAt > nowMs &&
      this.lockProvider.validateLock(booking.showId, booking.seatIds, userId, nowMs);

    if (!lockStillValid) {
      booking.status = 'EXPIRED';
      throw new SeatLockExpiredError(
        `Hold expired for ${booking.reference} — seats were automatically released.`,
      );
    }

    const permanentlyBooked = this.bookedSeats.get(booking.showId) ?? new Set<number>();
    for (const seatId of booking.seatIds) {
      permanentlyBooked.add(seatId);
    }
    this.bookedSeats.set(booking.showId, permanentlyBooked);

    booking.status = 'CONFIRMED';
    booking.paymentMethod = paymentMethod;

    this.lockProvider.unlockSeats(booking.showId, booking.seatIds, userId);

    return { ...booking, seatIds: [...booking.seatIds], seatLabels: [...booking.seatLabels] };
  }

  cancelBooking(bookingId: number, userId: number): BookingRecord {
    const booking = this.bookings.get(bookingId);
    if (!booking) {
      throw new BookingNotFoundError(`Booking #${bookingId} not found.`);
    }
    if (booking.userId !== userId) {
      throw new Error('Cannot cancel another user’s booking.');
    }
    if (booking.status === 'CANCELLED' || booking.status === 'EXPIRED') {
      return { ...booking, seatIds: [...booking.seatIds], seatLabels: [...booking.seatLabels] };
    }

    if (booking.status === 'PENDING') {
      this.lockProvider.unlockSeats(booking.showId, booking.seatIds, userId);
    } else if (booking.status === 'CONFIRMED') {
      const permanentlyBooked = this.bookedSeats.get(booking.showId);
      if (permanentlyBooked) {
        for (const seatId of booking.seatIds) {
          permanentlyBooked.delete(seatId);
        }
      }
    }

    booking.status = 'CANCELLED';
    return { ...booking, seatIds: [...booking.seatIds], seatLabels: [...booking.seatLabels] };
  }
}

class IllegalShowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IllegalShowError';
  }
}
