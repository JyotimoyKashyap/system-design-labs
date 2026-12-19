import test from "node:test";
import assert from "node:assert/strict";
import {
  VendingMachineEngine,
  InvalidTransitionError,
  generateQrMatrix,
  buildUpiUri,
  PAYMENT_TTL_MS,
  MAX_ITEMS_PER_SESSION,
} from "../apps/web/src/lld-demos/vending-machine-lld/engine.ts";

test("VendingMachine Engine: happy path via UPI QR decrements stock and records revenue", () => {
  const vm = new VendingMachineEngine();
  assert.equal(vm.getSnapshot().state, "IDLE");

  let snap = vm.selectSlot("A1", 1000);
  assert.equal(snap.state, "ITEM_SELECTED");
  assert.equal(snap.session?.totalAmount, 120);

  snap = vm.selectSlot("B1", 1100);
  assert.equal(snap.session?.slotCodes.length, 2);
  assert.equal(snap.session?.totalAmount, 150);

  snap = vm.proceedToPay(2000);
  assert.equal(snap.state, "PAYMENT");
  assert.ok(snap.payment?.qrRef.startsWith("UPIQR"));
  assert.match(snap.payment?.upiUri ?? "", /^upi:\/\/pay\?pa=/);
  assert.match(snap.payment?.upiUri ?? "", /am=150\.00/);
  assert.match(snap.payment?.upiUri ?? "", /cu=INR/);
  assert.equal(snap.payment?.expiresAt, 2000 + PAYMENT_TTL_MS);

  snap = vm.handlePaymentSuccess("TXN-UPI-777", 5000);
  assert.equal(snap.state, "DISPENSING");
  assert.equal(snap.activeTransactionId, "TXN-UPI-777");

  snap = vm.onDispenseSuccess(6000);
  assert.equal(snap.state, "IDLE");
  assert.equal(snap.session, null);
  assert.equal(snap.metrics.ordersDispensed, 1);
  assert.equal(snap.metrics.totalRevenue, 150);

  const a1 = snap.slots.find((s) => s.slotCode === "A1");
  const b1 = snap.slots.find((s) => s.slotCode === "B1");
  assert.equal(a1?.quantity, 4);
  assert.equal(b1?.quantity, 6);
  assert.deepEqual(snap.lastDispensed?.slotCodes, ["A1", "B1"]);
});

test("VendingMachine Engine: generates deterministic 21x21 QR matrix with valid finder patterns", () => {
  const uri1 = buildUpiUri({ qrRef: "UPIQR1001", amount: 120, sessionId: "S100" });
  const uri2 = buildUpiUri({ qrRef: "UPIQR1002", amount: 120, sessionId: "S100" });

  const m1a = generateQrMatrix(uri1);
  const m1b = generateQrMatrix(uri1);
  const m2 = generateQrMatrix(uri2);

  assert.equal(m1a.length, 21);
  assert.equal(m1a[0].length, 21);
  assert.deepEqual(m1a, m1b, "QR matrix must be deterministic for the same UPI payload");
  assert.notDeepEqual(m1a, m2, "QR matrix must vary across different QR references");

  // Top-left finder corner center (2..4, 2..4) and outer border must be dark
  assert.equal(m1a[0][0], true);
  assert.equal(m1a[3][3], true);
  assert.equal(m1a[1][1], false);
  // Top-right finder border
  assert.equal(m1a[0][20], true);
  // Bottom-left finder border
  assert.equal(m1a[20][0], true);
});

test("VendingMachine Engine: payment failure retains cart in PAYMENT and allows QR refresh & retry", () => {
  const vm = new VendingMachineEngine();
  vm.selectSlot("A2", 1000);
  const firstPay = vm.proceedToPay(2000);
  const firstQr = firstPay.payment?.qrRef;

  const failed = vm.handlePaymentFailure("UPI_TIMEOUT", 3000);
  assert.equal(failed.state, "PAYMENT");
  assert.equal(failed.lastFailureReason, "UPI_TIMEOUT");
  assert.equal(failed.metrics.failedPayments, 1);
  assert.deepEqual(failed.session?.slotCodes, ["A2"]);

  const retried = vm.regenerateQr(4000);
  assert.equal(retried.state, "PAYMENT");
  assert.equal(retried.lastFailureReason, null);
  assert.equal(retried.payment?.attempt, 2);
  assert.notEqual(retried.payment?.qrRef, firstQr);

  const paid = vm.handlePaymentSuccess(undefined, 5000);
  assert.equal(paid.state, "DISPENSING");
});

