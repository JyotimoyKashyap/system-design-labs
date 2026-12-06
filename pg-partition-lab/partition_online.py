import os
import sys
import time
from datetime import datetime, timedelta, timezone

import psycopg

DSN = os.getenv("DATABASE_URL", "postgresql://lab:lab@localhost:5432/partition_lab")
CHUNK_SIZE = int(os.getenv("BACKFILL_CHUNK_SIZE", "50000"))
CHUNK_SLEEP_SEC = float(os.getenv("BACKFILL_SLEEP_SEC", "0.02"))
START_DAY = datetime(2026, 12, 1, 0, 0, 0, tzinfo=timezone.utc)
NUM_DAYS = 31  # 2026-12-01 through 2026-12-31


def main() -> None:
    overall_t0 = time.perf_counter()
    print(f"[partition] Connecting to {DSN}")

    with psycopg.connect(DSN, autocommit=True) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT c.relkind::text
                FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname = 'posts'
                """
            )
            row = cur.fetchone()
            if not row:
                print("[partition] Error: table 'public.posts' does not exist.", file=sys.stderr)
                sys.exit(1)
            if row[0] == "p":
                print("[partition] 'public.posts' is already partitioned. Nothing to do.")
                return

            print("[partition] Step 1/5: Creating shadow partitioned table 'posts_part' + 31 daily partitions...")
            cur.execute("DROP TRIGGER IF EXISTS trg_sync_posts_to_part ON posts;")
            cur.execute("DROP TABLE IF EXISTS posts_part CASCADE;")
            cur.execute(
                """
                CREATE TABLE posts_part (
                    id BIGINT NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL,
                    title TEXT NOT NULL,
                    description TEXT,
                    url TEXT NOT NULL,
                    PRIMARY KEY (id, created_at)
                ) PARTITION BY RANGE (created_at);
                """
            )

            for offset in range(NUM_DAYS):
                day_start = START_DAY + timedelta(days=offset)
                day_end = day_start + timedelta(days=1)
                part_name = f"posts_part_{day_start.strftime('%Y_%m_%d')}"
                cur.execute(
                    f"""
                    CREATE TABLE {part_name} PARTITION OF posts_part
                    FOR VALUES FROM ('{day_start.isoformat()}') TO ('{day_end.isoformat()}');
                    """
                )

            cur.execute("CREATE TABLE posts_part_default PARTITION OF posts_part DEFAULT;")

            print("[partition] Step 2/5: Attaching live transition-table sync trigger on 'posts'...")
            cur.execute(
                """
                CREATE OR REPLACE FUNCTION sync_posts_to_part()
                RETURNS TRIGGER AS $$
                BEGIN
                    INSERT INTO posts_part (id, created_at, title, description, url)
                    SELECT id, created_at, title, description, url
                    FROM new_rows
                    ON CONFLICT (id, created_at) DO NOTHING;
                    RETURN NULL;
                END;
                $$ LANGUAGE plpgsql;
                """
            )
            cur.execute(
                """
                CREATE TRIGGER trg_sync_posts_to_part
                AFTER INSERT ON posts
                REFERENCING NEW TABLE AS new_rows
                FOR EACH STATEMENT
                EXECUTE FUNCTION sync_posts_to_part();
                """
            )

            cur.execute("SELECT COALESCE(MIN(id), 1), COALESCE(MAX(id), 0) FROM posts;")
            min_id, cutoff_id = cur.fetchone()
            print(
                f"[partition] Trigger active. Backfilling historical id range [{min_id:,} .. {cutoff_id:,}] "
                f"in chunks of {CHUNK_SIZE:,}..."
            )

            print("[partition] Step 3/5: Chunked backfill in progress...")
            backfill_t0 = time.perf_counter()
            last_log = backfill_t0
            copied_total = 0

            if cutoff_id >= min_id:
                cur_id = min_id
                while cur_id <= cutoff_id:
                    end_id = min(cur_id + CHUNK_SIZE - 1, cutoff_id)
                    cur.execute(
                        """
                        INSERT INTO posts_part (id, created_at, title, description, url)
                        SELECT id, created_at, title, description, url
                        FROM posts
                        WHERE id BETWEEN %s AND %s
                        ON CONFLICT (id, created_at) DO NOTHING;
                        """,
                        (cur_id, end_id),
                    )
                    copied_total += cur.rowcount or 0
                    cur_id = end_id + 1

                    now = time.perf_counter()
                    if now - last_log >= 2.0 or cur_id > cutoff_id:
                        pct = ((end_id - min_id + 1) / max(1, cutoff_id - min_id + 1)) * 100.0
                        rate = copied_total / max(0.1, now - backfill_t0)
                        print(
                            f"  [backfill] {pct:5.1f}% | up to id={end_id:,} | "
                            f"copied={copied_total:,} rows ({rate:,.0f} rows/s)",
                            flush=True,
                        )
                        last_log = now

                    if CHUNK_SLEEP_SEC > 0 and cur_id <= cutoff_id:
                        time.sleep(CHUNK_SLEEP_SEC)

            print("[partition] Step 4/5: Building local partition indexes + running ANALYZE...")
            idx_t0 = time.perf_counter()
            cur.execute("CREATE INDEX idx_posts_part_created_at ON posts_part (created_at);")
            cur.execute("ANALYZE posts_part;")
            print(f"  [index] Partition indexes + ANALYZE finished in {(time.perf_counter() - idx_t0):.2f}s")

            print("[partition] Step 5/5: Performing atomic cutover swap...")
            cutover_t0 = time.perf_counter()
            legacy_name = f"posts_legacy_{int(time.time())}"
            legacy_idx_name = f"idx_{legacy_name}_created_at"

            with conn.transaction():
                cur.execute("LOCK TABLE posts IN ACCESS EXCLUSIVE MODE;")
                cur.execute("DROP TRIGGER IF EXISTS trg_sync_posts_to_part ON posts;")
                cur.execute("DROP FUNCTION IF EXISTS sync_posts_to_part();")

                # Safety catch-up in case any concurrent transaction committed around trigger creation
                cur.execute(
                    """
                    INSERT INTO posts_part (id, created_at, title, description, url)
                    SELECT id, created_at, title, description, url
                    FROM posts
                    WHERE id > %s
                    ON CONFLICT (id, created_at) DO NOTHING;
                    """,
                    (cutoff_id,),
                )

                cur.execute(
                    """
                    SELECT setval(
                        'posts_id_seq',
                        GREATEST(
                            (SELECT COALESCE(MAX(id), 1) FROM posts),
                            (SELECT COALESCE(MAX(id), 1) FROM posts_part)
                        )
                    );
                    """
                )
                cur.execute("ALTER TABLE posts_part ALTER COLUMN id SET DEFAULT nextval('posts_id_seq');")
                cur.execute("ALTER SEQUENCE posts_id_seq OWNED BY posts_part.id;")

                cur.execute(f"ALTER INDEX IF EXISTS idx_posts_created_at RENAME TO {legacy_idx_name};")
                cur.execute("ALTER INDEX IF EXISTS idx_posts_part_created_at RENAME TO idx_posts_created_at;")
                cur.execute(f"ALTER TABLE posts RENAME TO {legacy_name};")
                cur.execute("ALTER TABLE posts_part RENAME TO posts;")

            cutover_ms = (time.perf_counter() - cutover_t0) * 1000.0
            total_sec = time.perf_counter() - overall_t0
            print(
                f"[partition] DONE in {total_sec:.1f}s (atomic cutover lock held {cutover_ms:.1f}ms)!\n"
                f"  - 'posts' is now partitioned across {NUM_DAYS + 1} child tables.\n"
                f"  - Old table preserved as '{legacy_name}' (drop when ready: DROP TABLE {legacy_name};)."
            )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"[partition] Error: {exc}", file=sys.stderr)
        sys.exit(1)
