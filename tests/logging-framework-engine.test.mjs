import test from "node:test";
import assert from "node:assert/strict";
import { LoggingFrameworkEngine } from "../apps/web/src/lld-demos/logging-framework-lld/engine.ts";

test("LoggingFrameworkEngine: Flyweight LoggerFactory reuses cached instances", () => {
  const engine = new LoggingFrameworkEngine();
  const a = engine.getLogger("OrderService");
  const b = engine.getLogger("OrderService");
  assert.equal(a.instanceId, b.instanceId);
  assert.equal(b.lookupCount, a.lookupCount + 1);
});

test("LoggingFrameworkEngine: O(1) ordinal level filtering and runtime override", () => {
  const engine = new LoggingFrameworkEngine({ rootLevel: "INFO" });

  // PaymentService defaults to WARN
  const dropped = engine.log("PaymentService", "DEBUG", "card check");
  assert.equal(dropped.status, "FAST_DROPPED");
  assert.equal(dropped.snapshot.metrics.fastDropped, 1);
  assert.equal(dropped.snapshot.queue.length, 0);

  // Surgical runtime override without restart
  engine.setLoggerLevel("PaymentService", "DEBUG");
  const accepted = engine.log("PaymentService", "DEBUG", "card check");
  assert.equal(accepted.status, "ENQUEUED");
  assert.equal(accepted.snapshot.queue.length, 1);
});

test("LoggingFrameworkEngine: bounded AsyncAppender drops on saturation and drains gracefully", () => {
  const engine = new LoggingFrameworkEngine({ queueCapacity: 3 });

  // Blast 5 INFO logs into queue of capacity 3 -> 2 dropped under backpressure
  let snap = engine.blast("OrderService", "INFO", 5);
  assert.equal(snap.queue.length, 3);
  assert.equal(snap.metrics.queueDropped, 2);

  // Consume one, then graceful drain rest
  snap = engine.consumeNext();
  assert.equal(snap.queue.length, 2);
  assert.equal(snap.metrics.written, 1);

  snap = engine.drainAll();
  assert.equal(snap.queue.length, 0);
  assert.equal(snap.metrics.written, 3);
  assert.equal(snap.consoleLines.length, 3);
  assert.equal(snap.fileLines.length, 3);
});

test("LoggingFrameworkEngine: formatter strategy switches TEXT and JSON dynamically", () => {
  const engine = new LoggingFrameworkEngine();
  engine.log("OrderService", "ERROR", "DB timeout");
  engine.drainAll();

  let snap = engine.getSnapshot();
  assert.match(snap.consoleLines[0].formatted, /\[ERROR\]/);

  snap = engine.setFormatter("JSON");
  const parsed = JSON.parse(snap.consoleLines[0].formatted);
  assert.equal(parsed.level, "ERROR");
  assert.equal(parsed.logger, "OrderService");
  assert.equal(parsed.msg, "DB timeout");
});
