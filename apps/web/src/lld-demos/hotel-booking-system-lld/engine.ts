/**
 * Pure TypeScript simulation engine mirroring HotelBookingSystemLLD (Java 21 + Spring Boot):
 * - Unified Owner -> Property -> RoomType -> RoomInventory (per-night optimistic lock version)
 * - Half-open stay intervals [checkIn, checkOut)
 * - Composable PropertyFilter search pipeline (Query, Dates, Capacity, Price, Star, Amenities)
 * - Idempotent Payment strategies (CARD | UPI | WALLET) with replay protection
 * - Deterministic TieredCancellationPolicy matching docs/cancellation-lld.md
 */

export type BookingStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'PAYMENT_FAILED' | 'CANCELLED';
export type PaymentMethod = 'CARD' | 'UPI' | 'WALLET';
export type PaymentStatus = 'SUCCEEDED' | 'FAILED';
export type EventTone = 'neutral' | 'success' | 'warning' | 'error';

export class ConflictError extends Error {
  readonly code: number;
  constructor(message: string, code = 409) {
    super(message);
    this.name = 'ConflictError';
    this.code = code;
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export interface RoomType {
  id: string;
  propertyId: string;
  name: string;
  maxGuests: number;
  totalInventory: number;
  basePricePerNight: number;
  amenities: string[];
}

export interface Property {
  id: string;
  ownerId: string;
  name: string;
  city: string;
  locality: string;
  starRating: number;
  amenities: string[];
  roomTypes: RoomType[];
}

export interface InventoryRow {
  roomTypeId: string;
  stayDate: string; // YYYY-MM-DD
  bookedRooms: number;
  version: number; // Optimistic lock @Version
}

export interface GuestSnapshot {
  name: string;
  email?: string;
  isPrimary: boolean;
}

export interface PaymentRecord {
  id: string;
  bookingId: string;
  idempotencyKey: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  gatewayReference: string;
  processedAt: string;
}

export interface RefundCalculation {
  refundAmount: number;
  refundPercentage: number;
  policyApplied: string;
}

export interface CancellationRecord {
  bookingId: string;
  reason: string;
  cancellationDate: string;
  refundAmount: number;
  refundPercentage: number;
  policyApplied: string;
  inventoryReleased: boolean;
}

export interface Booking {
  id: string;
  propertyId: string;
  propertyName: string;
  roomTypeId: string;
  roomTypeName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  roomsBooked: number;
  guests: GuestSnapshot[];
  totalAmount: number;
  status: BookingStatus;
  version: number;
  defaultIdempotencyKey: string;
  payments: PaymentRecord[];
  cancellation?: CancellationRecord;
  createdAt: string;
}

export interface SearchCriteria {
  q?: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms?: number;
  maxPrice?: number;
  minStarRating?: number;
  amenities?: string[];
}

export interface SearchResult {
  property: Property;
  roomType: RoomType;
  nights: number;
  minAvailableRooms: number;
  estimatedTotal: number;
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  kind:
    | 'INVENTORY_HOLD'
    | 'OPTIMISTIC_CONFLICT'
    | 'PAYMENT_SUCCEEDED'
    | 'PAYMENT_FAILED'
    | 'IDEMPOTENT_REPLAY'
    | 'CANCELLATION'
    | 'SYSTEM';
  tone: EventTone;
  message: string;
  detail?: string;
}

export const CALENDAR_DATES: string[] = [
  '2027-01-01',
  '2027-01-02',
  '2027-01-03',
  '2027-01-04',
  '2027-01-05',
  '2027-01-06',
  '2027-01-07',
  '2027-01-08',
  '2027-01-09',
  '2027-01-10',
];

export const ALL_AMENITIES = ['WiFi', 'Breakfast', 'Pool', 'Spa', 'Parking', 'Workspace'] as const;

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function diffDays(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00Z`);
  const toMs = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Half-open stay interval [checkIn, checkOut):
 * A guest checking out on 2027-01-04 does NOT occupy the night of 2027-01-04.
 */
export function expandStayNights(checkIn: string, checkOut: string): string[] {
  const nightsCount = diffDays(checkIn, checkOut);
  if (nightsCount <= 0) {
    throw new ValidationError('checkOut must be strictly after checkIn (half-open interval [checkIn, checkOut)).');
  }
  const startMs = Date.parse(`${checkIn}T00:00:00Z`);
  const nights: string[] = [];
  for (let i = 0; i < nightsCount; i++) {
    nights.push(new Date(startMs + i * 86_400_000).toISOString().slice(0, 10));
  }
  return nights;
}

/**
 * Exact mirror of TieredCancellationPolicy.java documented in docs/cancellation-lld.md
 */
export function evaluateCancellationPolicy(booking: Pick<Booking, 'status' | 'checkIn' | 'totalAmount'>, cancellationDate: string): RefundCalculation {
  if (booking.status === 'PENDING_PAYMENT') {
    return {
      refundAmount: 0,
      refundPercentage: 0,
      policyApplied: 'UNPAID_BOOKING_NO_REFUND',
    };
  }
  const daysBeforeCheckIn = diffDays(cancellationDate, booking.checkIn);
  if (daysBeforeCheckIn >= 7) {
    return {
      refundAmount: roundMoney(booking.totalAmount),
      refundPercentage: 100,
      policyApplied: 'FREE_CANCELLATION_7_PLUS_DAYS',
    };
  }
  if (daysBeforeCheckIn >= 1) {
    return {
      refundAmount: roundMoney(booking.totalAmount * 0.8),
      refundPercentage: 80,
      policyApplied: '20_PERCENT_FEE_WITHIN_7_DAYS',
    };
  }
  return {
    refundAmount: 0,
    refundPercentage: 0,
    policyApplied: 'NO_REFUND_WITHIN_24_HOURS',
  };
}

function seedProperties(): Property[] {
  return [
    {
      id: 'prop-cedar',
      ownerId: 'owner-horizon',
      name: 'The Cedar House',
      city: 'Bengaluru',
      locality: 'Indiranagar',
      starRating: 5,
      amenities: ['WiFi', 'Breakfast', 'Pool', 'Workspace'],
      roomTypes: [
        {
          id: 'rt-cedar-king',
          propertyId: 'prop-cedar',
          name: 'Deluxe King',
          maxGuests: 2,
          totalInventory: 2,
          basePricePerNight: 140,
          amenities: ['WiFi', 'Workspace'],
        },
        {
          id: 'rt-cedar-suite',
          propertyId: 'prop-cedar',
          name: 'Corner Suite',
          maxGuests: 4,
          totalInventory: 1,
          basePricePerNight: 240,
          amenities: ['WiFi', 'Breakfast', 'Workspace'],
        },
      ],
    },
    {
      id: 'prop-harbor',
      ownerId: 'owner-horizon',
      name: 'Harborview Residency',
      city: 'Goa',
      locality: 'Panaji',
      starRating: 4,
      amenities: ['WiFi', 'Pool', 'Spa', 'Parking'],
      roomTypes: [
        {
          id: 'rt-harbor-sea',
          propertyId: 'prop-harbor',
          name: 'Sea Breeze Room',
          maxGuests: 3,
          totalInventory: 3,
          basePricePerNight: 115,
          amenities: ['WiFi', 'Pool'],
        },
      ],
    },
    {
      id: 'prop-pine',
      ownerId: 'owner-alpine',
      name: 'Pinecrest Inn',
      city: 'Shillong',
      locality: 'Laitumkhrah',
      starRating: 4,
      amenities: ['WiFi', 'Breakfast', 'Parking'],
      roomTypes: [
        {
          id: 'rt-pine-loft',
          propertyId: 'prop-pine',
          name: 'Attic Loft',
          maxGuests: 2,
          totalInventory: 2,
          basePricePerNight: 85,
          amenities: ['WiFi', 'Breakfast'],
        },
      ],
    },
  ];
}

export class HotelBookingEngine {
  properties: Property[] = [];
  inventory: Map<string, InventoryRow> = new Map();
  bookings: Booking[] = [];
  paymentsByKey: Map<string, PaymentRecord> = new Map();
  events: AuditEvent[] = [];

  conflictsPrevented = 0;
  idempotentReplays = 0;

  private seq = 1;

  constructor() {
    this.reset();
  }

  private invKey(roomTypeId: string, stayDate: string): string {
    return `${roomTypeId}::${stayDate}`;
  }

  private nextId(prefix: string): string {
    return `${prefix}-${String(this.seq++).padStart(3, '0')}`;
  }

  private log(kind: AuditEvent['kind'], tone: EventTone, message: string, detail?: string): void {
    const now = new Date().toLocaleTimeString('en-US', { hour12: false });
    this.events.unshift({
      id: this.nextId('evt'),
      timestamp: now,
      kind,
      tone,
      message,
      detail,
    });
    if (this.events.length > 40) this.events.length = 40;
  }

  reset(): void {
    this.properties = seedProperties();
    this.inventory = new Map();
    this.bookings = [];
    this.paymentsByKey = new Map();
    this.events = [];
    this.conflictsPrevented = 0;
    this.idempotentReplays = 0;
    this.seq = 1;

    for (const prop of this.properties) {
      for (const rt of prop.roomTypes) {
        for (const stayDate of CALENDAR_DATES) {
          this.inventory.set(this.invKey(rt.id, stayDate), {
            roomTypeId: rt.id,
            stayDate,
            bookedRooms: 0,
            version: 1,
          });
        }
      }
    }

    // Seed one confirmed booking on Cedar Corner Suite (2027-01-03..2027-01-05)
    // so visitors immediately see half-open checkout availability and cancellation tiers.
    const demoBooking = this.createBooking({
      roomTypeId: 'rt-cedar-suite',
      checkIn: '2027-01-08',
      checkOut: '2027-01-10',
      roomsRequested: 1,
      guests: [
        { name: 'Aarav Sen', email: 'aarav@example.com', isPrimary: true },
        { name: 'Maya Sen', isPrimary: false },
      ],
    });
    this.processPayment(demoBooking.id, 'UPI', demoBooking.defaultIdempotencyKey, true);
    this.log('SYSTEM', 'neutral', 'Seeded 3 properties, 4 room types & 1 CONFIRMED demo booking.');
  }

  getInventoryRow(roomTypeId: string, stayDate: string): InventoryRow {
    const key = this.invKey(roomTypeId, stayDate);
    let row = this.inventory.get(key);
    if (!row) {
      row = { roomTypeId, stayDate, bookedRooms: 0, version: 1 };
      this.inventory.set(key, row);
    }
    return row;
  }

  getRoomTypeWithProperty(roomTypeId: string): { property: Property; roomType: RoomType } | null {
    for (const property of this.properties) {
      const roomType = property.roomTypes.find((rt) => rt.id === roomTypeId);
      if (roomType) return { property, roomType };
    }
    return null;
  }

  /**
   * Composable Search Filter Pipeline (Query -> StarRating -> Amenities -> Price -> Capacity -> Availability)
   */
  search(criteria: SearchCriteria): SearchResult[] {
    const nights = expandStayNights(criteria.checkIn, criteria.checkOut);
    const roomsNeeded = criteria.rooms ?? 1;
    const q = (criteria.q ?? '').trim().toLowerCase();
    const requiredAmenities = criteria.amenities ?? [];

    const results: SearchResult[] = [];

    for (const prop of this.properties) {
      // Query filter
      if (q) {
        const hay = `${prop.name} ${prop.city} ${prop.locality}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      // StarRatingFilter
      if (criteria.minStarRating && prop.starRating < criteria.minStarRating) continue;

      for (const rt of prop.roomTypes) {
        // GuestCapacityFilter
        if (rt.maxGuests * roomsNeeded < criteria.guests) continue;
        // PriceRangeFilter
        if (criteria.maxPrice !== undefined && rt.basePricePerNight > criteria.maxPrice) continue;
        // AmenitiesFilter (union of property + room amenities)
        const combined = new Set([...prop.amenities, ...rt.amenities]);
        if (!requiredAmenities.every((a) => combined.has(a))) continue;
        // AvailabilityFilter across half-open [checkIn, checkOut)
        const minAvailable = nights.reduce((min, d) => {
          const row = this.getInventoryRow(rt.id, d);
          return Math.min(min, rt.totalInventory - row.bookedRooms);
        }, rt.totalInventory);
        if (minAvailable < roomsNeeded) continue;

        results.push({
          property: prop,
          roomType: rt,
          nights: nights.length,
          minAvailableRooms: minAvailable,
          estimatedTotal: roundMoney(rt.basePricePerNight * nights.length * roomsNeeded),
        });
      }
    }

    return results.sort((a, b) => a.estimatedTotal - b.estimatedTotal);
  }

