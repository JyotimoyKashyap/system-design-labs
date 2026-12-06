<!-- hub-metadata
type: lab
id: pg-partition-lab
tag: Databases
tagColor: #0ea5e9
tagTextColor: #fff
title: PostgreSQL Partitioning Degradation Lab
description: A hands-on PostgreSQL 17 lab demonstrating B-Tree index degradation under memory pressure and how live online partitioning restores read performance.
targetDir: pg-partition-lab
-->

# PostgreSQL Partitioning Degradation Lab

A local PostgreSQL 17 lab built to watch database degradation happen live inside a memory-constrained Docker container (`512m` RAM, `64MB` `shared_buffers`), observe how adding a B-Tree index speeds up reads while slowing down writes, and migrate a live multi-million-row table to daily range partitions without downtime.

See [BENCHMARKS.md](./BENCHMARKS.md) for all recorded latencies, cache hit ratios, and `EXPLAIN (ANALYZE, BUFFERS)` results from this lab.

---

## Lab Files

| File | Role |
| --- | --- |
| [`docker-compose.yml`](./docker-compose.yml) | Runs `postgres:17` (`partition_lab`, user `lab`, password `lab`) capped at `512m` RAM, `256mb` `/dev/shm`, `shared_buffers=64MB`, `effective_cache_size=128MB`, `work_mem=4MB`, `pg_stat_statements`, and `track_io_timing=on`. |
| [`init.sql`](./init.sql) | Enables `pg_stat_statements` and creates the initial unpartitioned `posts` table (`id`, `created_at`, `title`, `description`, `url`). |
| [`app.py`](./app.py) | Standalone FastAPI + SSE telemetry dashboard (`http://127.0.0.1:8000`) polling Postgres stats and `docker stats` CPU/RAM. |
| [`insert_posts.py`](./insert_posts.py) | Standalone writer streaming `COPY` batches with random `created_at` values across a 30-day window (`2026-12-01` – `2026-12-31`). |
| [`read_posts.py`](./read_posts.py) | Standalone reader querying random 6-hour `created_at` slices (`SELECT count(*), max(created_at) FROM posts WHERE created_at BETWEEN ...`). |
| [`partition_online.py`](./partition_online.py) | Zero-downtime online partitioning script (shadow partitioned table, transition-table sync trigger, chunked backfill, local indexes, atomic table rename). |
| [`BENCHMARKS.md`](./BENCHMARKS.md) | Recorded latencies, buffer cache hit rates, and `EXPLAIN (ANALYZE, BUFFERS)` comparisons across Stage 1 (unindexed), Stage 2 (indexed), and Stage 3 (partitioned). |

---

## Quick Start

### 1. Start PostgreSQL
```bash
cd pg-partition-lab
docker compose up -d
docker compose ps
```

*(Wait until `pg-partition-lab-db` shows `healthy`. Connect anytime with `docker exec -it pg-partition-lab-db psql -U lab -d partition_lab` or URI `postgresql://lab:lab@localhost:5432/partition_lab`.)*

### 2. Install Python Dependencies
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 3. Run the Dashboard, Writer, and Reader (3 Separate Terminals)
Each script runs independently—open 3 terminal tabs inside `pg-partition-lab/`:

**Terminal 1 — Live Telemetry Dashboard (`http://127.0.0.1:8000`):**
```bash
source .venv/bin/activate
python app.py
```

**Terminal 2 — Writer (`insert_posts.py`):**
```bash
source .venv/bin/activate
python insert_posts.py
```

**Terminal 3 — Reader (`read_posts.py`):**
```bash
source .venv/bin/activate
python read_posts.py
```

Open **http://127.0.0.1:8000** in your browser (supports light/dark toggle in the header).

---

## How to Stop / Kill the Scripts

### Stop Cleanly in Each Terminal
Press **`Ctrl+C`** in the terminal tab of whichever script you want to stop. (`app.py`, `insert_posts.py`, and `read_posts.py` all handle `SIGINT` and exit cleanly—even while the dashboard tab is open in your browser.)

### Stop From Another Terminal (`pkill`)
Stop individual scripts:
```bash
pkill -f insert_posts.py   # stop only the writer
pkill -f read_posts.py     # stop only the reader
pkill -f app.py            # stop only the dashboard
```

Stop all three Python scripts at once:
```bash
pkill -f "insert_posts.py|read_posts.py|app.py"
```

