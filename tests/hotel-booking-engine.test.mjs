import test from "node:test";
import assert from "node:assert/strict";
import {
  ConflictError,
  HotelBookingEngine,
  ValidationError,
  evaluateCancellationPolicy,
  expandStayNights,
} from "../apps/web/src/lld-demos/hotel-booking-system-lld/engine.ts";

test("HotelBookingEngine: expands half-open [checkIn, checkOut) stay intervals cleanly", () => {
  assert.deepEqual(expandStayNights("2027-01-03", "2027-01-06"), [
    "2027-01-03",
    "2027-01-04",
    "2027-01-05",
  ]);
  assert.throws(() => expandStayNights("2027-01-05", "2027-01-05"), ValidationError);
  assert.throws(() => expandStayNights("2027-01-06", "2027-01-04"), ValidationError);
});

test("HotelBookingEngine: prevents double-booking via optimistic lock @Version conflict", () => {
  const engine = new HotelBookingEngine();
  // Corner Suite has totalInventory = 1; simulate 2 threads racing on [2027-01-03, 2027-01-05)
  const { winner, loserError } = engine.simulateConcurrentRace("rt-cedar-suite", "2027-01-03", "2027-01-05");
  assert.ok(winner, "First thread must win the booking hold");
  assert.ok(loserError, "Second thread must be rejected with optimistic conflict");
  assert.equal(engine.conflictsPrevented, 1);

  const row = engine.getInventoryRow("rt-cedar-suite", "2027-01-03");
  assert.equal(row.bookedRooms, 1);
  assert.equal(row.version, 2);

  // Back-to-back checkout/check-in on 2027-01-05 must succeed!
  const nextGuest = engine.createBooking({
    roomTypeId: "rt-cedar-suite",
    checkIn: "2027-01-05",
    checkOut: "2027-01-07",
    roomsRequested: 1,
    guests: [{ name: "Next Guest", isPrimary: true }],
  });
  assert.equal(nextGuest.status, "PENDING_PAYMENT");
});

test("HotelBookingEngine: enforces idempotent payment replay and releases rooms on decline", () => {
  const engine = new HotelBookingEngine();
  const booking = engine.createBooking({
    roomTypeId: "rt-cedar-king",
    checkIn: "2027-01-02",
    checkOut: "2027-01-04",
    roomsRequested: 1,
    guests: [{ name: "Tester", isPrimary: true }],
  });

  const first = engine.processPayment(booking.id, "CARD", "idem-test-1", true);
  assert.equal(first.replayed, false);
  assert.equal(first.booking.status, "CONFIRMED");

  const replay = engine.processPayment(booking.id, "CARD", "idem-test-1", true);
  assert.equal(replay.replayed, true);
  assert.equal(replay.payment.gatewayReference, first.payment.gatewayReference);
  assert.equal(engine.idempotentReplays, 1);

  // Declined payment releases rooms immediately
  const declinedBooking = engine.createBooking({
    roomTypeId: "rt-cedar-king",
    checkIn: "2027-01-02",
    checkOut: "2027-01-04",
    roomsRequested: 1,
    guests: [{ name: "Declined Guest", isPrimary: true }],
  });
  assert.equal(engine.getInventoryRow("rt-cedar-king", "2027-01-02").bookedRooms, 2);

  engine.processPayment(declinedBooking.id, "WALLET", "idem-decline-1", false);
  assert.equal(declinedBooking.status, "PAYMENT_FAILED");
  assert.equal(engine.getInventoryRow("rt-cedar-king", "2027-01-02").bookedRooms, 1);
});

test("HotelBookingEngine: evaluates TieredCancellationPolicy exactly and blocks double cancel", () => {
  const booking = { status: "CONFIRMED", checkIn: "2027-01-10", totalAmount: 500 };

  assert.deepEqual(evaluateCancellationPolicy(booking, "2027-01-03"), {
    refundAmount: 500,
    refundPercentage: 100,
    policyApplied: "FREE_CANCELLATION_7_PLUS_DAYS",
  });
  assert.deepEqual(evaluateCancellationPolicy(booking, "2027-01-05"), {
    refundAmount: 400,
    refundPercentage: 80,
    policyApplied: "20_PERCENT_FEE_WITHIN_7_DAYS",
  });
  assert.deepEqual(evaluateCancellationPolicy(booking, "2027-01-10"), {
    refundAmount: 0,
    refundPercentage: 0,
    policyApplied: "NO_REFUND_WITHIN_24_HOURS",
  });
  assert.deepEqual(
    evaluateCancellationPolicy({ status: "PENDING_PAYMENT", checkIn: "2027-01-10", totalAmount: 500 }, "2027-01-01"),
    {
      refundAmount: 0,
      refundPercentage: 0,
      policyApplied: "UNPAID_BOOKING_NO_REFUND",
    }
  );

  const engine = new HotelBookingEngine();
  const seeded = engine.bookings[0];
  const res = engine.cancelBooking(seeded.id, "2027-01-01");
  assert.equal(res.refundPercentage, 100);
  assert.equal(engine.getInventoryRow("rt-cedar-suite", "2027-01-08").bookedRooms, 0);
  assert.throws(() => engine.cancelBooking(seeded.id, "2027-01-01"), ConflictError);
});
