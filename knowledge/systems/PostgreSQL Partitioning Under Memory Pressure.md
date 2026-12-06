---
title: "PostgreSQL Partitioning Under Memory Pressure"
description: "How a constrained 512MB Postgres 17 lab exposed sequential scan cliffs, B-Tree write thrashing, and zero-downtime daily range partitioning."
publishedAt: "2026-12-06"
tags:
  - postgresql
  - partitioning
  - databases
  - indexing
  - system-design
---

# PostgreSQL Partitioning Under Memory Pressure

A hands-on breakdown of what happens inside PostgreSQL when a table outgrows memory (`64MB` `shared_buffers` inside a `512MB` container) — from unindexed sequential scans, to a B-Tree index that speeds up reads while slowing down writes, to zero-downtime live partitioning.

---

## 1. The Lab Setup

- **Engine:** `postgres:17` (`512MB` RAM limit, `64MB` `shared_buffers`, `pg_stat_statements`, `track_io_timing=on`)
- **Table (`posts`):** `id BIGSERIAL PRIMARY KEY`, `created_at TIMESTAMPTZ`, `title TEXT`, `description TEXT`, `url TEXT`
- **Workload:**
  - **Writer (`insert_posts.py`):** Streams `COPY` batches with random `created_at` values spread uniformly across a 30-day window (`2026-12-01` – `2026-12-31`).
  - **Reader (`read_posts.py`):** Queries random 6-hour slices (`SELECT count(*), max(created_at) FROM posts WHERE created_at BETWEEN $1 AND $2`).
  - **Monitor (`app.py`):** FastAPI + SSE dashboard polling `pg_stat_statements`, `pg_statio_user_tables`, and container CPU/RAM.

```mermaid
graph LR
    W["Writer<br/>COPY batches (30-day random)"] --> PG["PostgreSQL 17<br/>512MB RAM / 64MB shared_buffers"]
    R["Reader<br/>6-hour BETWEEN queries"] --> PG
    PG --> DASH["FastAPI + SSE Dashboard<br/>Read/Write Latency & Cache Hit %"]
```

---

## 2. Stage 1 — No Index on `created_at` (Reads Crawl, Writes Fly)

Without an index on `created_at`, every 6-hour read triggers a **full table scan**, while `COPY` appends stay sequential on `posts_pkey` (`id`):

- **Writes:** Stayed fast at **`12.5 – 15.0 ms`** (`~25k – 26k rows/s`).
- **Reads:** Climbed steadily as heap size grew past `64MB` `shared_buffers`:
  - `2.95M` rows → `286 ms`
  - `5.10M` rows → `416 ms`
  - `5.65M` rows → `537 ms`
  - `8.81M` rows → **`2,154.7 ms`** (`284,312` disk blocks read, `~2.4%` cache hit)

---

## 3. Stage 2 — Zero-Downtime Index (`CREATE INDEX CONCURRENTLY`)

Adding an index without locking writes (`8.88s` build time at `8.81M` rows):

```sql
CREATE INDEX CONCURRENTLY idx_posts_created_at ON posts (created_at);
```

### The Good News (Reads)
- Execution time on the same `8.81M`-row query dropped **`2,154.7 ms` → `205.2 ms`** (**10.5× faster**, **25.7× fewer** blocks read).

### The Catch (Writes Slowed Down 2.4×)
- Before the index, only the monotonic `id` primary key was updated — always hitting the rightmost leaf page (**`99.2% – 99.3%` cache hit**).
- `idx_posts_created_at` started at **`116 MB`** (nearly **2× larger** than `64MB` `shared_buffers`).
- Because inserts had random 30-day timestamps, every `COPY` batch touched scattered cold index pages (**`52.9% – 60.9%` cache hit**), forcing disk read-modify-evict cycles:
  - Writes slowed from **`12.5 – 15 ms`** → **`24.3 – 35.1 ms`** (`~4.9k – 5.3k rows/s`).

---

## 4. Stage 3 — Zero-Downtime Online Partitioning

PostgreSQL cannot convert an existing table with `ALTER TABLE ... PARTITION BY` in place, so `partition_online.py` runs an online shadow migration:

```mermaid
flowchart LR
    APP["Live Reads & Writes<br/>(targeting 'posts')"] --> OLD["posts<br/>(Old Unpartitioned)"]
    OLD -- "1. Statement Trigger<br/>(live inserts)" --> NEW["posts_part<br/>(31 Daily + Default)"]
    OLD -- "2. 50k-row Backfill<br/>(~13.4M rows)" --> NEW
    NEW -- "3. Build 5.2MB Indexes<br/>+ ANALYZE" --> SWAP["4. Atomic Rename<br/>(posts ↔ posts_part)"]
```

1. Create `posts_part` partitioned by `RANGE (created_at)` with 31 daily child tables + `DEFAULT` (`PRIMARY KEY (id, created_at)`).
2. Attach an `AFTER INSERT ... REFERENCING NEW TABLE` trigger on `posts` to mirror live `COPY` batches.
3. Backfill `13.44M` historical rows in `50,000`-row chunks (`~105s` DB time) to stay safely inside `512MB` RAM.
4. Build local indexes (`~17.3s`) + `ANALYZE` (`~16.5s`), then atomically rename `posts` → `posts_legacy` and `posts_part` → `posts` inside a millisecond `ACCESS EXCLUSIVE` transaction.

### Pre- vs. Post-Partition Results (~13.8M – 14.2M Rows)

| Metric | Old Monolithic Table (`13.83M` rows) | Partitioned Table (`14.19M` rows, 32 parts) | Improvement |
| --- | --- | --- | --- |
| **Query Plan (6h slice)** | Global `idx_posts_created_at` | **`posts_part_2026_12_10`** (31/32 pruned) | Partition pruning |
| **`EXPLAIN` Execution Time** | **`1,557.8 ms`** | **`31.5 ms`** | **49.4× faster** |
| **Buffers Touched** | `102,969` blocks | **`1,685` blocks** | **61.1× fewer** |
| **Disk Read I/O Time** | **`1,292.8 ms`** | **`15.3 ms`** | **84.6× less I/O** |
| **`created_at` Index Size** | Global (`116+ MB` and growing) | **`5.2 MB` per day** | Fits 12× inside `64MB` |

At **15.20M rows** (read-only), queries ran at **`24.6 – 37.8 ms`** (`16.3 – 20.3 qps`) — **~4.5×–6.7× faster** than pre-partition read-only runs at nearly double the rows.

---

## 5. Key Takeaways & When Sharding Enters

- **Workload pattern dictates partition results:** Because the lab's generator wrote and read uniformly across **all 30 days**, `31 × ~5 MB = 152 MB` of `created_at` indexes stayed active simultaneously inside `64MB` `shared_buffers`. That kept uniform writes around `27–38 ms` and cache hit bouncing at `65%–80%`.
- **In typical append-mostly production apps:** 95%+ of writes hit today's single `5.2 MB` partition while older days sit cold on disk, pinning the hot index in memory.
- **When even active partitions exceed single-node memory:** If a workload truly accesses all 30 days equally on a fixed `64MB` `shared_buffers` box with no vertical scale-up, horizontal **sharding** (e.g., 3 shards of 10 days each → `~50 MB` indexes per shard) is the next step.