  createBooking(input: {
    roomTypeId: string;
    checkIn: string;
    checkOut: string;
    roomsRequested: number;
    guests: GuestSnapshot[];
    expectedVersions?: Record<string, number>;
  }): Booking {
    const found = this.getRoomTypeWithProperty(input.roomTypeId);
    if (!found) throw new ValidationError(`Unknown roomTypeId: ${input.roomTypeId}`);
    const { property, roomType } = found;

    if (input.roomsRequested < 1) throw new ValidationError('roomsRequested must be at least 1.');
    if (input.guests.length < 1) throw new ValidationError('At least one guest snapshot is required.');
    if (input.guests.length > roomType.maxGuests * input.roomsRequested) {
      throw new ValidationError(`Guest count (${input.guests.length}) exceeds room capacity (${roomType.maxGuests * input.roomsRequested}).`);
    }

    const nights = expandStayNights(input.checkIn, input.checkOut);

    // 1. Validate optimistic lock versions & capacity atomically before mutating
    for (const d of nights) {
      const row = this.getInventoryRow(roomType.id, d);
      if (input.expectedVersions && input.expectedVersions[d] !== undefined && row.version !== input.expectedVersions[d]) {
        this.conflictsPrevented++;
        this.log(
          'OPTIMISTIC_CONFLICT',
          'error',
          `409 Optimistic lock conflict on ${roomType.name} (${d})`,
          `Expected v${input.expectedVersions[d]}, current v${row.version}. Zero double-booking.`
        );
        throw new ConflictError(`Optimistic lock conflict on ${d}: expected v${input.expectedVersions[d]}, saw v${row.version}.`);
      }
      if (row.bookedRooms + input.roomsRequested > roomType.totalInventory) {
        this.conflictsPrevented++;
        this.log(
          'OPTIMISTIC_CONFLICT',
          'error',
          `409 Insufficient inventory on ${roomType.name} (${d})`,
          `Booked ${row.bookedRooms}/${roomType.totalInventory}. Request rejected cleanly.`
        );
        throw new ConflictError(`No rooms left for ${roomType.name} on ${d}.`);
      }
    }

    // 2. Commit inventory hold and bump @Version on every night in [checkIn, checkOut)
    for (const d of nights) {
      const row = this.getInventoryRow(roomType.id, d);
      row.bookedRooms += input.roomsRequested;
      row.version += 1;
    }

    const id = this.nextId('bk');
    const booking: Booking = {
      id,
      propertyId: property.id,
      propertyName: property.name,
      roomTypeId: roomType.id,
      roomTypeName: roomType.name,
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      nights: nights.length,
      roomsBooked: input.roomsRequested,
      guests: input.guests,
      totalAmount: roundMoney(roomType.basePricePerNight * nights.length * input.roomsRequested),
      status: 'PENDING_PAYMENT',
      version: 1,
      defaultIdempotencyKey: `idem-${id}-pay`,
      payments: [],
      createdAt: new Date().toISOString().slice(11, 19),
    };

    this.bookings.unshift(booking);
    this.log(
      'INVENTORY_HOLD',
      'warning',
      `Held ${input.roomsRequested}x ${roomType.name} [${input.checkIn}, ${input.checkOut})`,
      `Booking ${id} -> PENDING_PAYMENT · $${booking.totalAmount.toFixed(2)}`
    );
    return booking;
  }

