import asyncio
import json
import os
import subprocess
import threading
import time
from contextlib import asynccontextmanager

import psycopg
import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, StreamingResponse

DSN = os.getenv("DATABASE_URL", "postgresql://lab:lab@localhost:5432/partition_lab")
CONTAINER_NAME = os.getenv("PG_CONTAINER_NAME", "pg-partition-lab-db")

lock = threading.Lock()
stop_event = threading.Event()

state = {
    "cpu_pct": "N/A",
    "mem_usage": "N/A",
}


def docker_stats_loop() -> None:
    while not stop_event.is_set():
        try:
            res = subprocess.run(
                [
                    "docker",
                    "stats",
                    "--no-stream",
                    "--format",
                    "{{.CPUPerc}}|{{.MemUsage}}",
                    CONTAINER_NAME,
                ],
                capture_output=True,
                text=True,
                timeout=3,
                check=False,
            )
            line = res.stdout.strip()
            if res.returncode == 0 and "|" in line:
                cpu, mem = line.split("|", 1)
                with lock:
                    state["cpu_pct"] = cpu.strip()
                    state["mem_usage"] = mem.strip()
        except Exception:
            pass
        stop_event.wait(2.0)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    stop_event.clear()
    threading.Thread(target=docker_stats_loop, name="docker-stats", daemon=True).start()
    yield
    stop_event.set()


app = FastAPI(title="PG Partition Lab", lifespan=lifespan)

METRICS_SQL = """
WITH target_rels AS (
    SELECT c.oid, c.relkind::text AS relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'posts'
),
leaf_rels AS (
    SELECT c.oid
    FROM target_rels t
    JOIN pg_inherits i ON i.inhparent = t.oid
    JOIN pg_class c ON c.oid = i.inhrelid
    WHERE t.relkind = 'p'
    UNION ALL
    SELECT oid FROM target_rels WHERE relkind <> 'p'
)
SELECT
    COALESCE((SELECT relkind FROM target_rels LIMIT 1), '?') AS relkind,
    (SELECT count(*) FROM target_rels t JOIN pg_inherits i ON i.inhparent = t.oid)::int AS partition_count,
    COALESCE(SUM(pg_relation_size(l.oid)), 0)::bigint AS table_bytes,
    COALESCE(SUM(pg_indexes_size(l.oid)), 0)::bigint AS index_bytes,
    COALESCE(SUM(pg_total_relation_size(l.oid)), 0)::bigint AS total_bytes,
    COALESCE(SUM(GREATEST(c.reltuples, 0))::bigint, 0) AS est_rows,
    COALESCE(SUM(st.n_live_tup), 0)::bigint AS live_rows,
    COALESCE(SUM(st.n_tup_ins), 0)::bigint AS total_ins,
    COALESCE(SUM(st.seq_scan), 0)::bigint AS seq_scans,
    COALESCE(SUM(st.idx_scan), 0)::bigint AS idx_scans,
    COALESCE(SUM(io.heap_blks_hit), 0)::bigint AS heap_blks_hit,
    COALESCE(SUM(io.heap_blks_read), 0)::bigint AS heap_blks_read,
    COALESCE(SUM(io.idx_blks_hit), 0)::bigint AS idx_blks_hit,
    COALESCE(SUM(io.idx_blks_read), 0)::bigint AS idx_blks_read
FROM leaf_rels l
JOIN pg_class c ON c.oid = l.oid
LEFT JOIN pg_stat_user_tables st ON st.relid = l.oid
LEFT JOIN pg_statio_user_tables io ON io.relid = l.oid;
"""

