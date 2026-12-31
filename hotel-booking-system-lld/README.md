<!-- hub-metadata
type: lld
title: "Hotel Booking System Low-Level Design"
description: "Java 21 & Spring Boot hotel booking backend featuring optimistic per-night inventory locking, composable property search filters, idempotent payment strategies, and tiered cancellation refunds."
tag: "Low-Level Design"
tagColor: "#2f5d8c"
difficulty: "Hard"
publishedAt: "2026-12-31"
language: "Java 21"
designPatterns: ["Strategy Pattern", "Factory Pattern", "Specification Pattern", "Optimistic Locking"]
-->

# Hotel Booking System Low-Level Design

On the surface, building a hotel booking backend sounds straightforward: list some hotels, let people pick dates, take a payment, and save a row in a database.

Then you actually try to build it in **Java 21** and **Spring Boot 4.2.0**—and suddenly you're wrestling with double-bookings on the same night, back-to-back check-outs, duplicate payment retries, hotel chains vs. standalone owners, pluggable search filters, and refund rules that change depending on how many days are left before check-in.

And before you know it, Strategy, Factory, Template Method, and Optimistic Locking are flying all over the codebase.

So in this write-up, I want to untangle it step by step—starting with the **core booking flow first**, and then peeling off into the **side quests** (search, payments, cancellations, and pricing) where each design pattern actually earns its keep.

