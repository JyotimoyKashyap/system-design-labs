import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, buttonVariants, badgeVariants, filterTabVariants, Panel, tagVariants, TextField } from '@repo/ui';
import { Clock, CreditCard, Film, Lock, Smartphone, Ticket, Users, XCircle } from 'lucide-react';
import type { LldDemoComponentProps } from '../../components/LldDemoShell';
import {
  DEMO_USERS,
  MAX_SEATS_PER_BOOKING,
  SeatLockExpiredError,
  SeatUnavailableError,
  TicketingEngine,
  type BookingRecord,
  type PaymentMethod,
  type SeatView,
} from './engine';

const HOLD_TTL_MS = 30_000;

export default function BookMyShowDemo({ onStatus }: LldDemoComponentProps) {
  const engineRef = useRef<TicketingEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new TicketingEngine({ holdTtlMs: HOLD_TTL_MS });
  }
  const engine = engineRef.current;

  const shows = useMemo(() => engine.getShows(), [engine]);
  const [selectedShowId, setSelectedShowId] = useState<number>(shows[0].id);
  const [activeUserId, setActiveUserId] = useState<number>(DEMO_USERS[0].id);
  const [selectedByUser, setSelectedByUser] = useState<Record<number, number[]>>({ 1: [], 2: [] });
  const [bookingByUser, setBookingByUser] = useState<Record<string, BookingRecord | null>>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const virtualNow = nowMs + clockOffsetMs;
  const bookingKey = `${activeUserId}:${selectedShowId}`;
  const rawBooking = bookingByUser[bookingKey] ?? null;

  // Sync lazy expiration for the active booking
  const activeBooking = useMemo(() => {
    if (!rawBooking) return null;
    return engine.getBooking(rawBooking.id, virtualNow);
  }, [engine, rawBooking, virtualNow]);

  const seats = useMemo(() => engine.getSeatLayout(selectedShowId, virtualNow), [engine, selectedShowId, virtualNow]);

  const rows = useMemo(() => {
    const grouped = new Map<string, SeatView[]>();
    for (const seat of seats) {
      const list = grouped.get(seat.row) ?? [];
      list.push(seat);
      grouped.set(seat.row, list);
    }
    return Array.from(grouped.entries());
  }, [seats]);

  const selectedSeatIds = selectedByUser[activeUserId] ?? [];
  const selectedSeatViews = useMemo(
    () => seats.filter((s) => selectedSeatIds.includes(s.id)),
    [seats, selectedSeatIds],
  );
  const selectedTotal = selectedSeatViews.reduce((sum, s) => sum + s.price, 0);

  // Tick every 250ms while any pending hold exists so countdown & lazy expiry update smoothly
  const hasAnyPendingHold = Object.values(bookingByUser).some((b) => b && b.status === 'PENDING');
  useEffect(() => {
    if (!hasAnyPendingHold) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => clearInterval(timer);
  }, [hasAnyPendingHold]);

  // Detect automatic expiry transition for current user's pending booking
  const lastNotifiedExpiryRef = useRef<number | null>(null);
  useEffect(() => {
    if (
      rawBooking &&
      rawBooking.status === 'PENDING' &&
      activeBooking &&
      activeBooking.status === 'EXPIRED' &&
      lastNotifiedExpiryRef.current !== activeBooking.id
    ) {
      lastNotifiedExpiryRef.current = activeBooking.id;
      setBookingByUser((prev) => ({ ...prev, [bookingKey]: activeBooking }));
      onStatus?.({
        tone: 'warning',
        message: `EXPIRED · Hold ${activeBooking.reference} timed out — seats ${activeBooking.seatLabels.join(', ')} released automatically`,
      });
    }
  }, [activeBooking, bookingKey, onStatus, rawBooking]);

  const currentShow = shows.find((s) => s.id === selectedShowId) ?? shows[0];
  const remainingHoldSec =
    activeBooking && activeBooking.status === 'PENDING'
      ? Math.max(0, Math.ceil((activeBooking.expiresAt - virtualNow) / 1000))
      : 0;

  const toggleSeat = (seat: SeatView) => {
    if (seat.status === 'BOOKED') return;
    if (activeBooking && activeBooking.status === 'PENDING') {
      onStatus?.({
        tone: 'warning',
        message: `Finish or release your active hold (${activeBooking.reference}) before selecting different seats.`,
      });
      return;
    }

    const current = selectedByUser[activeUserId] ?? [];
    const exists = current.includes(seat.id);

    if (!exists && current.length >= MAX_SEATS_PER_BOOKING) {
      onStatus?.({
        tone: 'warning',
        message: `Limit reached · You can select at most ${MAX_SEATS_PER_BOOKING} seats at a time.`,
      });
      return;
    }

    const next = exists ? current.filter((id) => id !== seat.id) : [...current, seat.id];
    setSelectedByUser((prev) => ({ ...prev, [activeUserId]: next }));

    if (seat.status === 'LOCKED' && seat.lockedByUserId !== activeUserId) {
      const holder = DEMO_USERS.find((u) => u.id === seat.lockedByUserId)?.name ?? 'another user';
      onStatus?.({
        tone: 'neutral',
        message: `Note: Seat ${seat.label} is currently held by ${holder} — trying to hold it will test conflict rejection.`,
      });
    }
  };

  const handleHoldSeats = () => {
    const currentNow = Date.now() + clockOffsetMs;
    try {
      const booking = engine.holdSeats(selectedShowId, selectedSeatIds, activeUserId, currentNow);
      setBookingByUser((prev) => ({ ...prev, [bookingKey]: booking }));
      setSelectedByUser((prev) => ({ ...prev, [activeUserId]: [] }));
      setNowMs(Date.now());
      onStatus?.({
        tone: 'success',
        message: `200 OK · ${booking.reference} PENDING · Held ${booking.seatLabels.join(', ')} for 30s`,
      });
    } catch (err) {
      if (err instanceof SeatUnavailableError) {
        onStatus?.({
          tone: 'error',
          message: `409 CONFLICT · ${err.message}`,
        });
      } else {
        onStatus?.({
          tone: 'error',
          message: err instanceof Error ? err.message : 'Unable to hold seats.',
        });
      }
    }
  };

  const handleConfirmBooking = () => {
    if (!activeBooking) return;
    const currentNow = Date.now() + clockOffsetMs;
    try {
      const confirmed = engine.confirmBooking(activeBooking.id, activeUserId, paymentMethod, currentNow);
      setBookingByUser((prev) => ({ ...prev, [bookingKey]: confirmed }));
      setNowMs(Date.now());
      onStatus?.({
        tone: 'success',
        message: `200 CONFIRMED · ${confirmed.reference} paid via ${paymentMethod} · Seats ${confirmed.seatLabels.join(', ')} booked`,
      });
    } catch (err) {
      if (err instanceof SeatLockExpiredError) {
        const refreshed = engine.getBooking(activeBooking.id, currentNow);
        setBookingByUser((prev) => ({ ...prev, [bookingKey]: refreshed }));
        onStatus?.({
          tone: 'warning',
          message: `410 EXPIRED · ${err.message}`,
        });
      } else {
        onStatus?.({
          tone: 'error',
          message: err instanceof Error ? err.message : 'Payment confirmation failed.',
        });
      }
    }
  };

  const handleCancelBooking = () => {
    if (!activeBooking) return;
    const wasConfirmed = activeBooking.status === 'CONFIRMED';
    const cancelled = engine.cancelBooking(activeBooking.id, activeUserId);
    setBookingByUser((prev) => ({ ...prev, [bookingKey]: null }));
    setNowMs(Date.now());
    onStatus?.({
      tone: 'neutral',
      message: wasConfirmed
        ? `REFUNDED · ${cancelled.reference} cancelled · Seats ${cancelled.seatLabels.join(', ')} returned to AVAILABLE`
        : `RELEASED · Hold ${cancelled.reference} released · Seats ${cancelled.seatLabels.join(', ')} are AVAILABLE`,
    });
  };

  const handleFastForwardExpiry = () => {
    setClockOffsetMs((prev) => prev + HOLD_TTL_MS + 1000);
    setNowMs(Date.now());
  };

  const handleShowChange = (showId: number) => {
    setSelectedShowId(showId);
    setSelectedByUser((prev) => ({ ...prev, [activeUserId]: [] }));
    onStatus?.(null);
  };

  const handleUserSwitch = (userId: number) => {
    setActiveUserId(userId);
    onStatus?.({
      tone: 'neutral',
      message: `Switched active shopper to ${DEMO_USERS.find((u) => u.id === userId)?.name}`,
    });
  };

  return (
    <div className="space-y-5 font-sans">
      {/* Top Controls: Showtime & Active Shopper */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b-2 border-dashed border-stone-300 dark:border-stone-800">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 mr-1">
            <Film size={13} /> Show:
          </span>
          {shows.map((show) => {
            const active = show.id === selectedShowId;
            return (
              <Button
                key={show.id}
                type="button"
                onClick={() => handleShowChange(show.id)}
                data-active={active ? 'true' : 'false'}
                aria-pressed={active}
                className={filterTabVariants({ size: 'xs', className: 'px-3' })}
              >
                {show.movieTitle} · {show.showTime}
              </Button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <TextField type="label" className="inline-flex items-center gap-1 mr-1 whitespace-nowrap">
            <Users size={13} /> Acting As:
          </TextField>
          {DEMO_USERS.map((user) => {
            const active = user.id === activeUserId;
            return (
              <Button
                key={user.id}
                type="button"
                onClick={() => handleUserSwitch(user.id)}
                data-active={active ? 'true' : 'false'}
                aria-pressed={active}
                className={filterTabVariants({ size: 'xs', className: 'whitespace-nowrap' })}
              >
                {user.name}
              </Button>
            );
          })}
        </div>
      </div>

      {/* Main Layout: Seat Grid (Left) + Checkout Card (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Auditorium Seat Map */}
        <div className="lg:col-span-7 space-y-4">
          {/* Screen Bar */}
          <div className="border-2 border-stone-900 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 px-2 py-1.5 text-center font-mono text-[10px] font-bold uppercase tracking-[0.14em] sm:tracking-[0.25em] text-stone-600 dark:text-stone-300 whitespace-nowrap overflow-hidden text-ellipsis">
            ▲ {currentShow.screenName} · Screen This Way ▲
          </div>

          {/* Seat Rows */}
          <div className="space-y-2.5">
            {rows.map(([rowLabel, rowSeats]) => {
              const tier = rowSeats[0]?.tier ?? 'STANDARD';
              const price = rowSeats[0]?.price ?? 250;
              return (
                <div key={rowLabel} className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                  <div className="flex items-baseline justify-between sm:block sm:w-20 shrink-0 sm:text-right sm:pr-1">
                    <div className="font-mono text-xs font-black text-stone-900 dark:text-stone-100">
                      Row {rowLabel}
                    </div>
                    <div className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
                      {tier === 'RECLINER' ? 'RECL' : tier === 'PREMIUM' ? 'PREM' : 'STD'} · ₹{price}
                    </div>
                  </div>

                  <div className="grid grid-cols-8 gap-1.5 flex-1">
                    {rowSeats.map((seat) => {
                      const isSelected = selectedSeatIds.includes(seat.id);
                      const isBooked = seat.status === 'BOOKED';
                      const isHeldByMe = seat.status === 'LOCKED' && seat.lockedByUserId === activeUserId;
                      const isHeldByOther = seat.status === 'LOCKED' && seat.lockedByUserId !== activeUserId;
                      const otherShort =
                        DEMO_USERS.find((u) => u.id === seat.lockedByUserId)?.shortLabel ?? '?';

                      let seatClasses =
                        'h-9 font-mono text-[11px] font-medium border rounded-none transition-colors flex items-center justify-center select-none ';

                      if (isBooked) {
                        seatClasses +=
                          'bg-[var(--bg-surface-alt)] border-[var(--border-subtle)] text-[var(--ink-subtle)] cursor-not-allowed line-through';
                      } else if (isHeldByMe) {
                        seatClasses +=
                          'bg-[var(--bg-callout-amber)] border-[#b8860b] text-[var(--ink-primary)] cursor-default';
                      } else if (isHeldByOther) {
                        seatClasses +=
                          'bg-[var(--bg-callout-danger)] border-[var(--brand-rose)] text-[var(--brand-rose)] cursor-pointer hover:opacity-90';
                      } else if (isSelected) {
                        seatClasses +=
                          'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-ink)] cursor-pointer';
                      } else {
                        seatClasses +=
                          'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] cursor-pointer';
                      }

                      return (
                        <button
                          key={seat.id}
                          type="button"
                          disabled={isBooked}
                          onClick={() => toggleSeat(seat)}
                          title={`${seat.label} (${seat.tier} · ₹${seat.price}) — ${seat.status}`}
                          className={buttonVariants({ variant: 'ghost', className: `${seatClasses} h-9 px-0` })}
                        >
                          {isHeldByOther ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px]">
                              <Lock size={10} />
                              {otherShort}
                            </span>
                          ) : (
                            seat.label
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 font-mono text-[10px] text-stone-600 dark:text-stone-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 border border-[var(--border-subtle)] bg-[var(--bg-surface)] inline-block" />
              Available
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 border border-[var(--accent)] bg-[var(--accent)] inline-block" />
              Selected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 border border-[#b8860b] bg-[var(--bg-callout-amber)] inline-block" />
              Your Hold
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 border border-[var(--brand-rose)] bg-[var(--bg-callout-danger)] inline-block" />
              Held by Other
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] inline-block" />
              Booked
            </span>
          </div>
        </div>

        {/* Right Side: Checkout / Hold / Ticket Card */}
        <Panel variant="default" className="lg:col-span-5 p-4 sm:p-5">
          {/* State 1: Active Pending Hold */}
          {activeBooking && activeBooking.status === 'PENDING' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className={badgeVariants({ variant: 'accent', size: 'xs' })}>
                  Hold Active
                </span>
                <span className="font-mono text-xs font-bold text-[var(--ink-secondary)]">
                  {activeBooking.reference}
                </span>
              </div>

              <Panel variant="callout" className="p-3 space-y-2 shadow-none">
                <div className="flex items-center justify-between font-mono text-xs font-bold text-[var(--ink-primary)] dark:text-amber-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={14} /> Hold TTL Countdown
                  </span>
                  <span>00:{String(remainingHoldSec).padStart(2, '0')}</span>
                </div>
                <div className="w-full h-2 bg-stone-200 dark:bg-stone-800 border border-[var(--border-color)] overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-200"
                    style={{ width: `${Math.min(100, (remainingHoldSec / 30) * 100)}%` }}
                  />
                </div>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={handleFastForwardExpiry}
                    className="h-auto p-0 font-mono text-[10px] underline normal-case tracking-normal"
                  >
                    Fast-forward +30s expiry →
                  </Button>
                </div>
              </Panel>

              <div className="space-y-1.5 font-mono text-xs">
                <div className="flex justify-between text-[var(--ink-muted)]">
                  <span>Seats</span>
                  <span className="font-bold text-[var(--ink-primary)]">
                    {activeBooking.seatLabels.join(', ')}
                  </span>
                </div>
                <div className="flex justify-between text-[var(--ink-muted)]">
                  <span>Total Due</span>
                  <span className="font-black text-base text-[var(--ink-primary)]">
                    ₹{activeBooking.totalAmount}
                  </span>
                </div>
              </div>

              {/* Payment Method */}
              <div className="space-y-1.5">
                <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  Payment Method
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    onClick={() => setPaymentMethod('UPI')}
                    data-active={paymentMethod === 'UPI' ? 'true' : 'false'}
                    aria-pressed={paymentMethod === 'UPI'}
                    className={filterTabVariants({ size: 'xs', className: 'px-2 py-1.5' })}
                  >
                    <Smartphone size={13} /> UPI
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setPaymentMethod('CARD')}
                    data-active={paymentMethod === 'CARD' ? 'true' : 'false'}
                    aria-pressed={paymentMethod === 'CARD'}
                    className={filterTabVariants({ size: 'xs', className: 'px-2 py-1.5' })}
                  >
                    <CreditCard size={13} /> Card
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  onClick={handleConfirmBooking}
                  variant="primary"
                  size="sm"
                  className="flex-1"
                >
                  Pay & Confirm ₹{activeBooking.totalAmount}
                </Button>
                <Button
                  type="button"
                  onClick={handleCancelBooking}
                  variant="tertiary"
                  size="sm"
                  className="px-3"
                >
                  Release
                </Button>
              </div>
            </div>
          )}

          {/* State 2: Confirmed Ticket */}
          {activeBooking && activeBooking.status === 'CONFIRMED' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className={badgeVariants({ variant: 'success', size: 'xs' })}>
                  Confirmed Ticket
                </span>
                <span className="font-mono text-xs font-bold text-stone-700 dark:text-stone-300">
                  {activeBooking.reference}
                </span>
              </div>

              <div className="border-2 border-dashed border-stone-900 dark:border-stone-600 bg-stone-50 dark:bg-stone-800/70 p-3.5 space-y-2 font-mono text-xs">
                <div className="flex items-center gap-2 font-bold text-sm text-stone-900 dark:text-stone-100">
                  <Ticket size={15} />
                  <span>{currentShow.movieTitle}</span>
                </div>
                <div className="text-[11px] text-stone-600 dark:text-stone-400">
                  {currentShow.screenName} · {currentShow.showTime}
                </div>
                <div className="pt-2 border-t border-stone-300 dark:border-stone-700 flex justify-between">
                  <span className="text-stone-600 dark:text-stone-400">Seats</span>
                  <span className="font-black text-stone-900 dark:text-stone-100">
                    {activeBooking.seatLabels.join(', ')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-600 dark:text-stone-400">Paid ({activeBooking.paymentMethod})</span>
                  <span className="font-black text-stone-900 dark:text-stone-100">
                    ₹{activeBooking.totalAmount}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={() => {
                    setBookingByUser((prev) => ({ ...prev, [bookingKey]: null }));
                    onStatus?.(null);
                  }}
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                >
                  Book Another
                </Button>
                <Button
                  type="button"
                  onClick={handleCancelBooking}
                  variant="tertiary"
                  size="sm"
                  className="px-3"
                >
                  Cancel & Refund
                </Button>
              </div>
            </div>
          )}

          {/* State 3: Expired Notice */}
          {activeBooking && activeBooking.status === 'EXPIRED' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className={badgeVariants({ variant: 'destructive', size: 'xs' })}>
                  Hold Expired
                </span>
                <span className="font-mono text-xs text-[var(--ink-muted)]">{activeBooking.reference}</span>
              </div>
              <Panel variant="status-error" className="p-3 font-mono text-xs flex items-start gap-2 shadow-none">
                <XCircle size={15} className="shrink-0 mt-0.5" />
                <span>
                  The 30s hold expired before checkout. Seats {activeBooking.seatLabels.join(', ')} are
                  available again.
                </span>
              </Panel>
              <Button
                type="button"
                onClick={() => {
                  setBookingByUser((prev) => ({ ...prev, [bookingKey]: null }));
                  onStatus?.(null);
                }}
                variant="primary"
                size="sm"
                className="w-full"
              >
                Select Seats Again
              </Button>
            </div>
          )}

          {/* State 4: Selecting Seats */}
          {!activeBooking && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b-2 border-[var(--border-subtle)] pb-2.5">
                <span className="font-mono text-xs font-black uppercase tracking-wider text-[var(--ink-primary)]">
                  Booking Summary
                </span>
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  {selectedSeatViews.length}/{MAX_SEATS_PER_BOOKING} max · {currentShow.showTime}
                </span>
              </div>

              {selectedSeatViews.length === 0 ? (
                <p className="font-mono text-xs text-[var(--ink-muted)] py-4 leading-relaxed">
                  Click any available seats on the grid to reserve a 30-second hold, or switch to{' '}
                  <strong className="text-[var(--ink-primary)]">Rival (User B)</strong> to test
                  concurrent seat conflicts.
                </p>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {selectedSeatViews.map((seat) => (
                      <span
                        key={seat.id}
                        className={tagVariants({ variant: 'default', className: 'text-[var(--ink-primary)]' })}
                      >
                        {seat.label} · ₹{seat.price}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-dashed border-[var(--border-muted)] font-mono text-xs">
                    <span className="text-[var(--ink-muted)]">
                      {selectedSeatViews.length} {selectedSeatViews.length === 1 ? 'Seat' : 'Seats'}
                    </span>
                    <span className="font-black text-base text-[var(--ink-primary)]">
                      ₹{selectedTotal}
                    </span>
                  </div>
                </div>
              )}

              <Button
                type="button"
                disabled={selectedSeatIds.length === 0}
                onClick={handleHoldSeats}
                variant="primary"
                size="sm"
                className="w-full"
              >
                Hold Seats (30s TTL)
              </Button>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
