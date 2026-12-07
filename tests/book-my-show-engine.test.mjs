import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_SEATS_PER_BOOKING,
  SeatLockExpiredError,
  SeatUnavailableError,
  TicketingEngine,
} from "../apps/web/src/lld-demos/book-my-show-design/engine.ts";

test("BookMyShow Engine: Atomic all-or-nothing hold rejects partial overlap without locking any seat", () => {
  const engine = new TicketingEngine({ holdTtlMs: 30_000 });
  const t0 = 1_000_000;

  // User A holds A1 (1) and A2 (2)
  const holdA = engine.holdSeats(1, [2, 1], 1, t0);
  assert.equal(holdA.status, "PENDING");
  assert.deepEqual(holdA.seatIds, [1, 2]); // canonical sorted order
  assert.deepEqual(holdA.seatLabels, ["A1", "A2"]);

  // User B tries to hold A3 (3) and A2 (2) in reversed order -> must fail atomically
  assert.throws(
    () => engine.holdSeats(1, [3, 2], 2, t0 + 1_000),
    SeatUnavailableError,
  );

  // Confirm A3 was NOT partially locked by User B's failed request
  const layout = engine.getSeatLayout(1, t0 + 1_000);
  const seatA3 = layout.find((s) => s.id === 3);
  assert.equal(seatA3.status, "AVAILABLE");
  assert.equal(seatA3.lockedByUserId, null);
});

test("BookMyShow Engine: Lazy TTL expiry releases seats on read and blocks late confirmation", () => {
  const engine = new TicketingEngine({ holdTtlMs: 30_000 });
  const t0 = 2_000_000;

  const hold = engine.holdSeats(1, [9, 10], 1, t0); // B1, B2
  assert.equal(hold.status, "PENDING");

  // Still locked at t0 + 29.9s
  const beforeExpiry = engine.getSeatLayout(1, t0 + 29_900);
  assert.equal(beforeExpiry.find((s) => s.id === 9).status, "LOCKED");

  // At t0 + 30s, lazy overlay treats them as AVAILABLE without any sweeper
  const afterExpiry = engine.getSeatLayout(1, t0 + 30_000);
  assert.equal(afterExpiry.find((s) => s.id === 9).status, "AVAILABLE");
  assert.equal(afterExpiry.find((s) => s.id === 10).status, "AVAILABLE");

  // Confirming after expiry throws SeatLockExpiredError
  assert.throws(
    () => engine.confirmBooking(hold.id, 1, "UPI", t0 + 30_000),
    SeatLockExpiredError,
  );
  assert.equal(engine.getBooking(hold.id, t0 + 30_000).status, "EXPIRED");
});

test("BookMyShow Engine: Two-phase Hold -> Confirm -> Cancel lifecycle restores availability", () => {
  const engine = new TicketingEngine({ holdTtlMs: 30_000 });
  const t0 = 3_000_000;

  const hold = engine.holdSeats(1, [17, 18], 1, t0); // C1, C2 (STANDARD ₹250 each)
  assert.equal(hold.totalAmount, 500);

  const confirmed = engine.confirmBooking(hold.id, 1, "CARD", t0 + 5_000);
  assert.equal(confirmed.status, "CONFIRMED");
  assert.equal(confirmed.paymentMethod, "CARD");

  let layout = engine.getSeatLayout(1, t0 + 5_000);
  assert.equal(layout.find((s) => s.id === 17).status, "BOOKED");
  assert.equal(layout.find((s) => s.id === 18).status, "BOOKED");

  // Attempting to hold a booked seat throws SeatUnavailableError
  assert.throws(() => engine.holdSeats(1, [17], 2, t0 + 6_000), SeatUnavailableError);

  // Cancelling refunds and restores seats to AVAILABLE
  const cancelled = engine.cancelBooking(confirmed.id, 1);
  assert.equal(cancelled.status, "CANCELLED");

  layout = engine.getSeatLayout(1, t0 + 7_000);
  assert.equal(layout.find((s) => s.id === 17).status, "AVAILABLE");
  assert.equal(layout.find((s) => s.id === 18).status, "AVAILABLE");
});

test("BookMyShow Engine: Rejects holding more than MAX_SEATS_PER_BOOKING (4) seats", () => {
  const engine = new TicketingEngine({ holdTtlMs: 30_000 });
  const t0 = 4_000_000;

  assert.equal(MAX_SEATS_PER_BOOKING, 4);

  // Attempting to hold 5 seats throws SeatUnavailableError and leaves all 5 unlocked
  assert.throws(
    () => engine.holdSeats(1, [1, 2, 3, 4, 5], 1, t0),
    SeatUnavailableError,
  );

  const layout = engine.getSeatLayout(1, t0);
  for (const id of [1, 2, 3, 4, 5]) {
    assert.equal(layout.find((s) => s.id === id).status, "AVAILABLE");
  }

  // Holding exactly 4 seats succeeds
  const hold4 = engine.holdSeats(1, [1, 2, 3, 4], 1, t0);
  assert.equal(hold4.seatIds.length, 4);
});
