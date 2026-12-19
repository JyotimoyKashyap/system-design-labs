import test from "node:test";
import assert from "node:assert/strict";
import { TaskManagementEngine } from "../apps/web/src/lld-demos/task-management-system/engine.ts";

test("TaskManagementEngine: Cache-Aside read hits, misses, backfills, and LRU evicts", () => {
  const sys = new TaskManagementEngine({ cacheCapacity: 2, seedTasks: false });

  const t1 = sys.saveTask("Task 1", "alice", "TODO");
  const t2 = sys.saveTask("Task 2", "bob", "TODO");
  assert.deepEqual(sys.getSnapshot().cacheOrder, [t2.id, t1.id]);

  // Hit Task 1 -> promotes Task 1 to HEAD; Task 2 becomes LRU
  const hitRes = sys.getTask(t1.id);
  assert.equal(hitRes.cacheHit, true);
  assert.deepEqual(sys.getSnapshot().cacheOrder, [t1.id, t2.id]);

  // Save Task 3 -> evicts Task 2 from LRU cache (still in DB!)
  const t3 = sys.saveTask("Task 3", "priya", "TODO");
  let snap = sys.getSnapshot();
  assert.equal(snap.metrics.evictions, 1);
  assert.deepEqual(snap.cacheOrder, [t3.id, t1.id]);
  assert.equal(snap.metrics.totalTasks, 3);

  // Reading Task 2 misses cache, loads from DB, backfills, and evicts Task 1
  const missRes = sys.getTask(t2.id);
  assert.equal(missRes.cacheHit, false);
  assert.equal(missRes.task?.id, t2.id);
  snap = sys.getSnapshot();
  assert.equal(snap.metrics.cacheMisses, 1);
  assert.equal(snap.metrics.evictions, 2);
  assert.deepEqual(snap.cacheOrder, [t2.id, t3.id]);
});

test("TaskManagementEngine: UpdateTaskRequest emits domain events with no-op guards and Write-Through", () => {
  const sys = new TaskManagementEngine({ cacheCapacity: 2, seedTasks: false });
  const t = sys.saveTask("Refactor DAO", null, "TODO");
  const beforeEvents = sys.getSnapshot().metrics.eventsPublished;

  // No-op update emits zero new events
  sys.updateTask({ id: t.id, status: "TODO", assignee: null });
  assert.equal(sys.getSnapshot().metrics.eventsPublished, beforeEvents);

  // Atomic DTO update changing both status and assignee emits 2 domain events
  sys.updateTask({ id: t.id, status: "IN_PROGRESS", assignee: "alice" });
  const snap = sys.getSnapshot();
  assert.equal(snap.metrics.eventsPublished, beforeEvents + 2);
  assert.equal(snap.tasks[0].status, "IN_PROGRESS");
  assert.equal(snap.tasks[0].assignee, "alice");
});

test("TaskManagementEngine: subscriber deduplication and per-subscriber failure isolation", () => {
  const sys = new TaskManagementEngine({ cacheCapacity: 2, seedTasks: false });

  // Duplicate subscribe should be blocked by addIfAbsent semantics
  const dup = sys.registerSubscriber("email");
  assert.equal(dup.added, false);

  sys.saveTask("Test Fault Isolation", "alice", "TODO");
  const snap = sys.getSnapshot();
  const email = snap.subscribers.find((s) => s.id === "email");
  const audit = snap.subscribers.find((s) => s.id === "audit");
  const webhook = snap.subscribers.find((s) => s.id === "webhook");

  assert.equal(email?.deliveredCount, 1);
  assert.equal(audit?.deliveredCount, 1);
  assert.equal(webhook?.failedCount, 1);
});

test("TaskManagementEngine: delete invalidates cache and removes from DB", () => {
  const sys = new TaskManagementEngine({ cacheCapacity: 2, seedTasks: false });
  const t = sys.saveTask("Temp Task", "bob", "TODO");

  assert.equal(sys.deleteTask(t.id), true);
  const snap = sys.getSnapshot();
  assert.equal(snap.metrics.totalTasks, 0);
  assert.deepEqual(snap.cacheOrder, []);
  assert.equal(sys.getTask(t.id).task, null);
});