Verify nothing is still running:
```bash
pgrep -fl "insert_posts.py|read_posts.py|app.py"
```

### Stop PostgreSQL
```bash
docker compose down        # stops container, preserves data in pgdata volume
docker compose down -v     # stops container AND wipes pgdata volume for a fresh reset
```

---

## How to Play Around With the Experiment

### Stage 1: Watch the Unindexed Table Degrade
Let `insert_posts.py` and `read_posts.py` run together for a few minutes. Without an index on `created_at`, writes stay fast (`~12.5–15 ms`) while read latency climbs steadily as sequential scans outgrow `64MB` `shared_buffers`.

### Stage 2: Add an Index Zero-Downtime (`CREATE INDEX CONCURRENTLY`)
While reads and writes are still running, build the `created_at` index in a 4th terminal without blocking writes:
```bash
docker exec -it pg-partition-lab-db psql -U lab -d partition_lab -c "CREATE INDEX CONCURRENTLY idx_posts_created_at ON posts (created_at);"
```
Watch the dashboard: read latency drops sharply, then write latency climbs once `idx_posts_created_at` outgrows `64MB` `shared_buffers`.

### Stage 3: Partition the Live Table On the Fly
While `insert_posts.py` and `read_posts.py` are running, run the online migration in a 4th terminal:
```bash
source .venv/bin/activate
python partition_online.py
```
`partition_online.py` creates `posts_part` (31 daily partitions + `DEFAULT`), attaches a live sync trigger, backfills in 50k chunks, builds local indexes, and swaps `posts` ↔ `posts_part` atomically—while `read_posts.py` and `insert_posts.py` auto-reconnect across the millisecond lock.

### Useful Environment Variables to Tune Workload
- **Writer (`insert_posts.py`):**
  ```bash
  BATCH_SIZE=1000 INSERT_SLEEP_SEC=0.01 python insert_posts.py
  ```
- **Reader (`read_posts.py`):**
  ```bash
  READ_SLEEP_SEC=0.05 python read_posts.py
  ```
- **Online Partitioner (`partition_online.py`):**
  ```bash
  BACKFILL_CHUNK_SIZE=25000 BACKFILL_SLEEP_SEC=0.05 python partition_online.py
  ```
- **Custom Postgres URL / Container:** Set `DATABASE_URL` (default `postgresql://lab:lab@localhost:5432/partition_lab`) or `PG_CONTAINER_NAME` (default `pg-partition-lab-db`).

### Useful `psql` Inspection Commands
```bash
# Check partition count on posts
docker exec -it pg-partition-lab-db psql -U lab -d partition_lab -c "SELECT count(*) FROM pg_inherits i JOIN pg_class p ON p.oid = i.inhparent WHERE p.relname = 'posts';"

# Inspect per-partition heap and index sizes
docker exec -it pg-partition-lab-db psql -U lab -d partition_lab -c "SELECT c.relname, pg_size_pretty(pg_relation_size(c.oid)) AS heap, pg_size_pretty(pg_indexes_size(c.oid)) AS idx FROM pg_inherits i JOIN pg_class p ON p.oid = i.inhparent JOIN pg_class c ON c.oid = i.inhrelid WHERE p.relname = 'posts' ORDER BY c.relname;"

# Compare query plan and disk I/O with EXPLAIN (ANALYZE, BUFFERS)
docker exec -it pg-partition-lab-db psql -U lab -d partition_lab -c "EXPLAIN (ANALYZE, BUFFERS) SELECT count(*), max(created_at) FROM posts WHERE created_at BETWEEN '2026-12-10 00:00:00+00' AND '2026-12-10 06:00:00+00';"

# Check index buffer cache hit ratios
docker exec -it pg-partition-lab-db psql -U lab -d partition_lab -c "SELECT indexrelname, idx_blks_read, idx_blks_hit, round(100.0 * idx_blks_hit / NULLIF(idx_blks_hit + idx_blks_read, 0), 2) AS hit_pct FROM pg_statio_user_indexes WHERE relname LIKE 'posts%' ORDER BY idx_blks_read DESC LIMIT 10;"
```

*(Note: After partitioning finishes, the old unpartitioned table is preserved as `posts_legacy_<timestamp>`. Drop it whenever you want to reclaim disk space: `DROP TABLE posts_legacy_<timestamp>;`.)*
