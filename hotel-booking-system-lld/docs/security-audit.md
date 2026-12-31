# Security Audit Notes (Non-Authentication Scope)

Source-first security review of the Hotel Booking System backend (`controllers`, `dto`, `services`, `repositories`, `entities`, and `application.properties`).

- **Scope & Exclusions:** Authentication, session management, and RBAC/IDOR checks across `userId`, `ownerId`, and `bookingId` are explicitly excluded as out of scope for this LLD (see [requirements.md](requirements.md)).
- **Status:** Guidance-mode review (`SEC-01`–`SEC-05` fixed; `SEC-06` accepted as intentional for local dev/LLD).

---

## Summary Table

| ID | Finding | Severity | Status | Component |
| :--- | :--- | :--- | :--- | :--- |
| SEC-01 | Signed integer overflow bypasses inventory capacity check | High | Fixed | `RoomInventoryService`, `BookingService` |
| SEC-02 | Unbounded booking date range enables row-amplification DoS | Medium | Fixed | `StayDateValidator`, `BookingService`, `SearchService`, `RoomInventoryService` |
| SEC-03 | Concurrent payment TOCTOU race can double-charge gateway | Medium | Fixed | `PaymentService`, `Booking`, `BookingStatus` |
| SEC-04 | Unfiltered client `details` map persisted verbatim to `payments.details_json` | Low | Fixed | `PaymentProcessor`, `AbstractPaymentProcessor`, `PaymentService` |
| SEC-05 | Unhandled malformed JSON & `DECIMAL(12,2)` overflow produce `500` responses | Low | Fixed | `GlobalExceptionHandler`, `RoomTypeRequest`, `BookingService` |
| SEC-06 | H2 web console enabled without credentials (`/h2-console`) | Informational | Accepted (Intentional) | `application.properties` |

---

## Confirmed Findings