test("VendingMachine Engine: cancel from PAYMENT preserves cart; cancel from ITEM_SELECTED clears session", () => {
  const vm = new VendingMachineEngine();
  vm.selectSlot("A3", 1000);
  vm.proceedToPay(2000);

  let snap = vm.cancel(2500);
  assert.equal(snap.state, "ITEM_SELECTED");
  assert.deepEqual(snap.session?.slotCodes, ["A3"]);
  assert.equal(snap.payment, null);

  snap = vm.cancel(3000);
  assert.equal(snap.state, "IDLE");
  assert.equal(snap.session, null);
});

test("VendingMachine Engine: timeout records expired QR and late capture buffers DLQ refund", () => {
  const vm = new VendingMachineEngine();
  vm.selectSlot("A1", 1000);
  const paySnap = vm.proceedToPay(2000);
  const qrRef = paySnap.payment?.qrRef;
  assert.ok(qrRef);

  let snap = vm.onTimeout(2000 + PAYMENT_TTL_MS);
  assert.equal(snap.state, "IDLE");
  assert.equal(snap.session, null);
  assert.equal(snap.expiredQrs.length, 1);
  assert.equal(snap.expiredQrs[0].qrRef, qrRef);
  assert.equal(snap.expiredQrs[0].lateCaptured, false);

  // Late UPI webhook arrives after session closed
  snap = vm.simulateLateCapture(qrRef, 70_000);
  assert.equal(snap.state, "IDLE", "Late capture must not trigger dispensing");
  assert.equal(snap.metrics.ordersDispensed, 0);
  assert.equal(snap.metrics.dlqRefundCount, 1);
  assert.equal(snap.dlqRefunds[0].reason, "LATE_CAPTURE");
  assert.equal(snap.dlqRefunds[0].amount, 120);
  assert.equal(snap.slots.find((s) => s.slotCode === "A1")?.quantity, 5);
});

test("VendingMachine Engine: dispense jam queues auto-refund, jams slot, and preserves stock", () => {
  const vm = new VendingMachineEngine();
  vm.selectSlot("B2", 1000);
  vm.proceedToPay(2000);
  vm.handlePaymentSuccess("TXN-JAM-1", 3000);

  const snap = vm.onDispenseFailed("Coil stuck", 4000);
  assert.equal(snap.state, "IDLE");
  assert.equal(snap.metrics.ordersDispensed, 0);
  assert.equal(snap.metrics.totalRevenue, 0);
  assert.equal(snap.metrics.dlqRefundCount, 1);
  assert.equal(snap.dlqRefunds[0].reason, "DISPENSE_JAM");
  assert.equal(snap.dlqRefunds[0].amount, 90);

  const b2 = snap.slots.find((s) => s.slotCode === "B2");
  assert.equal(b2?.isJammed, true);
  assert.equal(b2?.quantity, 2);

  assert.throws(() => vm.selectSlot("B2", 5000), /jammed/i);
});

test("VendingMachine Engine: maintenance mode blocks selection, supports restock & unjam", () => {
  const vm = new VendingMachineEngine();
  assert.equal(vm.enterMaintenance(1000).state, "MAINTENANCE");

  assert.throws(() => vm.selectSlot("A1", 1100), InvalidTransitionError);

  // Restock pre-empty slot B3
  let snap = vm.restockSlot("B3", undefined, 1200);
  assert.equal(snap.slots.find((s) => s.slotCode === "B3")?.quantity, 8);

  snap = vm.toggleSlotJam("A1", 1300);
  assert.equal(snap.slots.find((s) => s.slotCode === "A1")?.isJammed, true);

  snap = vm.restockAll(1400);
  assert.equal(snap.slots.find((s) => s.slotCode === "A1")?.isJammed, false);
  assert.equal(snap.slots.every((s) => s.quantity === s.capacity), true);

  assert.equal(vm.exitMaintenance(1500).state, "IDLE");
  assert.equal(vm.selectSlot("B3", 1600).state, "ITEM_SELECTED");
});

test("VendingMachine Engine: enforces out-of-order transition guards and cart limits", () => {
  const vm = new VendingMachineEngine();
  assert.throws(() => vm.proceedToPay(), InvalidTransitionError);
  assert.throws(() => vm.handlePaymentSuccess(), InvalidTransitionError);
  assert.throws(() => vm.onDispenseSuccess(), InvalidTransitionError);
  assert.throws(() => vm.exitMaintenance(), InvalidTransitionError);
  assert.throws(() => vm.selectSlot("B3"), /out of stock/i);

  for (let i = 0; i < MAX_ITEMS_PER_SESSION; i++) {
    vm.selectSlot("A1");
  }
  assert.throws(() => vm.selectSlot("A2"), /limit/i);
});
