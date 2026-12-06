# PostgreSQL Partitioning Lab — Recorded Benchmarks

All measurements below were captured directly from the running lab environment (`postgres:17` inside a resource-constrained Docker container).

---

## 1. Baseline Environment (Docker + PostgreSQL Config)

From [docker-compose.yml](./docker-compose.yml) and `SHOW` in `psql`:

| Setting | Value | Purpose |
| --- | --- | --- |
| PostgreSQL version | `PostgreSQL 17.12` (`aarch64-unknown-linux-gnu`) | Target database engine |
| Container memory limit (`mem_limit`) | `512m` | Simulates tight RAM pressure |
| Shared memory (`shm_size`) | `256mb` | Container `/dev/shm` |
| `shared_buffers` | `64MB` | Postgres buffer pool ceiling |
| `effective_cache_size` | `128MB` | Planner cache assumption |
| `work_mem` | `4MB` | Per-sort/hash operation memory |
| `shared_preload_libraries` | `pg_stat_statements` | Statement-level timing & counts |
| `track_io_timing` | `on` | Measures exact block read I/O time |

### Workload
- **Schema (`posts`):** `id BIGSERIAL PRIMARY KEY`, `created_at TIMESTAMPTZ`, `title TEXT`, `description TEXT`, `url TEXT`
- **Writer ([insert_posts.py](./insert_posts.py)):** `COPY posts (created_at, title, description, url) FROM STDIN` in 500–1,000-row batches with random `created_at` spread across a 30-day window (`2026-12-01` to `2026-12-31`).
- **Reader ([read_posts.py](./read_posts.py)):** Random 6-hour slice aggregate:
  ```sql
  SELECT count(*), max(created_at)
  FROM posts
  WHERE created_at BETWEEN $1 AND $2;
  ```

---

## 2. Stage 1 — Unindexed Table (`posts_pkey` only)

### Observed Live Telemetry as Table Grew
- **At ~2.95M rows** (~764 MB heap + ~64.5 MB `posts_pkey`):
  - **Write latency:** `p50 14.96 ms` / `p95 17.05 ms` (~25,000 rows/s)
  - **Read latency:** `p50 286.41 ms` / `p95 393.85 ms` (~2.5–3.0 qps)
  - **Buffer cache hit ratio:** `15.93% – 25.73%` (`206k – 260k blks_read/s`)
- **At ~5.10M rows** (~1,322 MB heap + ~110 MB `posts_pkey`):
  - **Write latency:** `p50 14.71 ms` / `p95 17.34 ms` (~26,000 rows/s)
  - **Read latency:** `p50 416.49 ms` / `p95 562.85 ms` (1.5 qps)
- **At ~5.65M rows** (~1,456 MB heap + ~121 MB `posts_pkey`):
  - **Read latency:** `p50 536.90 ms` / `p95 629.63 ms` (1.5 qps)
  - **Buffer cache hit ratio:** `22.33%`
- **Cumulative `pg_stat_statements` across growth (0 → 8.81M rows, first 5,430 reads before index):**
  - **Mean read latency:** `92.71 ms` (averaging early small-table reads with later multi-hundred-ms scans)
  - **Mean write batch latency (`COPY` across 11,136 calls / 8,812,500 rows):** `12.49 ms` (`min 6.36 ms`, `max 481.55 ms`, `stddev 11.46 ms`)

### Controlled `EXPLAIN (ANALYZE, BUFFERS)` at 8,812,500 Rows (Seq Scan)
Measured on `2026-12-10 00:00:00+00` to `2026-12-10 06:00:00+00` (`73,845` matching rows, index scans disabled to capture the exact 8.81M-row unindexed baseline):
- **Plan:** `Parallel Seq Scan on posts` (2 parallel workers)
- **Execution Time:** **`2,154.709 ms`** (`Planning Time: 0.551 ms`)
- **Buffers:** `shared hit=6,942`, **`shared read=284,312`** (~2.17 GB read from disk)
- **I/O Timings:** `shared read=5,545.340 ms` (cumulative across workers)
- **Buffer cache hit ratio:** **~2.38%**

---

## 3. Stage 2 — Zero-Downtime Index (`CREATE INDEX CONCURRENTLY`)

Index added online without blocking reads or writes:
```sql
CREATE INDEX CONCURRENTLY idx_posts_created_at ON posts (created_at);
```

