import { useMemo, useRef, useState } from 'react';
import {
  badgeVariants,
  buttonVariants,
  filterTabVariants,
  inputVariants,
  metricPanelVariants,
  panelVariants,
  tagVariants,
  TextField,
  type BadgeVariant,
} from '@repo/ui';
import {
  Calendar,
  CheckCircle2,
  CreditCard,
  Filter,
  Lock,
  RefreshCw,
  ShieldAlert,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import type { LldDemoComponentProps } from '../../components/LldDemoShell';
import {
  ALL_AMENITIES,
  CALENDAR_DATES,
  HotelBookingEngine,
  evaluateCancellationPolicy,
  expandStayNights,
  type Booking,
  type BookingStatus,
  type EventTone,
  type PaymentMethod,
} from './engine';

type TabId = 'search' | 'bookings' | 'events';

const STATUS_BADGE: Record<BookingStatus, BadgeVariant> = {
  PENDING_PAYMENT: 'amber',
  CONFIRMED: 'emerald',
  PAYMENT_FAILED: 'destructive',
  CANCELLED: 'outline',
};

const EVENT_COLOR: Record<EventTone, string> = {
  neutral: 'text-[var(--ink-secondary)]',
  success: 'text-[var(--brand-emerald)]',
  warning: 'text-[var(--brand-amber)]',
  error: 'text-[var(--brand-rose)]',
};

function shortDate(iso: string): string {
  return iso.slice(5); // MM-DD
}

function addDays(iso: string, days: number): string {
  const ms = Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export default function HotelBookingSystemDemo({ onStatus }: LldDemoComponentProps) {
  const engineRef = useRef<HotelBookingEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new HotelBookingEngine();
  }
  const engine = engineRef.current;

  const [tick, setTick] = useState(0);
  const bump = () => setTick((t) => t + 1);

  const [activeTab, setActiveTab] = useState<TabId>('search');

  // Search filter state
  const [query, setQuery] = useState('');
  const [checkIn, setCheckIn] = useState('2027-01-03');
  const [checkOut, setCheckOut] = useState('2027-01-06');
  const [guests, setGuests] = useState(2);
  const [minStars, setMinStars] = useState(0);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [maxPrice, setMaxPrice] = useState(300);

  // Payment & cancellation interactive state per booking
  const [payMethod, setPayMethod] = useState<Record<string, PaymentMethod>>({});
  const [daysBeforeMap, setDaysBeforeMap] = useState<Record<string, number>>({});

  const notify = (tone: 'neutral' | 'success' | 'warning' | 'error', message: string) => {
    onStatus?.({ tone, message });
  };

  const validInterval = useMemo(() => {
    try {
      return expandStayNights(checkIn, checkOut);
    } catch {
      return null;
    }
  }, [checkIn, checkOut]);

  const searchResults = useMemo(() => {
    void tick;
    if (!validInterval) return [];
    return engine.search({
      q: query,
      checkIn,
      checkOut,
      guests,
      minStarRating: minStars || undefined,
      amenities: selectedAmenities,
      maxPrice,
    });
  }, [engine, query, checkIn, checkOut, guests, minStars, selectedAmenities, maxPrice, validInterval, tick]);

  const metrics = useMemo(() => {
    void tick;
    return engine.getMetrics();
  }, [engine, tick]);

  const bookingsSnapshot = useMemo(() => {
    void tick;
    return [...engine.bookings];
  }, [engine, tick]);

  const eventsSnapshot = useMemo(() => {
    void tick;
    return [...engine.events];
  }, [engine, tick]);

  const toggleAmenity = (amenity: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(amenity) ? prev.filter((a) => a !== amenity) : [...prev, amenity]
    );
  };

  const handleHoldRoom = (roomTypeId: string, roomName: string) => {
    try {
      const guestList = Array.from({ length: guests }, (_, i) => ({
        name: i === 0 ? 'Guest Primary' : `Co-Guest ${i + 1}`,
        email: i === 0 ? 'guest@example.com' : undefined,
        isPrimary: i === 0,
      }));
      const booking = engine.createBooking({
        roomTypeId,
        checkIn,
        checkOut,
        roomsRequested: 1,
        guests: guestList,
      });
      bump();
      setActiveTab('bookings');
      notify('warning', `Held ${roomName} [${checkIn}, ${checkOut}) → ${booking.id} (PENDING_PAYMENT)`);
    } catch (err) {
      bump();
      notify('error', err instanceof Error ? err.message : 'Unable to hold room.');
    }
  };

  const handleSimulateRace = (roomTypeId: string, roomName: string) => {
    try {
      const { winner, loserError } = engine.simulateConcurrentRace(roomTypeId, checkIn, checkOut);
      bump();
      if (winner && loserError) {
        notify('success', `Race handled on ${roomName}: ${winner.id} won, Thread-2 rejected with 409 Optimistic Lock!`);
      } else if (!winner && loserError) {
        notify('warning', `Both threads rejected: ${loserError}`);
      } else {
        notify('neutral', `Race finished for ${roomName}.`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Race failed.');
    }
  };

  const handlePay = (booking: Booking, shouldSucceed: boolean, useKey?: string) => {
    const method = payMethod[booking.id] ?? 'UPI';
    const key = useKey ?? booking.defaultIdempotencyKey;
    try {
      const { payment, replayed } = engine.processPayment(booking.id, method, key, shouldSucceed);
      bump();
      if (replayed) {
        notify('neutral', `Idempotent replay (${key}): returned ${payment.gatewayReference}, zero duplicate charge.`);
      } else if (shouldSucceed) {
        notify('success', `Confirmed ${booking.id} via ${method} ($${payment.amount.toFixed(2)}).`);
      } else {
        notify('warning', `Payment declined for ${booking.id}. Held rooms released back to inventory.`);
      }
    } catch (err) {
      bump();
      notify('error', err instanceof Error ? err.message : 'Payment error.');
    }
  };

  const handleCancel = (booking: Booking, daysBefore: number) => {
    const cancellationDate = addDays(booking.checkIn, -daysBefore);
    try {
      const res = engine.cancelBooking(booking.id, cancellationDate, `Cancelled ${daysBefore}d before check-in`);
      bump();
      notify(
        'warning',
        `Cancelled ${booking.id}: ${res.refundPercentage}% refund ($${res.refundAmount.toFixed(2)}) · ${res.policyApplied}`
      );
    } catch (err) {
      bump();
      notify('error', err instanceof Error ? err.message : 'Cancellation failed.');
    }
  };

  const handleReset = () => {
    engine.reset();
    bump();
    notify('neutral', 'Reset hotel inventory, bookings, and audit log.');
  };

  return (
    <div className="space-y-4">
      {/* Top KPI Telemetry Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm">Active Bookings</TextField>
          <span className="font-mono text-lg font-medium tabular-nums text-[var(--ink-primary)]">
            {metrics.activeBookings}
          </span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm">Net Revenue</TextField>
          <span className="font-mono text-lg font-medium tabular-nums text-[var(--brand-emerald)]">
            ${metrics.netRevenue.toFixed(0)}
          </span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm">409 Conflicts Stopped</TextField>
          <span className="font-mono text-lg font-medium tabular-nums text-[var(--brand-rose)]">
            {metrics.conflictsPrevented}
          </span>
        </div>
        <div className={metricPanelVariants()}>
          <TextField type="label" size="sm">Idempotent Replays</TextField>
          <span className="font-mono text-lg font-medium tabular-nums text-[var(--brand-blue)]">
            {metrics.idempotentReplays}
          </span>
        </div>
      </div>

      {/* Mode Tabs + Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
        <div className="inline-flex border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-0.5 gap-0.5">
          <button
            type="button"
            data-active={activeTab === 'search' ? 'true' : 'false'}
            onClick={() => setActiveTab('search')}
            className={filterTabVariants({ size: 'xs' })}
          >
            Search &amp; Inventory
          </button>
          <button
            type="button"
            data-active={activeTab === 'bookings' ? 'true' : 'false'}
            onClick={() => setActiveTab('bookings')}
            className={filterTabVariants({ size: 'xs' })}
          >
            Bookings ({bookingsSnapshot.length})
          </button>
          <button
            type="button"
            data-active={activeTab === 'events' ? 'true' : 'false'}
            onClick={() => setActiveTab('events')}
            className={filterTabVariants({ size: 'xs' })}
          >
            Audit Log ({eventsSnapshot.length})
          </button>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className={buttonVariants({ variant: 'ghost', size: 'xs' })}
        >
          <RefreshCw className="w-3 h-3" />
          <span>Reset Seed</span>
        </button>
      </div>

      {/* ==================== TAB 1: SEARCH & PER-NIGHT INVENTORY ==================== */}
      {activeTab === 'search' && (
        <div className="space-y-4">
          {/* Composable Filter Bar */}
          <div className={panelVariants({ variant: 'inset', className: 'p-3.5 space-y-3' })}>
            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[var(--accent)]" />
              <TextField type="label" size="sm" tone="accent">
                Composable PropertyFilter Pipeline
              </TextField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                  Search City / Name
                </label>
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Bengaluru, Goa..."
                  className={inputVariants({ size: 'sm' })}
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                  Check-In
                </label>
                <select
                  value={checkIn}
                  onChange={(e) => setCheckIn(e.target.value)}
                  className={inputVariants({ size: 'sm' })}
                >
                  {CALENDAR_DATES.slice(0, -1).map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                  Check-Out (exclusive)
                </label>
                <select
                  value={checkOut}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className={inputVariants({ size: 'sm' })}
                >
                  {CALENDAR_DATES.slice(1).map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                  Guests
                </label>
                <select
                  value={guests}
                  onChange={(e) => setGuests(Number(e.target.value))}
                  className={inputVariants({ size: 'sm' })}
                >
                  {[1, 2, 3, 4].map((g) => (
                    <option key={g} value={g}>{g} {g === 1 ? 'guest' : 'guests'}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] mb-1">
                  Max $/Night: ${maxPrice}
                </label>
                <input
                  type="range"
                  min={80}
                  max={300}
                  step={10}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-full mt-2 accent-[var(--ink-primary)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button
                type="button"
                data-active={minStars === 5 ? 'true' : 'false'}
                onClick={() => setMinStars((s) => (s === 5 ? 0 : 5))}
                className={filterTabVariants({ size: 'xs' })}
              >
                5★ Only
              </button>
              {ALL_AMENITIES.map((amenity) => {
                const active = selectedAmenities.includes(amenity);
                return (
                  <button
                    key={amenity}
                    type="button"
                    data-active={active ? 'true' : 'false'}
                    onClick={() => toggleAmenity(amenity)}
                    className={filterTabVariants({ size: 'xs' })}
                  >
                    {amenity}
                  </button>
                );
              })}
            </div>
          </div>

          {!validInterval && (
            <div className={panelVariants({ variant: 'status-error', className: 'p-3 text-xs' })}>
              <strong>Invalid interval:</strong> <code>checkOut</code> must be strictly after <code>checkIn</code> (half-open <code>[checkIn, checkOut)</code>).
            </div>
          )}

          {/* Results + Live Optimistic-Lock Inventory Strip */}
          {validInterval && searchResults.length === 0 && (
            <div className={panelVariants({ variant: 'muted', className: 'p-6 text-center text-xs text-[var(--ink-muted)]' })}>
              No rooms match your active filters and dates. Try widening the dates, max price, or amenity chips.
            </div>
          )}

          <div className="space-y-3">
            {searchResults.map(({ property, roomType, nights, minAvailableRooms, estimatedTotal }) => (
              <div key={roomType.id} className={panelVariants({ variant: 'default', className: 'p-4 space-y-3' })}>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={badgeVariants({ variant: 'secondary', size: 'xs' })}>
                        {property.city}
                      </span>
                      <span className={tagVariants({ variant: 'muted' })}>
                        {property.starRating}★
                      </span>
                      <span className={tagVariants({ variant: 'success' })}>
                        {minAvailableRooms} / {roomType.totalInventory} free
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[var(--ink-primary)]">
                      {property.name} — {roomType.name}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[var(--ink-muted)]">
                      <span className="inline-flex items-center gap-1"><Users className="w-3 h-3" /> max {roomType.maxGuests}</span>
                      <span>${roomType.basePricePerNight}/night</span>
                      <span className="text-[var(--ink-primary)] font-medium">
                        {nights} nights = ${estimatedTotal.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSimulateRace(roomType.id, roomType.name)}
                      className={buttonVariants({ variant: 'outline', size: 'xs' })}
                      title="Simulate two threads reading the same @Version and racing for the same night"
                    >
                      <Zap className="w-3 h-3" />
                      <span>Simulate Race</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleHoldRoom(roomType.id, roomType.name)}
                      className={buttonVariants({ variant: 'primary', size: 'xs' })}
                    >
                      Hold Room →
                    </button>
                  </div>
                </div>

                {/* Per-Night RoomInventory Matrix with @Version */}
                <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--ink-subtle)]">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Per-night room_inventory (half-open [{shortDate(checkIn)}, {shortDate(checkOut)}))
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      @Version optimistic lock
                    </span>
                  </div>
                  <div className="grid grid-cols-5 sm:grid-cols-10 gap-1">
                    {CALENDAR_DATES.map((d) => {
                      const row = engine.getInventoryRow(roomType.id, d);
                      const inSelection = validInterval.includes(d);
                      const isCheckoutDay = d === checkOut;
                      const full = row.bookedRooms >= roomType.totalInventory;
                      const bg = full
                        ? 'bg-[var(--bg-callout-danger)] border-[var(--brand-rose)] text-[var(--brand-rose)]'
                        : inSelection
                          ? 'bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--ink-primary)]'
                          : isCheckoutDay
                            ? 'bg-[var(--bg-callout-success)] border-dashed border-[var(--brand-emerald)] text-[var(--brand-emerald)]'
                            : 'bg-[var(--bg-surface-subtle)] border-[var(--border-subtle)] text-[var(--ink-muted)]';
                      return (
                        <div key={d} className={`border px-1.5 py-1 text-center font-mono text-[10px] ${bg}`}>
                          <div className="font-semibold">{shortDate(d)}</div>
                          <div className="tabular-nums">{row.bookedRooms}/{roomType.totalInventory}</div>
                          <div className="text-[9px] opacity-75">v{row.version}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: BOOKINGS, PAYMENTS & REFUNDS ==================== */}
      {activeTab === 'bookings' && (
        <div className="space-y-3">
          {bookingsSnapshot.length === 0 ? (
            <div className={panelVariants({ variant: 'muted', className: 'p-6 text-center text-xs text-[var(--ink-muted)]' })}>
              No bookings yet. Search and hold a room from Tab 1.
            </div>
          ) : (
            bookingsSnapshot.map((b) => {
              const method = payMethod[b.id] ?? 'UPI';
              const daysBefore = daysBeforeMap[b.id] ?? 8;
              const previewDate = addDays(b.checkIn, -daysBefore);
              const refundPreview = evaluateCancellationPolicy(b, previewDate);
              const lastPayment = b.payments[b.payments.length - 1];

              return (
                <div key={b.id} className={panelVariants({ variant: 'default', className: 'p-4 space-y-3' })}>
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)]">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[var(--ink-primary)]">{b.id}</span>
                        <span className={badgeVariants({ variant: STATUS_BADGE[b.status], size: 'xs' })}>
                          {b.status}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--ink-subtle)]">v{b.version}</span>
                      </div>
                      <div className="text-sm font-medium text-[var(--ink-primary)]">
                        {b.propertyName} — {b.roomTypeName}
                      </div>
                      <div className="font-mono text-[11px] text-[var(--ink-muted)]">
                        [{b.checkIn}, {b.checkOut}) · {b.nights} nights · {b.guests.length} guest(s) ·{' '}
                        <strong className="text-[var(--ink-primary)]">${b.totalAmount.toFixed(2)}</strong>
                      </div>
                    </div>
                    <div className="font-mono text-[10px] text-[var(--ink-subtle)] bg-[var(--bg-code)] border border-[var(--border-subtle)] px-2 py-1">
                      key: {b.defaultIdempotencyKey}
                    </div>
                  </div>

                  {/* Payment Controls for PENDING_PAYMENT */}
                  {b.status === 'PENDING_PAYMENT' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-0.5 gap-0.5">
                        {(['UPI', 'CARD', 'WALLET'] as PaymentMethod[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            data-active={method === m ? 'true' : 'false'}
                            onClick={() => setPayMethod((p) => ({ ...p, [b.id]: m }))}
                            className={filterTabVariants({ size: 'xs' })}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePay(b, true)}
                        className={buttonVariants({ variant: 'primary', size: 'xs' })}
                      >
                        <CreditCard className="w-3 h-3" />
                        <span>Pay &amp; Confirm</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePay(b, false)}
                        className={buttonVariants({ variant: 'danger', size: 'xs' })}
                      >
                        <XCircle className="w-3 h-3" />
                        <span>Simulate Decline</span>
                      </button>
                    </div>
                  )}

                  {/* Idempotent Replay Tester once a payment exists */}
                  {lastPayment && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-xs">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        {lastPayment.status === 'SUCCEEDED' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--brand-emerald)]" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-[var(--brand-rose)]" />
                        )}
                        <span>{lastPayment.method}</span>
                        <span className="text-[var(--ink-subtle)]">·</span>
                        <span>{lastPayment.gatewayReference}</span>
                        <span className="text-[var(--ink-subtle)]">·</span>
                        <span>${lastPayment.amount.toFixed(2)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePay(b, true, lastPayment.idempotencyKey)}
                        className={buttonVariants({ variant: 'outline', size: 'xs' })}
                      >
                        Replay Same Idempotency Key
                      </button>
                    </div>
                  )}

                  {/* Tiered Cancellation Policy Simulator */}
                  {(b.status === 'PENDING_PAYMENT' || b.status === 'CONFIRMED') && (
                    <div className="p-3 border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="text-[var(--ink-muted)]">
                          Cancel <strong className="text-[var(--ink-primary)]">{daysBefore}d</strong> before check-in ({previewDate})
                        </span>
                        <span className="text-[var(--accent)] font-medium">
                          {refundPreview.refundPercentage}% (${refundPreview.refundAmount.toFixed(2)}) · {refundPreview.policyApplied}
                        </span>
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <input
                          type="range"
                          min={0}
                          max={10}
                          value={daysBefore}
                          onChange={(e) => setDaysBeforeMap((m) => ({ ...m, [b.id]: Number(e.target.value) }))}
                          className="flex-1 accent-[var(--ink-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() => handleCancel(b, daysBefore)}
                          className={buttonVariants({ variant: 'secondary', size: 'xs' })}
                        >
                          Cancel &amp; Release Rooms
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Final Cancellation Audit */}
                  {b.cancellation && (
                    <div className={panelVariants({ variant: 'status-warning', className: 'p-2.5 font-mono text-[11px] flex flex-wrap justify-between gap-2' })}>
                      <span>Policy: <strong>{b.cancellation.policyApplied}</strong></span>
                      <span>Refund: <strong>${b.cancellation.refundAmount.toFixed(2)} ({b.cancellation.refundPercentage}%)</strong> · inventory released</span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ==================== TAB 3: AUDIT LOG ==================== */}
      {activeTab === 'events' && (
        <div className={panelVariants({ variant: 'inset', className: 'divide-y divide-[var(--border-subtle)] max-h-[380px] overflow-y-auto' })}>
          {eventsSnapshot.map((ev) => (
            <div key={ev.id} className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 font-mono text-[11px]">
              <div className="flex items-start gap-2 min-w-0">
                <span className="text-[var(--ink-subtle)] shrink-0">{ev.timestamp}</span>
                {ev.kind === 'OPTIMISTIC_CONFLICT' && <ShieldAlert className="w-3.5 h-3.5 text-[var(--brand-rose)] shrink-0 mt-0.5" />}
                <span className={`${EVENT_COLOR[ev.tone]} break-words`}>
                  <strong>[{ev.kind}]</strong> {ev.message}
                  {ev.detail && <span className="text-[var(--ink-subtle)]"> — {ev.detail}</span>}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