  /**
   * Simulates two concurrent guests reading the same RoomInventory @Version rows
   * and racing to book the same room for [checkIn, checkOut).
   */
  simulateConcurrentRace(roomTypeId: string, checkIn: string, checkOut: string): {
    winner: Booking | null;
    loserError: string | null;
  } {
    const nights = expandStayNights(checkIn, checkOut);
    const snapshot: Record<string, number> = {};
    for (const d of nights) {
      snapshot[d] = this.getInventoryRow(roomTypeId, d).version;
    }

    let winner: Booking | null = null;
    let loserError: string | null = null;

    try {
      winner = this.createBooking({
        roomTypeId,
        checkIn,
        checkOut,
        roomsRequested: 1,
        guests: [{ name: 'Guest A (Thread-1)', isPrimary: true }],
        expectedVersions: snapshot,
      });
    } catch (e) {
      loserError = e instanceof Error ? e.message : String(e);
      return { winner: null, loserError };
    }

    try {
      this.createBooking({
        roomTypeId,
        checkIn,
        checkOut,
        roomsRequested: 1,
        guests: [{ name: 'Guest B (Thread-2)', isPrimary: true }],
        expectedVersions: snapshot,
      });
    } catch (e) {
      loserError = e instanceof Error ? e.message : String(e);
    }

    return { winner, loserError };
  }