STATEMENTS_SQL = """
SELECT
    COALESCE(SUM(calls) FILTER (WHERE query ~* '^\\s*(COPY|INSERT\\s+INTO)\\s+(public\\.)?posts\\y'), 0)::bigint AS write_calls,
    COALESCE(SUM(rows) FILTER (WHERE query ~* '^\\s*(COPY|INSERT\\s+INTO)\\s+(public\\.)?posts\\y'), 0)::bigint AS write_rows,
    COALESCE(SUM(total_exec_time) FILTER (WHERE query ~* '^\\s*(COPY|INSERT\\s+INTO)\\s+(public\\.)?posts\\y'), 0)::double precision AS write_time_ms,
    COALESCE(SUM(calls) FILTER (WHERE query ~* '^\\s*SELECT\\y.*\\yFROM\\s+(public\\.)?posts\\y' AND query NOT ILIKE '%pg_stat%'), 0)::bigint AS read_calls,
    COALESCE(SUM(total_exec_time) FILTER (WHERE query ~* '^\\s*SELECT\\y.*\\yFROM\\s+(public\\.)?posts\\y' AND query NOT ILIKE '%pg_stat%'), 0)::double precision AS read_time_ms
FROM pg_stat_statements;
"""

INDEXES_SQL = """
SELECT indexname
FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'posts'
ORDER BY indexname;
"""


def collect_snapshot(prev: dict) -> dict:
    now = time.perf_counter()
    with lock:
        cpu_pct = state["cpu_pct"]
        mem_usage = state["mem_usage"]

    payload = {
        "relkind": "?",
        "partition_count": 0,
        "table_bytes": 0,
        "index_bytes": 0,
        "total_bytes": 0,
        "row_count": 0,
        "seq_scans": 0,
        "idx_scans": 0,
        "cache_hit_ratio": 100.0,
        "blks_read_per_sec": 0.0,
        "indexes": [],
        "write_rows_per_sec": 0,
        "write_avg_ms": 0.0,
        "read_qps": 0.0,
        "read_avg_ms": 0.0,
        "writer_active": False,
        "reader_active": False,
        "cpu_pct": cpu_pct,
        "mem_usage": mem_usage,
        "error": None,
    }

    try:
        with psycopg.connect(DSN, autocommit=True) as conn:
            with conn.cursor() as cur:
                cur.execute(METRICS_SQL)
                row = cur.fetchone()
                if row:
                    (
                        relkind,
                        part_count,
                        table_bytes,
                        index_bytes,
                        total_bytes,
                        est_rows,
                        live_rows,
                        _total_ins,
                        seq_scans,
                        idx_scans,
                        heap_hit,
                        heap_read,
                        idx_hit,
                        idx_read,
                    ) = row

                    total_hits = heap_hit + idx_hit
                    total_reads = heap_read + idx_read
                    total_blks = total_hits + total_reads

                    prev_hits = prev.get("total_hits")
                    prev_reads = prev.get("total_reads")
                    prev_ts = prev.get("ts")

                    if (
                        prev_hits is not None
                        and prev_ts is not None
                        and total_hits >= prev_hits
                        and total_reads >= prev_reads
                    ):
                        d_hit = total_hits - prev_hits
                        d_read = total_reads - prev_reads
                        d_total = d_hit + d_read
                        dt = max(0.2, now - prev_ts)
                        hit_ratio = (
                            (d_hit / d_total * 100.0)
                            if d_total > 0
                            else ((total_hits / total_blks * 100.0) if total_blks > 0 else 100.0)
                        )
                        blks_read_ps = d_read / dt
                    else:
                        hit_ratio = (total_hits / total_blks * 100.0) if total_blks > 0 else 100.0
                        blks_read_ps = 0.0

                    prev["total_hits"] = total_hits
                    prev["total_reads"] = total_reads

                    payload.update(
                        {
                            "relkind": relkind,
                            "partition_count": part_count,
                            "table_bytes": table_bytes,
                            "index_bytes": index_bytes,
                            "total_bytes": total_bytes,
                            "row_count": max(live_rows, est_rows),
                            "seq_scans": seq_scans,
                            "idx_scans": idx_scans,
                            "cache_hit_ratio": round(hit_ratio, 2),
                            "blks_read_per_sec": round(blks_read_ps, 1),
                        }
                    )

                cur.execute(STATEMENTS_SQL)
                srow = cur.fetchone()
                if srow:
                    w_calls, w_rows, w_ms, r_calls, r_ms = srow
                    prev_ts = prev.get("ts")
                    if prev_ts is not None and w_calls >= prev.get("w_calls", 0) and r_calls >= prev.get("r_calls", 0):
                        dt = max(0.2, now - prev_ts)
                        dw_calls = w_calls - prev["w_calls"]
                        dw_rows = w_rows - prev["w_rows"]
                        dw_ms = w_ms - prev["w_ms"]
                        dr_calls = r_calls - prev["r_calls"]
                        dr_ms = r_ms - prev["r_ms"]

                        payload["write_rows_per_sec"] = round(dw_rows / dt)
                        payload["write_avg_ms"] = round(dw_ms / dw_calls, 2) if dw_calls > 0 else 0.0
                        payload["writer_active"] = dw_calls > 0

                        payload["read_qps"] = round(dr_calls / dt, 1)
                        payload["read_avg_ms"] = round(dr_ms / dr_calls, 2) if dr_calls > 0 else 0.0
                        payload["reader_active"] = dr_calls > 0

                    prev["w_calls"] = w_calls
                    prev["w_rows"] = w_rows
                    prev["w_ms"] = w_ms
                    prev["r_calls"] = r_calls
                    prev["r_ms"] = r_ms

                prev["ts"] = now

                cur.execute(INDEXES_SQL)
                payload["indexes"] = [r[0] for r in cur.fetchall()]
    except Exception as exc:
        payload["error"] = f"metrics: {exc}"

    return payload