### SEC-01 — Signed Integer Overflow Bypasses Inventory Limit (`High`)
- **Trust Boundary & Crossed Invariant:** Untrusted `roomsRequested` (`int`) in `POST /api/bookings` reaches `RoomInventoryService.holdRooms` and `BookingService.createBooking`.
- **Source Evidence:**
  - [CreateBookingRequest.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/dto/CreateBookingRequest.java#L23-L24): `@Min(1) int roomsRequested` has no upper bound.
  - [RoomInventoryService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/RoomInventoryService.java#L38-L45): `int updatedBooked = currentBooked + roomsRequested;` followed by `if (updatedBooked > roomType.getTotalInventory())`.
  - [BookingService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/BookingService.java#L117): `int maxCapacity = request.roomsRequested() * roomType.getMaxGuests();` can also wrap negative/positive on overflow.
- **Concrete Impact:** If `currentBooked >= 1` on a date and an attacker sends `roomsRequested = 2147483647` (`Integer.MAX_VALUE`), `updatedBooked` wraps around to `-2147483648` (`Integer.MIN_VALUE`). The check `-2147483648 > totalInventory` evaluates to `false`, allowing the booking through and storing a negative `booked_rooms` value in `room_inventory` (corrupting availability calculations in `SearchService`).
- **Smallest Effective Fix:**
  - Replace addition with subtraction (`if (roomsRequested > roomType.getTotalInventory() - currentBooked)`) or `Math.addExact(...)`, and use `Math.multiplyExact(...)` / `long` for `maxCapacity`.
  - **Resolution (Fixed):** Updated `RoomInventoryService.holdRooms` to check `roomsRequested < 1`, compare against `remaining = totalInventory - currentBooked`, and compute `Math.addExact(currentBooked, roomsRequested)`, and updated `BookingService.createBooking` to use `long maxCapacity`, backed by unit regression tests in [RoomInventoryServiceTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/RoomInventoryServiceTest.java) and [BookingServiceTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/BookingServiceTest.java).

---

### SEC-02 — Unbounded Booking Date Range Enables Row-Amplification DoS (`Medium`)
- **Trust Boundary & Crossed Invariant:** Untrusted `checkIn` / `checkOut` dates in `POST /api/bookings` control loop iterations and inserted rows in `room_inventory`.
- **Source Evidence:**
  - [BookingService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/BookingService.java#L244-L247): only validates `checkIn.isBefore(checkOut)`.
  - [RoomInventoryService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/RoomInventoryService.java#L36-L54): loops day-by-day across `[checkIn, checkOut)` and calls `saveAll(toSave)`.
- **Concrete Impact:** A single request with `checkIn = 2026-12-10` and `checkOut = 9999-12-31` iterates ~2.9 million days in one transaction, exhausting JVM heap/CPU/H2 storage and permanently locking inventory across centuries (compounded by unpaid `PENDING_PAYMENT` holds not expiring). Past dates (e.g., `2020-01-01`) are also accepted.
- **Smallest Effective Fix:**
  - Reject past check-in dates (`!checkIn.isBefore(LocalDate.now(clock))`) and enforce a maximum stay length (e.g., `ChronoUnit.DAYS.between(checkIn, checkOut) <= 90`) in `BookingService.validateBookingRequest` and `SearchService.validateCriteria`.
  - **Resolution (Fixed):** Added [StayDateValidator.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/StayDateValidator.java) (`MAX_STAY_NIGHTS = 90`, rejecting past dates), wired it into [BookingService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/BookingService.java) and [SearchService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/SearchService.java), added a 90-night guard in [RoomInventoryService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/RoomInventoryService.java), and added regression tests in `BookingServiceTest`, `SearchServiceTest`, and `RoomInventoryServiceTest`.

---

### SEC-03 — Dual-Charge Payment Gateway TOCTOU Race (`Medium`)
- **Trust Boundary & Crossed Invariant:** Concurrent `POST /api/bookings/{bookingId}/payments` requests with *different* `idempotencyKey`s (`k1`, `k2`) for the same `PENDING_PAYMENT` booking.
- **Source Evidence:**
  - [PaymentService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/PaymentService.java#L66-L79): checks `booking.getStatus() == PENDING_PAYMENT` outside a transaction/lock and immediately invokes `processor.process(...)` (`PaymentGateway.charge`).
  - [PaymentService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/PaymentService.java#L92-L106): re-checks `PENDING_PAYMENT` and updates `Booking.status` only *after* `PaymentGateway.charge` has already executed.
- **Concrete Impact:** Two concurrent requests with distinct `idempotencyKey`s both pass the pre-charge check and invoke `PaymentGateway.charge(...)`—causing a double charge at the external PSP even though the second thread subsequently fails in DB persistence with `409 Conflict`.
- **Smallest Effective Fix:** Commit a booking/payment state lock (e.g., `PAYMENT_PROCESSING` or a `PENDING` `payments` row / `@Lock(LockModeType.PESSIMISTIC_WRITE)` on `Booking`) *before* invoking `PaymentGateway.charge(...)`, then finalize `SUCCESS`/`FAILED` in a follow-up transaction.
  - **Resolution (Fixed):** Added `BookingStatus.PAYMENT_PROCESSING` and `@Version` on [Booking.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/entities/Booking.java), pre-claim validation on `PaymentProcessor.validate`, and a two-phase claim-and-finalize flow in [PaymentService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/PaymentService.java) (reverting to `PENDING_PAYMENT` on unexpected gateway runtime failures). Verified with unit tests in `PaymentServiceTest` and a concurrent H2 race test in [HotelBookingE2EIntegrationTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/HotelBookingE2EIntegrationTest.java).

---

### SEC-04 — Unfiltered Client `details` Map Persisted Verbatim (`Low`)
- **Trust Boundary & Crossed Invariant:** Untrusted `PaymentRequest.details` (`Map<String, Object>`) is persisted verbatim into `payments.details_json`.
- **Source Evidence:**
  - [PaymentService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/PaymentService.java#L77) & [PaymentService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/PaymentService.java#L168-L170): `serializeDetails(request)` writes the raw `request.details()` map directly into `TEXT` column `details_json`.
- **Concrete Impact:** Any sensitive fields (e.g., raw card PAN/CVV mistakenly supplied by a caller alongside `cardToken`) or arbitrarily large JSON metadata are persisted unredacted in the database.
- **Smallest Effective Fix:** Have each `PaymentProcessor` return an allowlisted, masked metadata map (e.g., `tokenPrefix`, masked `upiId`, `walletProvider`) rather than serializing the raw request map.
  - **Resolution (Fixed):** Added `PaymentProcessor.sanitizeDetails`, `AbstractPaymentProcessor.extractSafeDetails` + `maskSuffix`, per-processor allowlisted masking in `CardPaymentProcessor`, `UpiPaymentProcessor`, and `WalletPaymentProcessor`, and updated [PaymentService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/PaymentService.java) to serialize only the sanitized map. Verified in [PaymentProcessorsTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/PaymentProcessorsTest.java) and [PaymentServiceTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/PaymentServiceTest.java).

---

### SEC-05 — Unhandled Malformed JSON & `DECIMAL(12,2)` Overflow (`Low`)
- **Trust Boundary & Crossed Invariant:** Untrusted HTTP request payloads / numeric bounds produce unhandled `500` responses instead of sanitized `400` `ErrorResponse` payloads.
- **Source Evidence:**
  - [GlobalExceptionHandler.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/controllers/GlobalExceptionHandler.java#L20-L68): does not handle `HttpMessageNotReadableException`, `HttpRequestMethodNotSupportedException`, or `DataIntegrityViolationException`.
  - [RoomTypeRequest.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/dto/RoomTypeRequest.java#L18-L20): `@DecimalMin("0.01")` has no `@DecimalMax`, while [Booking.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/entities/Booking.java#L62-L63) restricts `total_amount` to `DECIMAL(12, 2)`.
- **Concrete Impact:** Sending malformed JSON (`{"name":`) or an oversized `basePricePerNight` / `totalAmount > 9999999999.99` triggers unhandled framework/JDBC exceptions (`500`) instead of `400 Bad Request`.
- **Smallest Effective Fix:** Add `HttpMessageNotReadableException` handling (`400`) in `GlobalExceptionHandler` and enforce upper bounds (`@DecimalMax`) on `basePricePerNight` and computed `totalAmount`.
  - **Resolution (Fixed):** Added `HttpMessageNotReadableException` (`400`) and `HttpRequestMethodNotSupportedException` (`405`) handlers in [GlobalExceptionHandler.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/controllers/GlobalExceptionHandler.java), added `@DecimalMax("10000000.00")` on [RoomTypeRequest.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/dto/RoomTypeRequest.java), and enforced `MAX_BOOKING_TOTAL_AMOUNT` (`9999999999.99`) in [BookingService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/BookingService.java). Verified in [BookingServiceTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/BookingServiceTest.java) and [HotelBookingE2EIntegrationTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/HotelBookingE2EIntegrationTest.java).

---

## Accepted / Intentional Configuration

### SEC-06 — H2 Web Console Enabled Without Authentication (`Accepted — Intentional`)
- **Source Evidence:** [application.properties](../src/main/resources/application.properties#L10-L11) sets `spring.h2.console.enabled=true` at `/h2-console` with default `sa` / empty password.
- **Boundary Condition:** Intentional for local LLD inspection/testing; H2's `webAllowOthers` remains `false` by default (localhost-only). In a deployed environment, disable the console or move it to a dev-only profile (`application-dev.properties`).

---

## Checked and Clean
- **SQL Injection:** All custom queries in `PropertyRepository` and `RoomInventoryRepository` use parameterized JPQL (`:query`, `:roomTypeIds`, `:from`, `:to`).
- **Unsafe Deserialization / XXE / SSRF / Path Traversal:** Jackson 3 (`JsonMapper`) binds typed `record` DTOs without polymorphic default typing; no XML parsers, outbound HTTP clients, shell execution, or file system paths driven by user input exist.
- **Mock Scaffold Note:** [MockPaymentGateway.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/MockPaymentGateway.java#L14-L18) intentionally honors `details.simulateFailure=true` for local testing/E2E tests; ensure any real `PaymentGateway` adapter never forwards client-controlled outcome flags.
