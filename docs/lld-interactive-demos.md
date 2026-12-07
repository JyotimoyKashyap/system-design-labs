# Interactive Inline Demos for Low-Level Design (LLD)

This document defines the architecture, UX archetypes, and authoring contract for zero-backend, client-side interactive demos embedded inline at the top of `/lld/<slug>` article pages.

---

## 1. Core Design Philosophy

1. **Zero Backend, Static-First:** Everything runs 100% in the browser via pure TypeScript domain engines (`engine.ts`) inside the static Astro + React build (`nginx:alpine`).
2. **Inline Above the Article:** Each demo mounts directly between the LLD article header and the written markdown body (`slot="demo"` in `ContentLayout.astro`), without altering the `/lld` index grid or breaking section isolation (`/lld` never cross-links to `/labs` or `/notes`).
3. **Product Experience Over Heavy Cockpits:** Unlike distributed-systems `/labs/*` visualizers (which depict multi-node topologies and packet animations), inline LLD demos let readers **use** the system directly. Edge cases—locks, TTL expiry, contention, evictions, rate-limit bursts—emerge naturally from interaction and are surfaced via a terse 1-line status strip rather than bulky debug tables.
4. **Decoupled & Unit-Testable:** Every demo splits pure domain logic (`engine.ts`) from React presentation (`*Demo.tsx`) so domain invariants can be verified directly with `node --test`.

---

## 2. The Two Inline Demo Archetypes

### Archetype A — Guided Product Flow
*Best for real-world domain systems where the reader expects a tangible user workflow.*

- **Feel:** Using the actual product in a compact Paper Brutalist frame.
- **What Makes It an LLD Demo (Not Just a Form):**
  - **Accelerated Virtual Clocks:** Long real-world TTLs (e.g., 10-minute seat holds, multi-hour parking stays) run on fast-forwarded timers (e.g., 30s) with optional quick-advance triggers.
  - **First-Class Contention / Guardrails:** Simple actor switchers (e.g., `User A` vs `User B`) or edge-case triggers let readers hit `SeatUnavailable`, `InsufficientFunds`, or `PennyDrift` naturally.
  - **1-Line Outcome Strip:** Reports concise API/domain outcomes (e.g., `HOLD ACTIVE · BMS-4F9A2C · Expires in 24s` or `409 CONFLICT · Seat B3 held by User B`).

### Archetype B — Interactive Micro-Lab
*Best for infrastructure components and data structures where waiting on literal timers (e.g., "try again in 30s") feels passive.*

- **Feel:** Responsive, tactile sandbox controls paired with a compact live visual meter or state strip.
- **What Makes It an LLD Demo:**
  - **Burst & Mutation Controls:** Rapid single-click or burst actions (`Send Request`, `Burst ×5`, `PUT k=v`, `Emit WARN`) give immediate feedback.
  - **Compact Structural Feedback:** A small visual state widget (e.g., 5-token bucket with fast 2–3s refill, 4-slot LRU/LFU cache row, live Trie top-K list, or bit array) shows *why* the algorithm accepts, evicts, or rejects inputs in real time.

---

## 3. Catalog Across All 10 LLDs

| LLD Slug | Archetype | Interactive Demo Concept | Core LLD Mechanics Exposed |
| :--- | :--- | :--- | :--- |
| **`book-my-show-design`** | **A: Flow** | Theatre seat grid (`STANDARD` / `PREMIUM` / `RECLINER`), `User A` / `User B` switcher, Hold (30s TTL) -> Pay -> Ticket / Cancel. | Two-phase reservation, lazy TTL availability overlay, canonical lock ordering, `SeatUnavailable` / `SeatLockExpired`. |
| **`vending-machine-lld`** | **A: Flow** | Coin/note insertion (`₹10`, `₹20`, `₹50`), slot selection (`A1`–`B3`), dispense & change return. | Finite State Machine (`IDLE → HAS_MONEY → DISPENSING`), insufficient-balance & out-of-stock guards. |
| **`parking-spot-lld`** | **A: Flow** | Multi-floor grid with vehicle type (`Motorcycle`, `Car`, `Truck`), park ticket, fast-forward `1h/3h`, exit & pay. | Best-Fit spot allocation, `PricingStrategy` switcher (Hourly vs Flat). |
| **`splitwise-lld`** | **A: Flow** | Add expense (`Equal` / `Exact` / `Percentage`), view net balances, click Settle Up. | Penny-drift remainder distribution, canonical user ordering, debt simplification. |
| **`task-management-system`** | **A: Flow** | Create/move tasks (`TODO → IN_PROGRESS → DONE`), filter by priority/assignee. | Repository queries, LRU cache hit/miss indicator, Observer notifications. |
| **`api-rate-limiter`** | **B: Sandbox** | Rapid `Send Request` / `Burst ×5` against a 5-token bucket or sliding/fixed window with fast 2–3s refill. | `TokenBucket` vs `SlidingWindow` vs `FixedWindow`, `429 Retry-After` feedback. |
| **`search-auto-complete`** | **B: Sandbox** | Live search bar backed by a Trie; click/submit queries to boost popularity rank. | Prefix traversal & top-K frequency re-ranking. |
| **`cache-lld`** | **B: Sandbox** | `GET key` / `PUT key=val` bar with 4 visible cache slots and `LRU` / `LFU` toggle. | Eviction order, hit/miss tracking, Lock Striping / Event log. |
| **`logging-framework-lld`** | **B: Sandbox** | Fire `DEBUG` / `INFO` / `WARN` / `ERROR` bursts with min-level filter & consumer drain speed slider. | Producer-Consumer `AsyncAppender` buffer & level filtering. |
| **`bloom-filter-design`** | **B: Sandbox** | Insert strings and test membership against a compact bit array. | `MurmurHash3` / double hashing, zero false negatives vs false positive probability. |

---

## 4. Authoring Contract for New LLD Demos

### Directory & Naming Convention
Place each demo under `apps/web/src/lld-demos/<slug>/` where `<slug>` matches the LLD markdown ID in `apps/web/src/content/lld/<slug>.md`:

```text
apps/web/src/lld-demos/<slug>/
├── engine.ts           # Pure TypeScript domain model & state transitions (no React)
└── <Name>Demo.tsx      # Default-exported React component consuming @repo/ui
```

Running `npm run sync`, `npm test`, `npm run dev:web`, or `npm run build:web` automatically registers `*Demo.tsx` in `apps/web/src/lld-demos/registry.ts` via `React.lazy()`.

### Component Props Contract
```ts
export interface LldDemoStatus {
  tone: 'neutral' | 'success' | 'warning' | 'error';
  message: string;
}

export interface LldDemoComponentProps {
  onStatus?: (status: LldDemoStatus | null) => void;
}
```

### UI & Paper Brutalist Rules
- Always consume `buttonVariants`, `cardVariants`, and `badgeVariants` from `@repo/ui`.
- Strictly `rounded-none` (no `rounded-sm`/`md`/`lg`/`xl`) and no serif fonts (`font-serif` is forbidden by tests).
- Support both light (`#fdfcfb` / `#ffffff` / `stone-900`) and dark (`#0c0a09` / `stone-900` / `stone-700`) themes.
- Keep the vertical footprint compact (~360–480px) so the written LLD article remains front-and-center right below it.
