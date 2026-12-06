import os
import random
import signal
import string
import sys
import time
from datetime import datetime, timedelta, timezone

import psycopg

DSN = os.getenv("DATABASE_URL", "postgresql://lab:lab@localhost:5432/partition_lab")
BATCH_SIZE = int(os.getenv("BATCH_SIZE", "500"))
SLEEP_SEC = float(os.getenv("INSERT_SLEEP_SEC", "0.05"))
BASE_TIME = datetime(2026, 12, 1, 0, 0, 0, tzinfo=timezone.utc)
WINDOW_SECONDS = 30 * 24 * 60 * 60

running = True


def handle_stop(_signum, _frame):
    global running
    running = False


signal.signal(signal.SIGINT, handle_stop)
signal.signal(signal.SIGTERM, handle_stop)


def random_text(length: int) -> str:
    return "".join(random.choices(string.ascii_letters + string.digits + " ", k=length)).strip()


def main():
    print(f"[writer] Connecting to {DSN} (batch_size={BATCH_SIZE}, sleep={SLEEP_SEC}s)")
    total_rows = 0
    batch_count = 0
    last_report = time.perf_counter()
    rows_since_report = 0

    while running:
        try:
            with psycopg.connect(DSN, autocommit=True) as conn:
                while running:
                    t0 = time.perf_counter()
                    with conn.cursor() as cur:
                        with cur.copy("COPY posts (created_at, title, description, url) FROM STDIN") as copy:
                            for i in range(BATCH_SIZE):
                                ts = BASE_TIME + timedelta(seconds=random.randint(0, WINDOW_SECONDS))
                                title = f"Post {random_text(24)}"
                                desc = random_text(140)
                                url = f"https://example.com/posts/{random.randint(1, 10_000_000)}-{i}"
                                copy.write_row((ts, title, desc, url))

                    elapsed_ms = (time.perf_counter() - t0) * 1000
                    total_rows += BATCH_SIZE
                    rows_since_report += BATCH_SIZE
                    batch_count += 1

                    now = time.perf_counter()
                    if now - last_report >= 2.0:
                        rate = rows_since_report / (now - last_report)
                        print(
                            f"[writer] total={total_rows:,} rows | rate={rate:,.0f} rows/s | last_batch={elapsed_ms:.1f}ms",
                            flush=True,
                        )
                        last_report = now
                        rows_since_report = 0

                    if SLEEP_SEC > 0 and running:
                        time.sleep(SLEEP_SEC)
        except psycopg.Error as exc:
            if not running:
                break
            print(f"[writer] Transient DB error ({exc}); reconnecting in 0.1s...", file=sys.stderr, flush=True)
            time.sleep(0.1)

    print(f"[writer] Stopped after {batch_count} batches ({total_rows:,} rows).")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"[writer] Error: {exc}", file=sys.stderr)
        sys.exit(1)
