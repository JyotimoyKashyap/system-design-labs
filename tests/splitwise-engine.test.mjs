import test from "node:test";
import assert from "node:assert/strict";
import {
  SplitwiseEngine,
  calculateSplits,
  simplifyDebts,
} from "../apps/web/src/lld-demos/splitwise-lld/engine.ts";

test("calculateSplits: EQUAL distributes remainder cents deterministically with zero penny drift", () => {
  const threeWay = calculateSplits(10000, "EQUAL", [
    { userId: "u1" },
    { userId: "u2" },
    { userId: "u3" },
  ]);
  assert.deepEqual(
    threeWay.map((s) => s.amountCents),
    [3334, 3333, 3333],
  );
  assert.equal(
    threeWay.reduce((a, b) => a + b.amountCents, 0),
    10000,
  );

  const sixWay = calculateSplits(10000, "EQUAL", [
    { userId: "u1" },
    { userId: "u2" },
    { userId: "u3" },
    { userId: "u4" },
    { userId: "u5" },
    { userId: "u6" },
  ]);
  assert.deepEqual(
    sixWay.map((s) => s.amountCents),
    [1667, 1667, 1667, 1667, 1666, 1666],
  );
});

test("calculateSplits: validates EXACT and PERCENT sums strictly", () => {
  assert.throws(
    () =>
      calculateSplits(1000, "EXACT", [
        { userId: "u1", exactCents: 600 },
        { userId: "u2", exactCents: 350 },
      ]),
    /must equal total/i,
  );

  assert.throws(
    () =>
      calculateSplits(1000, "PERCENT", [
        { userId: "u1", percent: 50 },
        { userId: "u2", percent: 40 },
      ]),
    /100%/i,
  );

  const pct = calculateSplits(1000, "PERCENT", [
    { userId: "u1", percent: 33.33 },
    { userId: "u2", percent: 33.33 },
    { userId: "u3", percent: 33.34 },
  ]);
  assert.equal(
    pct.reduce((a, b) => a + b.amountCents, 0),
    1000,
  );
});

test("SplitwiseEngine: maintains symmetric balances, canonical lock ordering, and zero system drift", () => {
  const sw = new SplitwiseEngine({ seed: false });

  // Alice pays $100 split equally with Bob & Charlie
  const exp1 = sw.createExpense({
    description: "Dinner",
    amountCents: 10000,
    paidByUserId: "u1",
    groupId: "g1",
    splitType: "EQUAL",
    inputs: [{ userId: "u1" }, { userId: "u2" }, { userId: "u3" }],
  });
  assert.deepEqual(exp1.locksAcquired, ["u1 < u2", "u1 < u3"]);

  // Opposing expense: Bob pays $10 split equally with Alice (canonical lock still u1 < u2!)
  const exp2 = sw.createExpense({
    description: "Coffee",
    amountCents: 1000,
    paidByUserId: "u2",
    groupId: "g1",
    splitType: "EQUAL",
    inputs: [{ userId: "u1" }, { userId: "u2" }],
  });
  assert.deepEqual(exp2.locksAcquired, ["u1 < u2"]);

  const snap = sw.getSnapshot();
  assert.equal(snap.metrics.systemDriftCents, 0);

  const alice = sw.getUserBalanceSheet("u1");
  const bob = sw.getUserBalanceSheet("u2");
  // Bob owed Alice $33.33 minus Alice owing Bob $5.00 = $28.33
  assert.equal(alice.pairwise.find((p) => p.friendId === "u2")?.netCents, 2833);
  assert.equal(bob.pairwise.find((p) => p.friendId === "u1")?.netCents, -2833);
});

test("SplitwiseEngine: settlePair zeroes pairwise edge and updates drift to 0", () => {
  const sw = new SplitwiseEngine({ seed: true });
  // Seeded: Bob (u2) owes Alice (u1) $33.33, Charlie (u3) owes Alice (u1) $33.33
  assert.equal(sw.settlePair("u2", "u1"), true);
  const snap = sw.getSnapshot();
  assert.equal(snap.metrics.systemDriftCents, 0);
  assert.equal(snap.pairwiseEdges.length, 1);
  assert.equal(snap.pairwiseEdges[0].fromUserId, "u3");
  assert.equal(snap.pairwiseEdges[0].toUserId, "u1");
});

test("simplifyDebts: collapses transitive chain A->B->C into single A->C edge", () => {
  const net = new Map([
    ["A", -5000],
    ["B", 0],
    ["C", 5000],
  ]);
  const edges = simplifyDebts(net);
  assert.deepEqual(edges, [{ fromUserId: "A", toUserId: "C", amountCents: 5000 }]);
});

test("SplitwiseEngine: group membership toggles cleanly", () => {
  const sw = new SplitwiseEngine({ seed: false });
  assert.equal(sw.getSnapshot().groups[0].memberIds.includes("u5"), false);
  const snap = sw.toggleGroupMember("g1", "u5");
  assert.equal(snap.groups[0].memberIds.includes("u5"), true);
});