  private releaseRooms(roomTypeId: string, checkIn: string, checkOut: string, roomsBooked: number): void {
    const nights = expandStayNights(checkIn, checkOut);
    for (const d of nights) {
      const row = this.getInventoryRow(roomTypeId, d);
      row.bookedRooms = Math.max(0, row.bookedRooms - roomsBooked);
      row.version += 1;
    }
  }

  processPayment(
    bookingId: string,
    method: PaymentMethod,
    idempotencyKey: string,
    shouldSucceed = true
  ): { payment: PaymentRecord; replayed: boolean; booking: Booking } {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking) throw new ValidationError(`Unknown bookingId: ${bookingId}`);

    const cleanKey = idempotencyKey.trim();
    if (!cleanKey) throw new ValidationError('idempotencyKey is required.');

    // Idempotency guard: exact replay returns cached Payment with zero duplicate charge
    const existing = this.paymentsByKey.get(cleanKey);
    if (existing) {
      this.idempotentReplays++;
      this.log(
        'IDEMPOTENT_REPLAY',
        'neutral',
        `Idempotent replay for key "${cleanKey}"`,
        `Returned cached ${existing.gatewayReference} — 0 duplicate charge.`
      );
      return { payment: existing, replayed: true, booking };
    }

    if (booking.status !== 'PENDING_PAYMENT') {
      throw new ConflictError(`Cannot pay booking in status ${booking.status}.`);
    }