- **Index build duration (`pg_stat_statements`):** **`8,881.89 ms`** (**~8.88 seconds**) across ~8.81M rows (`calls: 1`).
- **Peak single-query read latency (`pg_stat_statements.max_exec_time`):** **`2,579.03 ms`** (~2.58 seconds) cumulative across the run *(note: `pg_stat_statements` tracks cumulative `max_exec_time` rather than per-interval peaks, so while a `2.58 s` spike was recorded by the time indexing finished—compared to `2.15 s` in our isolated 8.81M-row `Seq Scan` baseline—we did not capture a separate 1-second `/stream` log during the 8.88s build window itself)*.

### Table & Index Footprint at 8,812,500 Rows
- **Heap size (`posts`):** `2,275 MB` (`2,385,952,768` bytes)
- **Indexes total:** `305 MB` (`319,815,680` bytes)
  - `posts_pkey`: `189 MB`
  - `idx_posts_created_at`: `116 MB` *(nearly 2x larger than `64 MB` `shared_buffers`)*
- **Total relation size:** `2,581 MB` (`2,706,448,384` bytes)

### Observed Post-Index Read Performance
- **Live `/stream` snapshot (read-only workload running, `4.8 qps`):**
  - **Avg read latency:** **`166.28 ms`** (down from `536–630 ms` at 5.65M rows and `2,154.7 ms` at 8.81M rows)
  - **Buffer cache hit ratio:** **`83.27%`** (`65,001.6 blks_read/s`)
  - **Container memory / CPU:** `433.2 MiB / 512 MiB` | `57.32%` CPU (down from `~202%` CPU during parallel seq scans)
- **Cumulative `pg_stat_statements` (`min_ms` observed post-index):** **`2.12 ms`** (when index pages are warm in `shared_buffers`)

### Controlled `EXPLAIN (ANALYZE, BUFFERS)` at 8,812,500 Rows (With Index)
Measured on the exact same 6-hour slice (`2026-12-10 00:00:00+00` to `2026-12-10 06:00:00+00`, `73,845` rows):
- **Plan:** `Index Only Scan using idx_posts_created_at on posts` (`Heap Fetches: 12,775`)
- **Execution Time:** **`205.203 ms`** (`Planning Time: 1.000 ms`) — **10.5x faster** than the unindexed scan (`2,154.7 ms`)
- **Buffers:** `shared hit=56,278`, **`shared read=11,044`** (**25.7x fewer disk block reads**)
- **I/O Timings:** `shared read=169.436 ms`
- **Buffer cache hit ratio:** **~83.59%**

### Key Architectural Takeaway (Why Partitioning Comes Next)
Even with `idx_posts_created_at`, **169.4 ms out of 205.2 ms (82.6% of query time)** was still spent on disk reads because:
1. `idx_posts_created_at` (`116 MB`) already exceeds `shared_buffers` (`64 MB`).
2. `Heap Fetches: 12,775` hit scattered pages across the `2,275 MB` heap.
3. Under concurrent random-timestamp writes (`insert_posts.py`), a `116+ MB` B-Tree index thrashes `64 MB` `shared_buffers` — setting up **Stage 3 (Range Partitioning by `created_at`)**.

---

## 4. Stage 2b — Write + Read Contention Before Partitioning (B-Tree Cache Cliff)

Once `insert_posts.py` resumed alongside `read_posts.py` on the indexed monolithic table:

- **At ~9.16M rows** (`2,813 MB` total):
  - **Write batch latency:** **`24.33 – 29.32 ms`** (`~5,300 rows/s`), up from `12.5 – 15.0 ms` (`~25k–26k rows/s`) pre-index
  - **Read latency:** **`484.16 – 545.61 ms`** (`1.9 qps`)
  - **Index cache hit (`pg_statio_user_indexes`):**
    - `posts_pkey` (monotonic `id`): **`99.21%`** (`9,492,325` hits / `76,026` reads)
    - `idx_posts_created_at` (random 30-day `created_at`): **`52.94%`** (`795,377` hits / `706,932` reads)
- **At ~11.20M rows** (`3,516 MB` total, right after `autovacuum` updated the Visibility Map at `15:06:08 UTC`):
  - **Read latency dropped:** **`61.55 ms`** (`11.7 qps`, `91.65%`–`93%` overall hit ratio) as true Index-Only Scans skipped heap fetches
  - **Write batch latency kept climbing:** **`35.14 ms`** (`4,856 rows/s`), `idx_posts_created_at` cache hit **`60.94%`** (`3.24M` disk reads)
- **At ~13.09M rows** (`4,061 MB` total, 2 concurrent writers + reader + autovacuum):
  - **Write batch latency:** **`33.45 ms`** (`11,206 rows/s`)
  - **Read latency:** **`2,177.53 ms`** (`0.9 qps`), `79.1%` hit ratio

---

## 5. Stage 3 — Zero-Downtime Online Partitioning (`partition_online.py`)

