# Payment & Pluggable Gateway — Low Level Design

End-to-end design of payment processing (`POST /api/bookings/{bookingId}/payments`), idempotency handling, pluggable payment method strategies via `PaymentProcessorFactory`, and booking state transitions.

---

## 1. End-to-End Payment Flow

```mermaid
sequenceDiagram
    autonumber
    actor Guest
    participant PC as PaymentController
    participant PS as PaymentService
    participant PR as PaymentRepository
    participant BR as BookingRepository
    participant PPF as PaymentProcessorFactory
    participant PP as PaymentProcessor
    participant PG as PaymentGateway
    participant RIS as RoomInventoryService

    Guest->>PC: "POST /api/bookings/{bookingId}/payments"
    PC->>PS: processPayment(bookingId, PaymentRequest)
    PS->>PR: findByIdempotencyKey(idempotencyKey)
    alt Existing Payment Found
        PS->>PS: Verify same bookingId and method (else 409 Conflict)
        PS-->>PC: Replay saved PaymentResponse (200 OK)
    else New Idempotency Key
        PS->>BR: findById(bookingId)
        BR-->>PS: Booking
        PS->>PS: "Verify status == PENDING_PAYMENT (else 409 Conflict)"
        PS->>PPF: getProcessor(method)
        PPF-->>PS: PaymentProcessor
        PS->>PP: "process(booking.totalAmount, details)"
        PP->>PP: Validate method-specific details
        PP->>PG: "charge(method, amount, details)"
        PG-->>PP: "GatewayResult(status, gatewayReference)"
        PP-->>PS: PaymentResult
        PS->>PR: save(Payment)
        alt Payment SUCCESS
            PS->>BR: "save(booking with status = CONFIRMED)"
        else Payment FAILED
            PS->>BR: "save(booking with status = PAYMENT_FAILED)"
            PS->>RIS: "releaseRooms(roomTypeId, checkIn, checkOut, roomsBooked)"
        end
        PS-->>PC: PaymentResponse
    end
    PC-->>Guest: 200 OK (PaymentResponse JSON)
```

---

## 2. UML Class Diagram & Architecture

```mermaid
classDiagram
    class PaymentController {
        -PaymentService paymentService
        +processPayment(String, PaymentRequest) ResponseEntity~PaymentResponse~
    }

    class PaymentService {
        -PaymentRepository paymentRepository
        -BookingRepository bookingRepository
        -PaymentProcessorFactory processorFactory
        -RoomInventoryService roomInventoryService
        -TransactionTemplate transactionTemplate
        -JsonMapper jsonMapper
        +processPayment(String, PaymentRequest) PaymentResponse
    }

    class PaymentRepository {
        <<interface>>
        +findByIdempotencyKey(String) Optional~Payment~
    }

    class BookingRepository {
        <<interface>>
        +findById(String) Optional~Booking~
    }

    class RoomInventoryService {
        +releaseRooms(String, LocalDate, LocalDate, int) void
    }

    class Payment {
        -String idempotencyKey
        -String method
        -BigDecimal amount
        -PaymentStatus status
        -String gatewayReference
    }

    class Booking {
        -BookingStatus status
        -BigDecimal totalAmount
        -int roomsBooked
    }

    class PaymentProcessorFactory {
        -Map~String, PaymentProcessor~ processorsByMethod
        +PaymentProcessorFactory(List~PaymentProcessor~)
        +getProcessor(String) PaymentProcessor
    }

    class PaymentProcessor {
        <<interface>>
        +methodName() String
        +process(BigDecimal, Map) PaymentResult
    }

    class AbstractPaymentProcessor {
        <<abstract>>
        -PaymentGateway paymentGateway
        +process(BigDecimal, Map) PaymentResult
        #validateDetails(Map)* void
        #requireDetail(Map, String) String
    }

    class CardPaymentProcessor {
        +methodName() String
        #validateDetails(Map) void
    }

    class UpiPaymentProcessor {
        +methodName() String
        #validateDetails(Map) void
    }

    class WalletPaymentProcessor {
        +methodName() String
        #validateDetails(Map) void
    }

    class PaymentGateway {
        <<interface>>
        +charge(String, BigDecimal, Map) GatewayResult
    }

    class MockPaymentGateway {
        +charge(String, BigDecimal, Map) GatewayResult
    }

    PaymentController --> PaymentService : delegates
    PaymentService --> PaymentProcessorFactory : resolves strategy
    PaymentService --> PaymentRepository : persists/replays
    PaymentService --> BookingRepository : updates status
    PaymentService --> RoomInventoryService : releases on failure
    PaymentRepository ..> Payment : manages
    BookingRepository ..> Booking : manages
    PaymentProcessorFactory o-- PaymentProcessor : indexes
    PaymentProcessor <|.. AbstractPaymentProcessor : implements
    AbstractPaymentProcessor <|-- CardPaymentProcessor : extends
    AbstractPaymentProcessor <|-- UpiPaymentProcessor : extends
    AbstractPaymentProcessor <|-- WalletPaymentProcessor : extends
    AbstractPaymentProcessor --> PaymentGateway : charges via
    PaymentGateway <|.. MockPaymentGateway : implements
```