If you want to jump straight into the code or specs, all source files and deep-dive docs live right here in this directory (with a live interactive mini-lab right above if you're reading on the site).

---

## The Big Picture

Before diving into classes, let's zoom out and look at what the backend actually exposes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/hotel-booking-architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/hotel-booking-architecture-light.svg">
  <img alt="Hotel Booking System High-Level Architecture" src="./assets/hotel-booking-architecture-light.svg" width="100%">
</picture>

| Endpoint | What It Does |
| :--- | :--- |
| `POST /api/users` | Register a booker account |
| `POST /api/owners` | Register an individual owner or multi-property chain |
| `POST /api/owners/{ownerId}/properties` | Onboard a property with amenities and room types |
| `GET /api/search` | Discover available rooms (`q`, `from`, `to`, `guests`, optional filters) |
| `POST /api/bookings` | Hold per-night inventory and create a `PENDING_PAYMENT` booking |
| `GET /api/bookings/{bookingId}` | Inspect booking status, guests, and amounts |
| `POST /api/bookings/{bookingId}/payments` | Pay via `CARD`, `UPI`, or `WALLET` (`idempotencyKey` supported) |
| `POST /api/bookings/{bookingId}/cancel` | Apply refund policy, audit the cancellation, and free inventory |

Everything else in the codebase is organized around making those eight endpoints predictable, testable, and safe under concurrency.

---

## Part 1: Core Functionalities

Let's ignore every fancy pattern for a moment and ask: *what data do we actually need to model, and what can go wrong when two people book at the same time?*

### 1.1 Modeling Owners, Users, and Guests Cleanly

My first temptation was to create two separate models—one for standalone hotels and another for big chains.

I quickly realized that's unnecessary complexity. A standalone hotel is just an `Owner` with **one** `Property`. A chain is an `Owner` with **many** `Property` rows. One `1:N` relationship handles both with zero special cases.

The second distinction that mattered a lot was separating **who books** from **who stays**:
- `users` stores the registered account creating the booking (required FK on `bookings.user_id`).
- `owners` stores individuals or chains onboarding properties.
- `booking_guests` captures `1..N` staying guests per booking so someone can book a room *for their parents or teammates*, and the booking preserves a point-in-time snapshot even if the user edits their profile later.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/hotel-booking-er-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/hotel-booking-er-light.svg">
  <img alt="Hotel Booking System Domain ER Model" src="./assets/hotel-booking-er-light.svg" width="100%">
</picture>

Amenities live in normalized join tables (`property_amenities` and `room_type_amenities`) rather than comma-separated strings so filtering stays clean in SQL/JPA. The full table-and-index breakdown is in [docs/schema.md](docs/schema.md).

### 1.2 Preventing Double-Bookings (Half-Open Dates & Optimistic Locking)

Suppose a room type has only **1** Corner Suite left. Two classic bugs sneak in here:

1. **The off-by-one checkout bug:** Guest A books Jan 3 to Jan 5. Guest B wants Jan 5 to Jan 7. If you naively mark Jan 5 as "occupied," you just lost a night of revenue for no reason.
2. **The race condition:** Guest A and Guest B both check availability at the exact same millisecond, both see `available = 1`, and both create a booking.

The fix for the first bug is treating every stay as a **half-open interval `[checkIn, checkOut)`**. Guest A holds the nights of `Jan 3` and `Jan 4`—not `Jan 5`. The moment Guest A checks out on Jan 5 morning, Guest B can check in that afternoon.

The fix for the second bug is the `room_inventory` table: one row per `(room_type_id, stay_date)` with a unique constraint, a `booked_rooms` counter, and a JPA `@Version` column for **optimistic locking**.

Let's trace what happens when two requests collide:
1. Both threads load the `room_inventory` rows for `[Jan 3, Jan 5)` ordered by `stay_date ASC` (consistent ordering avoids deadlocks on updates).
2. Both see `booked_rooms = 0`, `version = 1`.
3. Thread 1 increments `booked_rooms` to `1` and commits—the database bumps `version` to `2`.
4. Thread 2 tries to commit with `WHERE version = 1`, updates zero rows, and hits an optimistic lock conflict. `BookingService` rejects/retries cleanly instead of overselling the room.

> You can literally fire this race in the mini-lab above by hitting **Simulate Race** on the **Search & Inventory** tab and watching the `v#` version number jump while Thread 2 gets a `409 Conflict`.

### 1.3 The Explicit Booking Lifecycle

Once inventory is held, a booking doesn't magically become "done"—it walks through a small, strict state machine:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/hotel-booking-state-machine-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/hotel-booking-state-machine-light.svg">
  <img alt="Booking Lifecycle State Machine" src="./assets/hotel-booking-state-machine-light.svg" width="100%">
</picture>

Why bother with `PENDING_PAYMENT` instead of creating `CONFIRMED` directly?

Because holding the room *before* charging the card guarantees we never take a guest's money for a room that disappeared 200ms earlier. And if the payment fails, `RoomInventoryService.releaseRooms(...)` immediately decrements `booked_rooms` so the room shows up in search again right away.

---

## Part 2: The Side Quests (Where the Patterns Live)

Now that the core booking flow makes sense, let's walk through the four supporting subsystems—the "side quests"—where Strategy, Factory, and Template Method actually earn their place instead of feeling bolted on.

### 2.1 Side Quest 1 — Extensible Property Search (`PropertyFilter` & `RoomTypeFilter`)

Search looks innocent until product asks for five more filters: price range, star rating, WiFi, pool, breakfast, free parking...

If you cram all of that into a giant `if/else` chain inside `SearchService`, every new filter forces you to touch the core search pipeline. Instead, `SearchService` splits filtering into **two Strategy interfaces** injected automatically via Spring DI (`List<PropertyFilter>` and `List<RoomTypeFilter>`):

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/hotel-booking-search-filters-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/hotel-booking-search-filters-light.svg">
  <img alt="Search Filter Strategy Class Diagram" src="./assets/hotel-booking-search-filters-light.svg" width="100%">
</picture>

Notice the ordering trick inside `SearchService.search(...)`:
1. **Stage 1 (cheap property filters first):** Fetch candidates by normalized `city` or `locality`, then run every `PropertyFilter` (`StarRatingFilter`, `AmenitiesFilter`). Any property that fails gets dropped **before** we ever query `room_inventory`.
2. **Stage 2 (one batch inventory lookup):** Collect the surviving `roomTypeId`s and run a single `GROUP BY` query (`findMaxBookedRoomsByRoomTypeIds`) across `[from, to)`. If a room type is missing from the result, it simply has `0` booked rooms.
3. **Stage 3 (room-level filters):** Compute `availableRooms = totalInventory - maxBooked`, run every `RoomTypeFilter`, calculate `basePricePerNight × nights`, and drop any property with zero surviving rooms.

One small touch I really like: `SearchController` captures any unknown query parameters into `SearchCriteria.extraFilters`. That means you can drop in a brand-new `@Component` filter tomorrow without editing the controller *or* `SearchService`. Deep dive: [docs/search-lld.md](docs/search-lld.md).

### 2.2 Side Quest 2 — Idempotent Payments (`PaymentProcessorFactory` + Template Method)

Networks drop. Mobile users double-tap **Pay**. Without protection, you charge someone twice for the same room.

So every payment request carries an `idempotencyKey`, backed by a unique constraint (`uk_payments_idempotency_key`) on the `payments` table. When a request arrives:
1. Check `paymentRepository.findByIdempotencyKey(key)` first.
2. If it already exists, verify it matches the same `bookingId` and `method` (else return `409 Conflict`), and **replay the exact saved `PaymentResponse`**—zero duplicate gateway charge.
3. If it's new, look up the processor from `PaymentProcessorFactory` (which builds a `Map<String, PaymentProcessor>` automatically from Spring's injected `List<PaymentProcessor>`—no `switch` statement!).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/hotel-booking-payment-processors-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./assets/hotel-booking-payment-processors-light.svg">
  <img alt="Payment Processor Factory and Template Method Diagram" src="./assets/hotel-booking-payment-processors-light.svg" width="100%">
