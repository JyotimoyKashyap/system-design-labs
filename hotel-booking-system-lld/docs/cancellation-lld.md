# Cancellation & Pluggable Refund Policy — Low Level Design

Design of the booking cancellation flow (`POST /api/bookings/{bookingId}/cancel`) and the pluggable `CancellationPolicy` strategy.

---

## 1. End-to-End Cancellation Flow

```mermaid
sequenceDiagram
    autonumber
    actor Guest
    participant BC as BookingController
    participant BS as BookingService
    participant CP as CancellationPolicy
    participant RIS as RoomInventoryService
    participant BR as BookingRepository
    participant CR as CancellationRepository

    Guest->>BC: "POST /api/bookings/{bookingId}/cancel"
    BC->>BS: cancelBooking(bookingId, CancelBookingRequest)
    BS->>BR: findById(bookingId)
    BR-->>BS: Booking
    BS->>BS: "Verify status in {PENDING_PAYMENT, CONFIRMED}"
    BS->>CR: existsByBookingId(bookingId)
    BS->>CP: calculateRefund(booking, cancellationDate)
    CP-->>BS: "RefundCalculation(refundAmount, refundPercentage, policyApplied)"
    BS->>RIS: "releaseRooms(roomTypeId, checkIn, checkOut, roomsBooked)"
    BS->>BR: "save(booking with status = CANCELLED)"
    BS->>CR: save(Cancellation audit record)
    BS-->>BC: CancelBookingResponse
    BC-->>Guest: 200 OK (CancelBookingResponse JSON)
```

---

## 2. Pluggable Policy Architecture (`services.cancellation`)

```mermaid
classDiagram
    class BookingService {
        -CancellationPolicy cancellationPolicy
        -RoomInventoryService roomInventoryService
        +cancelBooking(String, CancelBookingRequest) CancelBookingResponse
    }

    class CancellationPolicy {
        <<interface>>
        +calculateRefund(Booking, LocalDate) RefundCalculation
    }

    class RefundCalculation {
        <<record>>
        +BigDecimal refundAmount
        +int refundPercentage
        +String policyApplied
    }

    class TieredCancellationPolicy {
        +calculateRefund(Booking, LocalDate) RefundCalculation
    }

    BookingService --> CancellationPolicy
    CancellationPolicy ..> RefundCalculation
    CancellationPolicy <|.. TieredCancellationPolicy
```

### 2.1 Strategy Interface — [CancellationPolicy.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/cancellation/CancellationPolicy.java)
- Defines a single method:
  ```java
  RefundCalculation calculateRefund(Booking booking, LocalDate cancellationDate);
  ```
- Returns an immutable `RefundCalculation(BigDecimal refundAmount, int refundPercentage, String policyApplied)`.
- Taking `LocalDate cancellationDate` as an explicit parameter keeps policy evaluation pure, stateless, and deterministic in unit tests (no hidden `LocalDate.now()` calls inside the policy).

### 2.2 Default Implementation — [TieredCancellationPolicy.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/cancellation/TieredCancellationPolicy.java)
Annotated as `@Component`, so Spring injects it wherever `CancellationPolicy` is required.

| Booking Status | Days Before Check-In (`checkIn - cancellationDate`) | Refund % | `policyApplied` |
| :--- | :--- | :--- | :--- |
| `PENDING_PAYMENT` | Any | `0%` (`0.00`) | `UNPAID_BOOKING_NO_REFUND` |
| `CONFIRMED` | `>= 7` days | `100%` | `FREE_CANCELLATION_7_PLUS_DAYS` |
| `CONFIRMED` | `1` to `6` days | `80%` | `20_PERCENT_FEE_WITHIN_7_DAYS` |
| `CONFIRMED` | `< 1` day (same-day / after check-in) | `0%` | `NO_REFUND_WITHIN_24_HOURS` |

- Monetary division uses `RoundingMode.HALF_UP` with scale `2` (`DECIMAL(12, 2)`).

---

## 3. State Transitions & Concurrency Safety

### 3.1 Allowed Transitions
```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT : Create Booking (holds rooms)
    PENDING_PAYMENT --> CONFIRMED : Payment Success
    PENDING_PAYMENT --> PAYMENT_FAILED : Payment Failed (releases rooms)
    PENDING_PAYMENT --> CANCELLED : Cancel Booking (releases rooms, 0 refund)
    CONFIRMED --> CANCELLED : Cancel Booking (releases rooms, policy refund)
```
- Attempting to cancel a booking in `CANCELLED` or `PAYMENT_FAILED` returns **`409 Conflict`** (`ConflictException`).
- `cancellations.booking_id` has unique constraint `uk_cancellations_booking` to enforce at-most-once cancellation at the database level.

### 3.2 Inventory Release — [RoomInventoryService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/RoomInventoryService.java)
- `releaseRooms(roomTypeId, checkIn, checkOut, roomsBooked)` loads all `RoomInventory` rows in `[checkIn, checkOut)` ordered by `stayDate ASC` and decrements `bookedRooms` (`Math.max(0, bookedRooms - roomsToRelease)`).
- Guarded by `@Version` optimistic locking on `RoomInventory`; if a concurrent booking updates one of those dates at the same time, `BookingService` retries the transaction cleanly so neither update is lost.

---

## 4. Extending to Multiple Policies Later
Right now a single active `CancellationPolicy` bean (`TieredCancellationPolicy`) handles all properties. To support per-property or per-rate-plan policies later without reworking `BookingService`:
1. Add a `cancellation_policy_code` column on `properties` or `room_types` (e.g., `FLEXIBLE`, `STRICT`, `NON_REFUNDABLE`).
2. Add `String getPolicyCode()` on `CancellationPolicy` and inject `List<CancellationPolicy>` (or a small `CancellationPolicyRegistry`) into `BookingService` to resolve the policy by code with a fallback default.
