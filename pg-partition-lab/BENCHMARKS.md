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