</picture>

`AbstractPaymentProcessor` uses the **Template Method** pattern: it runs the shared gateway call flow while letting `CardPaymentProcessor`, `UpiPaymentProcessor`, and `WalletPaymentProcessor` each validate their own details (card fields, UPI handle, wallet balance/token).

Adding a new method like NetBanking? Write one subclass annotated with `@Component`, and the factory picks it up automatically. Deep dive: [docs/payment-lld.md](docs/payment-lld.md).

### 2.3 Side Quest 3 — Policy-Based Cancellations (`CancellationPolicy` Strategy)

Refund rules are one of those things guaranteed to change. Hardcoding `if (days >= 7)` inside `BookingService` mixes lifecycle orchestration with business policy.

Instead, `CancellationPolicy` is a pure, stateless Strategy interface taking `(Booking, LocalDate cancellationDate)` explicitly—no hidden `LocalDate.now()` calls, which makes unit tests dead simple and deterministic.

Here's the default `TieredCancellationPolicy`:

| Booking Status | Days Before Check-In | Refund % | `policyApplied` |
| :--- | :--- | :--- | :--- |
| `PENDING_PAYMENT` | Any | `0%` | `UNPAID_BOOKING_NO_REFUND` |
| `CONFIRMED` | `>= 7` days | `100%` | `FREE_CANCELLATION_7_PLUS_DAYS` |
| `CONFIRMED` | `1` to `6` days | `80%` | `20_PERCENT_FEE_WITHIN_7_DAYS` |
| `CONFIRMED` | `< 1` day | `0%` | `NO_REFUND_WITHIN_24_HOURS` |

And at the database level, `cancellations.booking_id` has a unique constraint (`uk_cancellations_booking`) so even two simultaneous cancel requests can never issue two refunds for the same booking. Deep dive: [docs/cancellation-lld.md](docs/cancellation-lld.md).

### 2.4 Side Quest 4 (Proposed) — Owner-Driven Dynamic Pricing & Rate Parity

Right now, pricing is intentionally flat: `basePricePerNight × nights × roomsBooked`.