Migrated `posts` → `PARTITION BY RANGE (created_at)` (31 daily partitions `2026-12-01` .. `2026-12-31` + `posts_part_default`, `PRIMARY KEY (id, created_at)`) while reads and writes remained active.

### Migration Cost (`pg_stat_statements`)
- **Chunked backfill (`13,441,500` rows in `269` × 50k chunks):** `104,931.89 ms` cumulative DB time (`390.08 ms` avg per chunk) + `1,876.55 ms` cutover catch-up
- **`CREATE INDEX idx_posts_part_created_at ON posts_part (created_at)` (32 partitions):** `17,282.50 ms` (~17.28s)
- **`ANALYZE posts_part`:** `16,518.85 ms` (~16.52s)

### Pre-Partition vs. Post-Partition Footprint (~13.8M – 14.2M Rows)
- **Pre-partition (`posts_legacy_1796556316`, `13,833,976` rows):**
  - `3,543 MB` heap + `535 MB` indexes = **`4,079 MB`** total
- **Post-partition (`posts`, `14,191,452` rows across 32 partitions):**
  - `3,630 MB` heap + `902 MB` indexes = **`4,533 MB`** total *(larger total index bytes because PK includes `(id, created_at)`)*
  - **Single active day (`posts_part_2026_12_10`, `479,209` rows):** `122 MB` heap + `25 MB` PK + **`5,200 kB` (~5.1 MB) `created_at` index** *(fits ~12x inside `64 MB` `shared_buffers`)*
  - **`posts_part_default`:** `0` rows (`0 bytes` heap)

### Controlled `EXPLAIN (ANALYZE, BUFFERS)` — Pre- vs. Post-Partition (Same 6h Slice, Concurrent Load)
Query on `2026-12-10 00:00:00+00` to `2026-12-10 06:00:00+00`:

| Metric | Pre-Partition (`posts_legacy_1796556316`, ~13.8M rows) | Post-Partition (`posts`, ~14.2M rows, 32 parts) | Improvement |
| --- | --- | --- | --- |
| **Plan** | `Index Only Scan` on global `idx_posts_legacy_1796556316_created_at` (`115,575` rows) | `Index Only Scan` on **`posts_part_2026_12_10_created_at_idx`** (`119,458` rows — **31/32 partitions pruned**) | Full partition pruning |
| **Execution Time** | **`1,557.781 ms`** | **`31.549 ms`** | **49.4x faster** |
| **Planning Time** | `1.022 ms` | `1.891 ms` | +0.87 ms overhead |
| **Total Buffers Touched** | `102,969` (`96,138` hit + `6,831` read) | **`1,685`** (`1,330` hit + `355` read) | **61.1x fewer buffers** |
| **Disk Read I/O Time** | **`1,292.782 ms`** | **`15.284 ms`** | **84.6x less read I/O** |
| **Heap Fetches** | `6,751` | `1,526` | 4.4x fewer |

### Live `/stream` Snapshot Post-Partition (Concurrent Uniform 30-Day Writes + Reads)
- **Read throughput & latency:** `3.8 – 7.6 qps`, **`112.35 – 236.50 ms`** avg under heavy concurrent writes (down from **`2,177.53 ms`** @ `0.9 qps` at ~13.09M rows pre-partition)
- **Write throughput & latency (uniform 30-day random timestamps):** `3,336 – 6,184 rows/s`, **`27.59 – 37.61 ms`** avg (`59.9k – 88.7k blks_read/s`, `17.6% – 41.4%` instantaneous hit ratio during contention)
  - *Note:* Because `insert_posts.py` still sprays timestamps uniformly across all 30 days, all 31 partition indexes (~`902 MB` total indexes) remain active simultaneously in `64 MB` `shared_buffers`. Skewing writes to a hot "today" partition isolates writes to a single `~5.1 MB` `created_at` index + `~25 MB` PK.

### Live `/stream` Snapshot Post-Partition (Read-Only at ~15.20M Rows, Writer Paused)
- **Table size:** `15,204,552` rows (`~4.71 GiB` total; all 32 `created_at` indexes = **`152 MB`**)
- **Read throughput & latency:** **`24.6 – 37.8 ms`** avg at **`16.3 – 20.3 qps`** (compared to `166.28 ms` @ `4.8 qps` read-only at 8.81M rows pre-partition — **~4.5x–6.7x faster at nearly 2x the rows**)
- **Buffer cache hit ratio:** **`65.5% – 80.6%`** live 1s (`85.4% – 87.4%` cumulative), oscillating because uniform 30-day random reads rotate `152 MB` of `created_at` indexes through `64 MB` `shared_buffers`

