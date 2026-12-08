import test from "node:test";
import assert from "node:assert/strict";
import {
  DuplicateVehicleError,
  ParkingFullError,
  ParkingLotEngine,
  TicketNotFoundError,
} from "../apps/web/src/lld-demos/parking-spot-lld/engine.ts";
import {
  BAY_BY_ID,
  buildDriveToBayPath,
  buildDriveToExitBoothPath,
  ENTRY_STOP_X,
  evaluatePathAtDistance,
  EXIT_STOP_X,
  FLOORPLAN_BAYS,
  getPathLength,
  LANE_Y,
} from "../apps/web/src/lld-demos/parking-spot-lld/floorplan.ts";

test("ParkingSpot Engine: Allocates lowest-floor compatible spots first and recycles cleanly on release", () => {
  const engine = new ParkingLotEngine();
  const t0 = 1_000_000;

  // First sedan claims Floor 0 priority StandardSpot (F0-S1)
  const t1 = engine.assignVehicle({ licensePlate: "ka-01-ab-1001", size: "SEDAN" }, { nowMs: t0 });
  assert.equal(t1.spotLabel, "F0-S1");
  assert.equal(t1.floorNumber, 0);
  assert.equal(t1.vehicle.licensePlate, "KA-01-AB-1001");

  // Second sedan falls through to Floor 1 (F1-S1)
  const t2 = engine.assignVehicle({ licensePlate: "KA-01-AB-1002", size: "SEDAN" }, { nowMs: t0 });
  assert.equal(t2.spotLabel, "F1-S1");
  assert.equal(t2.floorNumber, 1);

  // Releasing Floor 0 returns F0-S1 to front of queue so next sedan reclaims Floor 0
  engine.releaseVehicle(t1.id, t0 + 3_600_000);
  const t3 = engine.assignVehicle({ licensePlate: "KA-01-AB-1003", size: "COMPACT" }, { nowMs: t0 + 3_600_000 });
  assert.equal(t3.spotLabel, "F0-S1");
});

test("ParkingSpot Engine: Rejects duplicate active license plates and exhausted pools", () => {
  const engine = new ParkingLotEngine();
  const t0 = 2_000_000;

  engine.assignVehicle({ licensePlate: "KA-02-TR-0001", size: "TRUCK" }, { nowMs: t0 });

  assert.throws(
    () => engine.assignVehicle({ licensePlate: "ka-02-tr-0001", size: "TRUCK" }, { nowMs: t0 + 1000 }),
    DuplicateVehicleError,
  );

  // Second truck succeeds on F0-T2; third truck hits ParkingFullError
  engine.assignVehicle({ licensePlate: "KA-02-TR-0002", size: "TRUCK" }, { nowMs: t0 + 2000 });
  assert.throws(
    () => engine.assignVehicle({ licensePlate: "KA-02-TR-0003", size: "TRUCK" }, { nowMs: t0 + 3000 }),
    ParkingFullError,
  );
});

test("ParkingSpot Engine: Dynamic FareCalculator computes Base, Peak (+50%), and EV/Heavy surcharges", () => {
  const engine = new ParkingLotEngine();
  const t0 = 3_000_000;

  // EV sedan on Floor 0: baseFee ₹60/hr, additionalFee ₹40, peak entry (+50% of baseFare)
  const evTicket = engine.assignVehicle(
    { licensePlate: "KA-05-EV-9090", size: "SEDAN", isElectric: true },
    { nowMs: t0, isPeak: true },
  );
  assert.equal(evTicket.spotCategory, "EvChargingSpot");
  assert.equal(evTicket.spotLabel, "F0-E1");

  // 2 hours elapsed: base=120, peak serviceFee=60, ev additionalFare=40 -> total 220
  const receipt = engine.releaseVehicle(evTicket.id, t0 + 2 * 3_600_000);
  assert.equal(receipt.durationHours, 2);
  assert.equal(receipt.fare.baseFare, 120);
  assert.equal(receipt.fare.serviceFee, 60);
  assert.equal(receipt.fare.additionalFare, 40);
  assert.equal(receipt.fare.totalFare, 220);

  // Releasing an already closed ticket throws TicketNotFoundError
  assert.throws(() => engine.releaseVehicle(evTicket.id, t0 + 3 * 3_600_000), TicketNotFoundError);
});

test("ParkingSpot Single-Floor & Floorplan: Maps all 10 Ground Floor spots to valid entry/exit trajectories", () => {
  const engine = ParkingLotEngine.singleFloor();
  const spots = engine.getSpots();
  assert.equal(spots.length, 10);
  assert.equal(FLOORPLAN_BAYS.length, 10);

  for (const spot of spots) {
    assert.equal(spot.floorNumber, 0);
    const bay = BAY_BY_ID[spot.id];
    assert.ok(bay, `Missing floorplan geometry for ${spot.id}`);

    const entryPath = buildDriveToBayPath(bay);
    const entryStart = evaluatePathAtDistance(entryPath, 0);
    const entryEnd = evaluatePathAtDistance(entryPath, getPathLength(entryPath));
    assert.equal(Math.round(entryStart.x), ENTRY_STOP_X);
    assert.equal(Math.round(entryStart.y), LANE_Y);
    assert.equal(Math.round(entryEnd.x), bay.parkX);
    assert.equal(Math.round(entryEnd.y), bay.parkY);
    assert.equal(Math.round(entryEnd.angleDeg), bay.parkAngleDeg);

    const exitPath = buildDriveToExitBoothPath(bay);
    const exitStart = evaluatePathAtDistance(exitPath, 0);
    const exitEnd = evaluatePathAtDistance(exitPath, getPathLength(exitPath));
    assert.equal(Math.round(exitStart.x), bay.parkX);
    assert.equal(Math.round(exitStart.y), bay.parkY);
    assert.equal(Math.round(exitStart.angleDeg), bay.parkAngleDeg);
    assert.equal(Math.round(exitEnd.x), EXIT_STOP_X);
    assert.equal(Math.round(exitEnd.y), LANE_Y);
    assert.equal(Math.round(exitEnd.angleDeg), 0);
  }
});
