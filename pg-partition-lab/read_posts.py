import os
import random
import signal
import sys
import time
from datetime import datetime, timedelta, timezone

import psycopg

DSN = os.getenv("DATABASE_URL", "postgresql://lab:lab@localhost:5432/partition_lab")
SLEEP_SEC = float(os.getenv("READ_SLEEP_SEC", "0.02"))
BASE_TIME = datetime(2026, 12, 1, 0, 0, 0, tzinfo=timezone.utc)
WINDOW_SECONDS = 30 * 24 * 60 * 60
RANGE_SECONDS = 6 * 60 * 60  # 6-hour slice

running = True


def handle_stop(_signum, _frame):
    global running
    running = False


signal.signal(signal.SIGINT, handle_stop)
signal.signal(signal.SIGTERM, handle_stop)


def percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = min(len(sorted_vals) - 1, int(len(sorted_vals) * pct))
    return sorted_vals[idx]


def main():
    print(f"[reader] Connecting to {DSN} (sleep={SLEEP_SEC}s)")
    total_queries = 0
    latencies: list[float] = []
    last_report = time.perf_counter()

    while running:
        try:
            with psycopg.connect(DSN, autocommit=True) as conn:
                while running:
                    start = BASE_TIME + timedelta(seconds=random.randint(0, WINDOW_SECONDS - RANGE_SECONDS))
                    end = start + timedelta(seconds=RANGE_SECONDS)

                    t0 = time.perf_counter()
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            SELECT count(*), max(created_at)
                            FROM posts
                            WHERE created_at BETWEEN %s AND %s
                            """,
                            (start, end),
                        )
                        cur.fetchone()
                    elapsed_ms = (time.perf_counter() - t0) * 1000

                    total_queries += 1
                    latencies.append(elapsed_ms)

                    now = time.perf_counter()
                    if now - last_report >= 2.0:
                        lat_sorted = sorted(latencies)
                        qps = len(latencies) / (now - last_report)
                        p50 = percentile(lat_sorted, 0.50)
                        p95 = percentile(lat_sorted, 0.95)
                        print(
                            f"[reader] queries={total_queries:,} | qps={qps:.1f}/s | p50={p50:.1f}ms | p95={p95:.1f}ms",
                            flush=True,
                        )
                        latencies.clear()
                        last_report = now

                    if SLEEP_SEC > 0 and running:
                        time.sleep(SLEEP_SEC)
        except psycopg.Error as exc:
            if not running:
                break
            print(f"[reader] Transient DB error ({exc}); reconnecting in 0.1s...", file=sys.stderr, flush=True)
            time.sleep(0.1)

    print(f"[reader] Stopped after {total_queries:,} queries.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"[reader] Error: {exc}", file=sys.stderr)
        sys.exit(1)