@app.get("/stream")
async def stream(request: Request):
    async def event_generator():
        prev: dict = {}
        while not stop_event.is_set():
            if await request.is_disconnected():
                break
            payload = await asyncio.to_thread(collect_snapshot, prev)
            yield f"data: {json.dumps(payload)}\n\n"
            for _ in range(10):
                if stop_event.is_set():
                    break
                await asyncio.sleep(0.1)

    return StreamingResponse(event_generator(), media_type="text/event-stream")


DASHBOARD_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PG Partition Lab — Live Telemetry</title>
  <style>
    :root,
    :root[data-theme="light"] {
      color-scheme: light;
      --bg: #f6f5f1;
      --card: #ffffff;
      --ink: #111111;
      --muted: #5c5c5c;
      --border: #111111;
      --grid: #e4e2dc;
      --green: #15803d;
      --amber: #b45309;
      --red: #b91c1c;
    }
    :root[data-theme="dark"] {
      color-scheme: dark;
      --bg: #0e0f11;
      --card: #16181c;
      --ink: #f3f4f6;
      --muted: #9ca3af;
      --border: #3b3f47;
      --grid: #24272d;
      --green: #22c55e;
      --amber: #f59e0b;
      --red: #ef4444;
    }
    @media (prefers-color-scheme: dark) {
      :root:not([data-theme="light"]) {
        color-scheme: dark;
        --bg: #0e0f11;
        --card: #16181c;
        --ink: #f3f4f6;
        --muted: #9ca3af;
        --border: #3b3f47;
        --grid: #24272d;
        --green: #22c55e;
        --amber: #f59e0b;
        --red: #ef4444;
      }
    }
    * { box-sizing: border-box; border-radius: 0 !important; }
    body {
      margin: 0;
      padding: 20px;
      background: var(--bg);
      color: var(--ink);
      font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
    }
    .wrap { max-width: 1120px; margin: 0 auto; display: grid; gap: 16px; }
    header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
      background: var(--card);
      border: 2px solid var(--border);
    }
    .title { font-size: 16px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; }
    .meta { display: flex; flex-wrap: wrap; gap: 8px; font-family: ui-monospace, monospace; font-size: 12px; color: var(--muted); }
    .pill {
      padding: 3px 8px;
      border: 1px solid var(--border);
      color: var(--ink);
      background: var(--bg);
    }
    .pill.live { border-color: var(--green); color: var(--green); font-weight: 700; }
    .theme-btn {
      cursor: pointer;
      padding: 3px 8px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--ink);
      font-family: ui-monospace, monospace;
      font-size: 12px;
      font-weight: 700;
    }
    .theme-btn:hover { background: var(--ink); color: var(--card); }
    .grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
    .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    @media (max-width: 900px) {
      .grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .grid-2 { grid-template-columns: 1fr; }
    }
    .card {
      background: var(--card);
      border: 2px solid var(--border);
      border-top-width: 6px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .card.ok { border-top-color: var(--green); }
    .card.warn { border-top-color: var(--amber); }
    .card.crit { border-top-color: var(--red); }
    .label {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .value {
      font-family: ui-monospace, monospace;
      font-size: 28px;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }
    .sub {
      font-family: ui-monospace, monospace;
      font-size: 12px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .chart-card {
      background: var(--card);
      border: 2px solid var(--border);
      padding: 14px 16px;
    }
    .chart-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin-bottom: 10px;
    }
    svg { width: 100%; height: 140px; display: block; border: 1px solid var(--grid); background: var(--bg); }
    #err {
      display: none;
      padding: 10px 12px;
      border: 2px solid var(--red);
      font-family: ui-monospace, monospace;
      font-size: 12px;
      color: var(--red);
      background: var(--card);
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <div class="title">PG Partition Lab // Live Monitor</div>
        <div class="meta" style="margin-top:6px;">
          <span class="pill" id="mode-pill">MODE: --</span>
          <span class="pill" id="rows-pill">ROWS: --</span>
          <span class="pill" id="idx-pill">INDEXES: --</span>
          <span class="pill" id="res-pill">CPU: -- | RAM: --</span>
        </div>
      </div>
      <div class="meta">
        <span class="pill" id="writer-pill">WRITER: IDLE</span>
        <span class="pill" id="reader-pill">READER: IDLE</span>
        <button class="theme-btn" id="theme-toggle" type="button" onclick="toggleTheme()">THEME: --</button>
      </div>
    </header>

    <div id="err"></div>

    <div class="grid-4">
      <div class="card ok" id="card-size">
        <div class="label">Table + Index Size</div>
        <div class="value" id="val-size">-- MB</div>
        <div class="sub" id="sub-size">Heap -- MB · Index -- MB (64 MB buffers)</div>
      </div>

      <div class="card ok" id="card-write">
        <div class="label">Write Batch Latency (avg)</div>
        <div class="value" id="val-write">-- ms</div>
        <div class="sub" id="sub-write">-- rows/s</div>
      </div>

      <div class="card ok" id="card-read">
        <div class="label">Read Query Latency (avg)</div>
        <div class="value" id="val-read">-- ms</div>
        <div class="sub" id="sub-read">-- qps</div>
      </div>

      <div class="card ok" id="card-cache">
        <div class="label">Buffer Cache Hit</div>
        <div class="value" id="val-cache">-- %</div>
        <div class="sub" id="sub-cache">Disk reads: -- blk/s · Seq -- / Idx --</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="chart-card">
        <div class="chart-head">
          <span class="label">Write Batch Latency (ms) — last 60s</span>
          <span class="sub" id="spark-write-max">peak -- ms</span>
        </div>
        <svg id="svg-write" viewBox="0 0 400 120" preserveAspectRatio="none"></svg>
      </div>

      <div class="chart-card">
        <div class="chart-head">
          <span class="label">Read Query Latency (ms) — last 60s</span>
          <span class="sub" id="spark-read-max">peak -- ms</span>
        </div>
        <svg id="svg-read" viewBox="0 0 400 120" preserveAspectRatio="none"></svg>
      </div>
    </div>
  </div>

  <script>
    const THEME_KEY = "pg-lab-theme";
    function currentTheme() {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === "light" || saved === "dark") return saved;
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    function applyTheme(theme) {
      document.documentElement.setAttribute("data-theme", theme);
      const btn = document.getElementById("theme-toggle");
      if (btn) btn.textContent = theme === "dark" ? "LIGHT MODE" : "DARK MODE";
    }
    function toggleTheme() {
      const next = currentTheme() === "dark" ? "light" : "dark";
      localStorage.setItem(THEME_KEY, next);
      applyTheme(next);
    }
    applyTheme(currentTheme());

    const writeHist = [];
    const readHist = [];
    const MAX_PTS = 60;

    function mb(bytes) { return (bytes / (1024 * 1024)).toFixed(1); }

    function setLevel(id, level) {
      const el = document.getElementById(id);
      el.classList.remove("ok", "warn", "crit");
      el.classList.add(level);
    }

    function renderSpark(svgId, peakId, data, colorVar) {
      const svg = document.getElementById(svgId);
      const maxVal = Math.max(10, ...data);
      document.getElementById(peakId).textContent = `peak ${maxVal.toFixed(1)} ms`;
      if (data.length < 2) return;
      const w = 400, h = 120, pad = 8;
      const pts = data.map((v, i) => {
        const x = (i / (MAX_PTS - 1)) * w;
        const y = h - pad - ((v / maxVal) * (h - pad * 2));
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(" ");
      svg.innerHTML = `
        <line x1="0" y1="${h/2}" x2="${w}" y2="${h/2}" stroke="var(--grid)" stroke-dasharray="3 3" />
        <polyline fill="none" stroke="var(${colorVar})" stroke-width="2.5" points="${pts}" />
      `;
    }

    const es = new EventSource("/stream");
    es.onmessage = (ev) => {
      const d = JSON.parse(ev.data);
      const errEl = document.getElementById("err");
      if (d.error) {
        errEl.style.display = "block";
        errEl.textContent = d.error;
      } else {
        errEl.style.display = "none";
      }

      const modeText = d.relkind === "p"
        ? `PARTITIONED (${d.partition_count} parts)`
        : "UNPARTITIONED";
      document.getElementById("mode-pill").textContent = `MODE: ${modeText}`;
      document.getElementById("rows-pill").textContent = `ROWS: ${Number(d.row_count).toLocaleString()}`;
      document.getElementById("idx-pill").textContent = `INDEXES: ${d.indexes.length ? d.indexes.join(", ") : "none"}`;
      document.getElementById("res-pill").textContent = `CPU: ${d.cpu_pct} | RAM: ${d.mem_usage}`;

      const wp = document.getElementById("writer-pill");
      wp.textContent = `WRITER: ${d.writer_active ? "ACTIVE" : "IDLE"}`;
      wp.classList.toggle("live", d.writer_active);

      const rp = document.getElementById("reader-pill");
      rp.textContent = `READER: ${d.reader_active ? "ACTIVE" : "IDLE"}`;
      rp.classList.toggle("live", d.reader_active);

      const totalMb = d.total_bytes / (1024 * 1024);
      document.getElementById("val-size").textContent = `${totalMb.toFixed(1)} MB`;
      document.getElementById("sub-size").textContent =
        `Heap ${mb(d.table_bytes)} MB · Index ${mb(d.index_bytes)} MB (64 MB buffers)`;
      setLevel("card-size", totalMb > 64 ? "crit" : totalMb >= 48 ? "warn" : "ok");

      document.getElementById("val-write").textContent = `${d.write_avg_ms.toFixed(1)} ms`;
      document.getElementById("sub-write").textContent =
        `${Number(d.write_rows_per_sec).toLocaleString()} rows/s`;
      setLevel("card-write", d.write_avg_ms >= 45 ? "crit" : d.write_avg_ms >= 25 ? "warn" : "ok");

      document.getElementById("val-read").textContent = `${d.read_avg_ms.toFixed(1)} ms`;
      document.getElementById("sub-read").textContent =
        `${d.read_qps.toFixed(1)} qps`;
      setLevel("card-read", d.read_avg_ms >= 30 ? "crit" : d.read_avg_ms >= 15 ? "warn" : "ok");

      document.getElementById("val-cache").textContent = `${d.cache_hit_ratio.toFixed(1)} %`;
      document.getElementById("sub-cache").textContent =
        `Disk reads: ${d.blks_read_per_sec}/s · Seq ${d.seq_scans} / Idx ${d.idx_scans}`;
      setLevel("card-cache", d.cache_hit_ratio < 92 ? "crit" : d.cache_hit_ratio < 97 ? "warn" : "ok");

      writeHist.push(d.write_avg_ms);
      if (writeHist.length > MAX_PTS) writeHist.shift();
      readHist.push(d.read_avg_ms);
      if (readHist.length > MAX_PTS) readHist.shift();

      renderSpark("svg-write", "spark-write-max", writeHist, "--amber");
      renderSpark("svg-read", "spark-read-max", readHist, "--red");
    };
  </script>
</body>
</html>
"""


@app.get("/", response_class=HTMLResponse)
def index():
    return DASHBOARD_HTML


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000, timeout_graceful_shutdown=1)