When I sketched out the proposed dynamic pricing extension ([docs/pricing-lld.md](docs/pricing-lld.md)), I caught an interesting domain trap:

> Unlike ride-hailing or delivery apps, a **hotel booking platform is a two-sided marketplace**. If the platform silently surges prices when occupancy rises, our price ends up higher than the hotel's direct website—and guests simply bypass us and call the hotel.

So the proposed `PricingEngine` keeps platform-level surges narrow (`HolidaySurgeRule`) and puts day-to-day flexibility in **owner-configured rules** (like an auto-expiring March flat discount or a 25% Black Friday sale) executed in deterministic phases:

`PLATFORM_CHARGES → OWNER_SURGE → OWNER_PERCENT_DISCOUNT → OWNER_FLAT_DISCOUNT → GUARDRAIL`

Keeping pricing rules pure and phase-ordered means both `SearchService` and `BookingService` show the exact same breakdown—no surprise jump at checkout.

---

## Honest Trade-Offs & What I'd Do With More Time

Nothing here is magic, and this is still an LLD backend—not a full production cluster. A few real gaps I'd tackle next:

- **Unpaid `PENDING_PAYMENT` expiry:** Today, if someone holds a room and closes their laptop without paying, that hold lingers until cancelled. Next step is a scheduled SQL sweeper (using `idx_bookings_status_created`) to expire stale holds after ~15 minutes—and at multi-node scale, pairing **Redis TTL-based holds/locks** for active pending bookings with SQL as the durable source of truth.
- **Elasticsearch for discovery (HLD):** Current search uses normalized exact `city`/`locality` lookups plus in-memory Java filters. At real catalog scale, fuzzy text search, geo distance, and faceted sorting belong in Elasticsearch, while SQL (`room_inventory`) stays the atomic source of truth for booking availability.
- **Single policy bean today:** `CancellationPolicy` is ready for per-property policies (`FLEXIBLE`, `STRICT`, `NON_REFUNDABLE`), though right now one default `TieredCancellationPolicy` bean serves all properties.
- **Auth & real gateway:** Registration exists (`POST /api/users`, `POST /api/owners`), and payments sit behind a `PaymentGateway` interface, but JWT auth/authorization and live third-party gateway webhooks are out of scope for now.
- **Flat pricing only:** Dynamic/seasonal rates, taxes, and multi-currency conversion remain in the proposed design doc.

---

## Running It Locally

Requires **Java 21** (auto-provisioned via Gradle's Foojay toolchain resolver if missing). No separate Gradle install needed.

```bash
# Compile and build
./gradlew build

# Run the Spring Boot app (http://localhost:8080, H2 console at /h2-console)
./gradlew bootRun

# Run unit & integration tests (also updates local JaCoCo report)
./gradlew test

# Run tests + PITest mutation analysis (generates docs/reports/jacoco & docs/reports/pitest locally)
./gradlew test pitest
```

---

## Deeper Documentation & Specs

If you want the full UML diagrams, SQL indexes, OpenAPI contracts, or security/coverage notes behind each piece:

- **Requirements:** [docs/requirements.md](docs/requirements.md)
- **Database Schema & Indexes:** [docs/schema.md](docs/schema.md)
- **OpenAPI 3.0 Spec:** [docs/openapi.yaml](docs/openapi.yaml)
- **Search & Filtering LLD:** [docs/search-lld.md](docs/search-lld.md)
- **Payment & Gateway LLD:** [docs/payment-lld.md](docs/payment-lld.md)
- **Cancellation & Policy LLD:** [docs/cancellation-lld.md](docs/cancellation-lld.md)
- **Dynamic Pricing Engine LLD (Proposed):** [docs/pricing-lld.md](docs/pricing-lld.md)
- **Security Audit Notes:** [docs/security-audit.md](docs/security-audit.md)
- **Test & Coverage Report:** [docs/coverage-report.md](docs/coverage-report.md)