### 2.1 `PaymentProcessorFactory`
- File: [PaymentProcessorFactory.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/PaymentProcessorFactory.java)
- Annotated with `@Component`.
- Spring automatically injects `List<PaymentProcessor>` containing every `@Component` bean implementing `PaymentProcessor`.
- Indexes them into an immutable `Map<String, PaymentProcessor>` keyed by uppercase `methodName()`, failing fast at startup if two processors claim the same method name.
- `getProcessor(String method)` performs an $O(1)$ case-insensitive lookup and throws `IllegalArgumentException` (`400 Bad Request`) when the method is unsupported.

### 2.2 `AbstractPaymentProcessor` & Concrete Strategies (Template Method + Strategy)
- Base class: [AbstractPaymentProcessor.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/AbstractPaymentProcessor.java)
  - Implements `PaymentProcessor.process(...)` as a `final` template method: verifies `details != null`, invokes subclass `validateDetails(details)`, delegates to `PaymentGateway.charge(methodName(), amount, details)`, and maps `GatewayResult` to `PaymentResult`.
  - Provides shared `requireDetail(details, key)` validation so concrete processors avoid duplicating null/blank checks and gateway calls.

| Processor | `methodName()` | Required `details` Keys |
| :--- | :--- | :--- |
| [CardPaymentProcessor.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/CardPaymentProcessor.java) | `CARD` | `cardToken` (non-blank string) |
| [UpiPaymentProcessor.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/UpiPaymentProcessor.java) | `UPI` | `upiId` (non-blank string containing `@`) |
| [WalletPaymentProcessor.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/WalletPaymentProcessor.java) | `WALLET` | `walletProvider`, `walletAccountId` (non-blank strings) |

### 2.3 `PaymentGateway` & `MockPaymentGateway`
- Files: [PaymentGateway.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/PaymentGateway.java), [MockPaymentGateway.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/MockPaymentGateway.java)
- Abstracts third-party PSP calls behind `PaymentGateway.charge(String method, BigDecimal amount, Map<String, Object> details)` returning `GatewayResult(PaymentStatus status, String gatewayReference)`.
- `MockPaymentGateway` provides deterministic behavior for local runs and tests: returns `PaymentStatus.FAILED` when `details` has `simulateFailure=true`, and `PaymentStatus.SUCCESS` otherwise, with a generated `mock_txn_*` reference.

---

## 3. Idempotency & State Transitions

### 3.1 Idempotency Rules (`uk_payments_idempotency`)
- The client generates a unique `idempotencyKey` per payment attempt and sends it in `PaymentRequest`.
- On `processPayment(bookingId, request)`:
  1. Look up `PaymentRepository.findByIdempotencyKey(idempotencyKey)`.
  2. **Match on `(bookingId, method)`:** return the stored `PaymentResponse` immediately without calling `PaymentGateway`.
  3. **Mismatch on `bookingId` or `method`:** throw `ConflictException` (`409 Conflict`).
  4. **Concurrent identical retries:** `uk_payments_idempotency` rejects the second `INSERT` (`DataIntegrityViolationException`), which is caught to re-read and return the committed `Payment` when `(bookingId, method)` matches.

### 3.2 Booking State Transitions Driven by Payment
```mermaid
stateDiagram-v2
    PENDING_PAYMENT --> CONFIRMED : Payment SUCCESS (inventory stays held)
    PENDING_PAYMENT --> PAYMENT_FAILED : Payment FAILED (releaseRooms called)
```
- Only bookings in `PENDING_PAYMENT` can be paid; attempting to pay a `CONFIRMED`, `PAYMENT_FAILED`, or `CANCELLED` booking returns **`409 Conflict`** (`ConflictException`).
- On `FAILED`, `RoomInventoryService.releaseRooms(roomTypeId, checkIn, checkOut, roomsBooked)` runs inside the same transaction (with optimistic-lock retry around transaction execution if needed) so rooms immediately return to search availability.

---

## 4. Extending to New Payment Methods & Production Hardening
- **Adding a new method (e.g., `NET_BANKING`):** Create a single `@Component` class `NetBankingPaymentProcessor implements PaymentProcessor`—Spring wires it into `PaymentProcessorFactory` with zero changes to `PaymentService`, `PaymentController`, or `PaymentRequest`.
- **Production external gateway note:** When calling a real external HTTP PSP across network boundaries, persist a `PENDING` `payments` row *before* the HTTP call (committing the `idempotency_key` lock first) and finalize `SUCCESS`/`FAILED` in a follow-up transaction or webhook handler so long network calls don't hold DB locks open.