    const payment: PaymentRecord = {
      id: this.nextId('pay'),
      bookingId: booking.id,
      idempotencyKey: cleanKey,
      method,
      amount: booking.totalAmount,
      status: shouldSucceed ? 'SUCCEEDED' : 'FAILED',
      gatewayReference: `${method}-GW-${Math.floor(10000 + this.seq * 137)}`,
      processedAt: new Date().toLocaleTimeString('en-US', { hour12: false }),
    };

    this.paymentsByKey.set(cleanKey, payment);
    booking.payments.push(payment);
    booking.version += 1;

    if (shouldSucceed) {
      booking.status = 'CONFIRMED';
      this.log(
        'PAYMENT_SUCCEEDED',
        'success',
        `Paid $${payment.amount.toFixed(2)} via ${method} (${booking.id})`,
        `Ref ${payment.gatewayReference} · status -> CONFIRMED`
      );
    } else {
      booking.status = 'PAYMENT_FAILED';
      this.releaseRooms(booking.roomTypeId, booking.checkIn, booking.checkOut, booking.roomsBooked);
      this.log(
        'PAYMENT_FAILED',
        'error',
        `Payment declined via ${method} (${booking.id})`,
        `status -> PAYMENT_FAILED · released ${booking.roomsBooked} room(s) across [${booking.checkIn}, ${booking.checkOut})`
      );
    }

    return { payment, replayed: false, booking };
  }

  cancelBooking(bookingId: string, cancellationDate: string, reason = 'Guest requested cancellation'): CancellationRecord {
    const booking = this.bookings.find((b) => b.id === bookingId);
    if (!booking) throw new ValidationError(`Unknown bookingId: ${bookingId}`);

    if (booking.cancellation || booking.status === 'CANCELLED' || booking.status === 'PAYMENT_FAILED') {
      throw new ConflictError(`Cannot cancel booking in status ${booking.status}.`);
    }

    const calc = evaluateCancellationPolicy(booking, cancellationDate);
    this.releaseRooms(booking.roomTypeId, booking.checkIn, booking.checkOut, booking.roomsBooked);

    const cancellation: CancellationRecord = {
      bookingId: booking.id,
      reason,
      cancellationDate,
      refundAmount: calc.refundAmount,
      refundPercentage: calc.refundPercentage,
      policyApplied: calc.policyApplied,
      inventoryReleased: true,
    };

    booking.status = 'CANCELLED';
    booking.cancellation = cancellation;
    booking.version += 1;

    this.log(
      'CANCELLATION',
      'warning',
      `Cancelled ${booking.id} (${calc.refundPercentage}% refund · $${calc.refundAmount.toFixed(2)})`,
      `Policy: ${calc.policyApplied} · Inventory released`
    );

    return cancellation;
  }

  getMetrics() {
    const activeBookings = this.bookings.filter((b) => b.status === 'PENDING_PAYMENT' || b.status === 'CONFIRMED').length;
    const netRevenue = roundMoney(
      this.bookings.reduce((sum, b) => {
        const charged = b.payments.filter((p) => p.status === 'SUCCEEDED').reduce((s, p) => s + p.amount, 0);
        const refunded = b.cancellation ? b.cancellation.refundAmount : 0;
        return sum + charged - refunded;
      }, 0)
    );
    return {
      activeBookings,
      totalBookings: this.bookings.length,
      netRevenue,
      conflictsPrevented: this.conflictsPrevented,
      idempotentReplays: this.idempotentReplays,
    };
  }
}
