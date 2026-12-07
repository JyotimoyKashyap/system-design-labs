import { useEffect, useMemo, useRef, useState } from 'react';
import { buttonVariants, badgeVariants } from '@repo/ui';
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
              <button
                key={show.id}
                type="button"
                onClick={() => handleShowChange(show.id)}
                className={buttonVariants({
                  variant: active ? 'dark' : 'tertiary',
                  size: 'sm',
                  className: 'px-3 py-1 text-[11px]',
                })}
              >
                {show.movieTitle} · {show.showTime}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 mr-1">
            <Users size={13} /> Acting As:
          </span>
          {DEMO_USERS.map((user) => {
            const active = user.id === activeUserId;
            return (
              <button
                key={user.id}
                type="button"
                onClick={() => handleUserSwitch(user.id)}
                className={buttonVariants({
                  variant: active ? 'accent' : 'tertiary',
                  size: 'sm',
                  className: 'px-2.5 py-1 text-[11px]',
                })}
              >
                {user.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Layout: Seat Grid (Left) + Checkout Card (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Auditorium Seat Map */}
        <div className="lg:col-span-7 space-y-4">
          {/* Screen Bar */}
          <div className="border-2 border-stone-900 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 py-1.5 text-center font-mono text-[10px] font-bold uppercase tracking-[0.25em] text-stone-600 dark:text-stone-300">
            ▲ {currentShow.screenName} · Screen This Way ▲
          </div>

          {/* Seat Rows */}
          <div className="space-y-2.5">
            {rows.map(([rowLabel, rowSeats]) => {
              const tier = rowSeats[0]?.tier ?? 'STANDARD';
              const price = rowSeats[0]?.price ?? 250;
              return (
                <div key={rowLabel} className="flex items-center gap-2 sm:gap-3">
                  <div className="w-20 shrink-0 text-right pr-1">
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
                        'h-9 font-mono text-[11px] font-bold border-2 rounded-none transition-all flex items-center justify-center select-none ';

                      if (isBooked) {
                        seatClasses +=
                          'bg-stone-200 dark:bg-stone-800 border-stone-400 dark:border-stone-700 text-stone-400 dark:text-stone-600 cursor-not-allowed line-through';
                      } else if (isHeldByMe) {
                        seatClasses +=
                          'bg-amber-400 border-stone-900 text-stone-950 shadow-[2px_2px_0px_0px_rgba(28,25,23,1)] cursor-default';
                      } else if (isHeldByOther) {
                        seatClasses +=
                          'bg-[#FF6B6B] border-stone-900 text-stone-950 shadow-[2px_2px_0px_0px_rgba(28,25,23,1)] cursor-pointer hover:opacity-90';
                      } else if (isSelected) {
                        seatClasses +=
                          'bg-[#4ECDC4] border-stone-900 text-stone-950 -translate-x-0.5 -translate-y-0.5 shadow-[3px_3px_0px_0px_rgba(28,25,23,1)] cursor-pointer';
                      } else {
                        seatClasses +=
                          'bg-white dark:bg-stone-900 border-stone-900 dark:border-stone-600 text-stone-900 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer';
                      }

                      return (
                        <button
                          key={seat.id}
                          type="button"
                          disabled={isBooked}
                          onClick={() => toggleSeat(seat)}
                          title={`${seat.label} (${seat.tier} · ₹${seat.price}) — ${seat.status}`}
                          className={seatClasses}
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
              <span className="w-3 h-3 border border-stone-900 dark:border-stone-600 bg-white dark:bg-stone-900 inline-block" />
              Available
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 border border-stone-900 bg-[#4ECDC4] inline-block" />
              Selected
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 border border-stone-900 bg-amber-400 inline-block" />
              Your Hold
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 border border-stone-900 bg-[#FF6B6B] inline-block" />
              Held by Other
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 border border-stone-400 bg-stone-200 dark:bg-stone-800 inline-block" />
              Booked
            </span>
          </div>
        </div>

        {/* Right Side: Checkout / Hold / Ticket Card */}
        <div className="lg:col-span-5 border-2 border-stone-900 dark:border-stone-700 bg-white dark:bg-stone-900 p-4 sm:p-5 shadow-[4px_4px_0px_0px_rgba(28,25,23,1)] dark:shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          {/* State 1: Active Pending Hold */}
          {activeBooking && activeBooking.status === 'PENDING' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className={badgeVariants({ variant: 'accent', className: 'py-0.5 px-2 text-[10px]' })}>
                  Hold Active
                </span>
                <span className="font-mono text-xs font-bold text-stone-600 dark:text-stone-300">
                  {activeBooking.reference}
                </span>
              </div>

              <div className="border-2 border-stone-900 dark:border-stone-700 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2">
                <div className="flex items-center justify-between font-mono text-xs font-bold text-stone-900 dark:text-amber-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock size={14} /> Hold TTL Countdown
                  </span>
                  <span>00:{String(remainingHoldSec).padStart(2, '0')}</span>
                </div>
                <div className="w-full h-2 bg-stone-200 dark:bg-stone-800 border border-stone-900 dark:border-stone-700 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-200"
                    style={{ width: `${Math.min(100, (remainingHoldSec / 30) * 100)}%` }}
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleFastForwardExpiry}
                    className="font-mono text-[10px] font-bold underline text-stone-700 dark:text-amber-300 hover:text-stone-950 cursor-pointer"
                  >
                    Fast-forward +30s expiry →
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 font-mono text-xs">
                <div className="flex justify-between text-stone-600 dark:text-stone-400">
                  <span>Seats</span>
                  <span className="font-bold text-stone-900 dark:text-stone-100">
                    {activeBooking.seatLabels.join(', ')}
                  </span>
                </div>
                <div className="flex justify-between text-stone-600 dark:text-stone-400">
                  <span>Total Due</span>
                  <span className="font-black text-base text-stone-900 dark:text-stone-100">
                    ₹{activeBooking.totalAmount}
                  </span>
                </div>
              </div>

              {/* Payment Method */}
              <div className="space-y-1.5">
                <span className="block font-mono text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  Payment Method
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('UPI')}
                    className={buttonVariants({
                      variant: paymentMethod === 'UPI' ? 'secondary' : 'tertiary',
                      size: 'sm',
                      className: 'px-2 py-1.5 text-[11px]',
                    })}
                  >
                    <Smartphone size={13} /> UPI
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('CARD')}
                    className={buttonVariants({
                      variant: paymentMethod === 'CARD' ? 'secondary' : 'tertiary',
                      size: 'sm',
                      className: 'px-2 py-1.5 text-[11px]',
                    })}
                  >
                    <CreditCard size={13} /> Card
                  </button>
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleConfirmBooking}
                  className={buttonVariants({ variant: 'primary', size: 'sm', className: 'flex-1' })}
                >
                  Pay & Confirm ₹{activeBooking.totalAmount}
                </button>
                <button
                  type="button"
                  onClick={handleCancelBooking}
                  className={buttonVariants({ variant: 'tertiary', size: 'sm', className: 'px-3' })}
                >
                  Release
                </button>
              </div>
            </div>
          )}

          {/* State 2: Confirmed Ticket */}
          {activeBooking && activeBooking.status === 'CONFIRMED' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className={badgeVariants({ variant: 'success', className: 'py-0.5 px-2 text-[10px]' })}>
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

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBookingByUser((prev) => ({ ...prev, [bookingKey]: null }));
                    onStatus?.(null);
                  }}
                  className={buttonVariants({ variant: 'secondary', size: 'sm', className: 'flex-1' })}
                >
                  Book Another
                </button>
                <button
                  type="button"
                  onClick={handleCancelBooking}
                  className={buttonVariants({ variant: 'tertiary', size: 'sm', className: 'px-3' })}
                >
                  Cancel & Refund
                </button>
              </div>
            </div>
          )}

          {/* State 3: Expired Notice */}
          {activeBooking && activeBooking.status === 'EXPIRED' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className={badgeVariants({ variant: 'destructive', className: 'py-0.5 px-2 text-[10px]' })}>
                  Hold Expired
                </span>
                <span className="font-mono text-xs text-stone-500">{activeBooking.reference}</span>
              </div>
              <div className="border-2 border-stone-900 dark:border-stone-700 bg-rose-50 dark:bg-rose-950/40 p-3 font-mono text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2">
                <XCircle size={15} className="shrink-0 mt-0.5" />
                <span>
                  The 30s hold expired before checkout. Seats {activeBooking.seatLabels.join(', ')} are
                  available again.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBookingByUser((prev) => ({ ...prev, [bookingKey]: null }));
                  onStatus?.(null);
                }}
                className={buttonVariants({ variant: 'primary', size: 'sm', className: 'w-full' })}
              >
                Select Seats Again
              </button>
            </div>
          )}

          {/* State 4: Selecting Seats */}
          {!activeBooking && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b-2 border-stone-200 dark:border-stone-800 pb-2.5">
                <span className="font-mono text-xs font-black uppercase tracking-wider text-stone-900 dark:text-stone-100">
                  Booking Summary
                </span>
                <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                  {selectedSeatViews.length}/{MAX_SEATS_PER_BOOKING} max · {currentShow.showTime}
                </span>
              </div>

              {selectedSeatViews.length === 0 ? (
                <p className="font-mono text-xs text-stone-500 dark:text-stone-400 py-4 leading-relaxed">
                  Click any available seats on the grid to reserve a 30-second hold, or switch to{' '}
                  <strong className="text-stone-800 dark:text-stone-200">Rival (User B)</strong> to test
                  concurrent seat conflicts.
                </p>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {selectedSeatViews.map((seat) => (
                      <span
                        key={seat.id}
                        className="px-2 py-0.5 font-mono text-[11px] font-bold bg-stone-100 dark:bg-stone-800 border border-stone-900 dark:border-stone-600 text-stone-900 dark:text-stone-100"
                      >
                        {seat.label} · ₹{seat.price}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-dashed border-stone-300 dark:border-stone-700 font-mono text-xs">
                    <span className="text-stone-600 dark:text-stone-400">
                      {selectedSeatViews.length} {selectedSeatViews.length === 1 ? 'Seat' : 'Seats'}
                    </span>
                    <span className="font-black text-base text-stone-900 dark:text-stone-100">
                      ₹{selectedTotal}
                    </span>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={selectedSeatIds.length === 0}
                onClick={handleHoldSeats}
                className={buttonVariants({ variant: 'primary', size: 'sm', className: 'w-full' })}
              >
                Hold Seats (30s TTL)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
