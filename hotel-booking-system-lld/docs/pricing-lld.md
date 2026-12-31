# Dynamic Pricing Engine & Owner-Driven Rules — Low Level Design (Proposed Extension)

> **Status:** Proposed design extending the current uniform pricing in [SearchService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/SearchService.java) and [BookingService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/BookingService.java). Currently, both compute `basePricePerNight × nights (× roomsRequested)` inline; this document describes how to support stackable pricing rules centered on **owner flexibility** while keeping marketplace **rate parity**.

---

## 1. Domain Philosophy: Owner-Driven Pricing & Rate Parity

Unlike delivery or ride-hailing apps where the platform dynamically surges prices on demand/occupancy, a **hotel booking platform is a two-sided marketplace**:
- **Anti-Disintermediation:** If the platform unilaterally adds occupancy or generic weekend surges, our listed price rises above the hotel's direct price—causing guests to bypass the platform and contact owners directly.
- **Owners Control Supply Pricing:** Hotel owners and franchises decide their own base rates per property and configure promotional rules (e.g., a **March Flat ₹500 Discount** that auto-expires after March, or a **Black Friday 25% Sale**).
- **Platform Rules Are Narrow:** Platform-level rules are reserved for explicit calendar holidays (`HolidaySurgeRule`), while all day-to-day flexibility lives in **owner-configured pricing rules** that stack predictably in phase order.

---

## 2. UML Class Diagram (`services.pricing`)

```mermaid
classDiagram
    class SearchService {
        -PricingEngine pricingEngine
        -List~PropertyFilter~ propertyFilters
        -List~RoomTypeFilter~ roomTypeFilters
        +search(SearchCriteria) SearchResponse
    }

    class BookingService {
        -PricingEngine pricingEngine
        -RoomInventoryService roomInventoryService
        +createBooking(CreateBookingRequest) BookingResponse
    }

    class PricingEngine {
        -List~PricingRule~ rules
        +PricingEngine(List~PricingRule~)
        +calculatePrice(PricingContext) PriceBreakdown
    }

    class PricingRule {
        <<interface>>
        +phase() PricingPhase
        +appliesTo(PricingContext) boolean
        +apply(PricingQuote, PricingContext) PricingQuote
    }

    class PricingPhase {
        <<enumeration>>
        PLATFORM_CHARGES
        OWNER_SURGE
        OWNER_PERCENT_DISCOUNT
        OWNER_FLAT_DISCOUNT
        GUARDRAIL
    }

    class HolidaySurgeRule {
        -HolidayCalendar holidayCalendar
        -BigDecimal holidayMultiplier
        +phase() PricingPhase
        +apply(PricingQuote, PricingContext) PricingQuote
    }

    class OwnerConfiguredPricingRule {
        -PricingRuleConfigRepository ruleConfigRepository
        -Map~RuleEffectType, RuleEffectStrategy~ effectStrategies
        +phase() PricingPhase
        +apply(PricingQuote, PricingContext) PricingQuote
    }

    class RuleEffectStrategy {
        <<interface>>
        +effectType() RuleEffectType
        +computeDelta(BigDecimal subtotal, BigDecimal value) BigDecimal
    }

    class PercentageDiscountEffect {
        +effectType() RuleEffectType
        +computeDelta(BigDecimal, BigDecimal) BigDecimal
    }

    class FlatDiscountEffect {
        +effectType() RuleEffectType
        +computeDelta(BigDecimal, BigDecimal) BigDecimal
    }

    class PercentageSurgeEffect {
        +effectType() RuleEffectType
        +computeDelta(BigDecimal, BigDecimal) BigDecimal
    }

    class PricingRuleConfig {
        -String id
        -String ownerId
        -String propertyId
        -String roomTypeId
        -String name
        -RuleEffectType effectType
        -BigDecimal effectValue
        -LocalDate validFrom
        -LocalDate validTo
        -boolean active
    }

    class PricingContext {
        <<record>>
        +RoomType roomType
        +LocalDate checkIn
        +LocalDate checkOut
        +int roomsRequested
    }

    class PriceBreakdown {
        <<record>>
        +BigDecimal baseTotal
        +BigDecimal finalTotal
        +BigDecimal effectiveNightlyAverage
        +List~PriceAdjustment~ adjustments
    }

    SearchService --> PricingEngine
    BookingService --> PricingEngine
    PricingEngine o-- PricingRule : executes in phase order
    PricingRule --> PricingPhase
    PricingRule ..> PricingContext
    PricingEngine ..> PriceBreakdown
    PricingRule <|.. HolidaySurgeRule
    PricingRule <|.. OwnerConfiguredPricingRule
    OwnerConfiguredPricingRule --> PricingRuleConfig : loads active owner rules
    OwnerConfiguredPricingRule o-- RuleEffectStrategy : delegates math
    RuleEffectStrategy <|.. PercentageDiscountEffect
    RuleEffectStrategy <|.. FlatDiscountEffect
    RuleEffectStrategy <|.. PercentageSurgeEffect
```

---

## 3. Core Contracts & Ordered Pipeline

### 3.1 `PricingRule` & `PricingEngine`
```java
public interface PricingRule {
    PricingPhase phase();
    boolean appliesTo(PricingContext context);
    PricingQuote apply(PricingQuote quote, PricingContext context);
}
```
`PricingEngine` injects `List<PricingRule>` via Spring DI (matching `SearchService`'s `List<PropertyFilter>` pattern), sorts rules by `PricingPhase`, and evaluates active rules cleanly:
1. Start with `baseTotal = roomType.getBasePricePerNight() × nights × roomsRequested`.
2. Fold `PricingQuote` through every matching `PricingRule`, recording each `PriceAdjustment(ruleName, ruleSource, phase, deltaAmount)`.
3. Round monetary totals using `RoundingMode.HALF_UP`, scale `2` (`DECIMAL(12, 2)`).

### 3.2 Deterministic Evaluation Phases
All active owner and platform rules are stackable and execute in fixed phase order:
1. **`PLATFORM_CHARGES`**: Applies configurable platform-level charges or adjustments (such as `HolidaySurgeRule` surcharges, platform fees, or platform-funded discounts).
2. **`OWNER_SURGE`**: Applies owner-configured peak-date or property-specific surcharges.
3. **`OWNER_PERCENT_DISCOUNT`**: Applies owner-configured percentage sales (e.g., `Black Friday -25%`).
4. **`OWNER_FLAT_DISCOUNT`**: Applies owner-configured fixed currency reductions (e.g., `March Flat -₹500`) after percentage scaling.
5. **`GUARDRAIL`**: Enforces bounds (`finalTotal >= 0` and `<= BookingService.MAX_BOOKING_TOTAL_AMOUNT`).

---

## 4. Schema & Per-Property Rule Scoping

### 4.1 Per-Property Base Pricing
Franchises often have high-demand flagship properties and lower-demand locations under one account:
- `room_types.base_price_per_night` is already keyed by `property_id` (not `owner_id`), so every property sets its own room base rates independently.
- Optionally, `properties.default_base_price_per_night` can hold a property-level default rate when room types do not specify an explicit override.

### 4.2 Entity-Relationship Extension
```mermaid
erDiagram
    owners ||--o{ properties : owns
    properties ||--o{ room_types : offers
    owners ||--o{ pricing_rules : configures
    properties ||--o{ pricing_rules : scopes_to_property
    room_types ||--o{ pricing_rules : scopes_to_room_type
    bookings ||--o{ booking_price_adjustments : records

    properties {
        VARCHAR id PK
        VARCHAR owner_id FK
        DECIMAL default_base_price_per_night
    }

    room_types {
        VARCHAR id PK
        VARCHAR property_id FK
        DECIMAL base_price_per_night
    }

    pricing_rules {
        VARCHAR id PK
        VARCHAR owner_id FK
        VARCHAR property_id FK
        VARCHAR room_type_id FK
        VARCHAR name
        VARCHAR effect_type
        DECIMAL effect_value
        DATE valid_from
        DATE valid_to
        BOOLEAN active
        TIMESTAMP created_at
    }

    booking_price_adjustments {
        VARCHAR id PK
        VARCHAR booking_id FK
        VARCHAR pricing_rule_id FK
        VARCHAR rule_name
        VARCHAR rule_source
        VARCHAR phase
        DECIMAL delta_amount
    }
```

### 4.3 Scoping & Lifecycle
- **Owner-wide (`property_id = NULL, room_type_id = NULL`):** Chain-wide promotion across all properties of the owner.
- **Property-specific (`property_id` set, `room_type_id = NULL`):** Targeted rule for a specific franchise property (e.g., higher-demand airport hotel vs. discounted suburban hotel).
- **Room-type-specific (`room_type_id` set):** Targeted rule for one room category in a property.
- **Validity & Deactivation:** A seasonal rule like `"March Flat ₹500 Off"` carries `valid_from = 2026-03-01`, `valid_to = 2026-03-31`, and `active = true`. Once March ends, date evaluation stops applying it automatically and it can be marked `active = false` without breaking historical booking records.
- **Audit Snapshot (`booking_price_adjustments`):** Locks applied adjustment amounts per booking at creation time so deactivating or editing a rule later never mutates existing bookings or cancellation refunds.
- **Key Indexes:** Composite `(owner_id, active, property_id, room_type_id)` on `pricing_rules` for single-query rule resolution, and `(booking_id)` on `booking_price_adjustments`.

### 4.4 Owner Management Endpoints (Extension)
- `POST /api/owners/{ownerId}/pricing-rules` — Create an active rule scoped to the owner, a `propertyId`, or a `roomTypeId`.
- `GET /api/owners/{ownerId}/pricing-rules` — List active/inactive rules for an owner.
- `PATCH /api/owners/{ownerId}/pricing-rules/{ruleId}` — Deactivate (`active = false`) or update campaign dates.

---

## 5. Worked Example: `HolidaySurgeRule` + March Flat Discount

Assume `Deluxe Room` has `basePricePerNight = ₹4,000.00` for **2 nights (`₹8,000.00` base)**, **1 room**, during a March holiday weekend:
- Platform **`HolidaySurgeRule`** (`PLATFORM_CHARGES`, `+15%`)
- Owner-configured **`March Flat Discount`** (`OWNER_FLAT_DISCOUNT`, `-₹500.00`, `validFrom = Mar 1`, `validTo = Mar 31`)

| Step | Phase | Calculation | Running Total | Adjustment Ledger |
| :---: | :--- | :--- | ---: | :--- |
| 0 | Base | `2 nights × ₹4,000.00` | `₹8,000.00` | Base rate |
| 1 | `PLATFORM_CHARGES` | `+15%` across holiday nights | `₹9,200.00` | `+₹1,200.00` (`Holiday Surcharge +15%`) |
| 2 | `OWNER_FLAT_DISCOUNT` | Subtract `₹500.00` | `₹8,700.00` | `-₹500.00` (`March Flat Discount`) |
| 3 | `GUARDRAIL` | Floor & max-amount check | **`₹8,700.00`** | Final payable amount |

---

## 6. Integration Sequence & Alignment

```mermaid
sequenceDiagram
    autonumber
    actor Guest
    participant BS as BookingService
    participant RIS as RoomInventoryService
    participant PE as PricingEngine
    participant HSR as HolidaySurgeRule
    participant OCR as OwnerConfiguredPricingRule
    participant BR as BookingRepository

    Guest->>BS: "POST /api/bookings"
    BS->>RIS: "holdRooms(roomType, checkIn, checkOut, roomsRequested)"
    BS->>PE: "calculatePrice(PricingContext)"
    PE->>HSR: "apply(quote, context) [PLATFORM_CHARGES]"
    HSR-->>PE: quote (+Holiday Surcharge / platform adjustment)
    PE->>OCR: "apply(quote, context) [OWNER_SURGE / OWNER_*_DISCOUNT]"
    OCR-->>PE: quote (active owner rules applied)
    PE-->>BS: "PriceBreakdown(baseTotal, finalTotal, adjustments)"
    BS->>BR: "save(Booking with finalTotal snapshot + applied adjustments)"
    BS-->>Guest: "201 Created (BookingResponse)"
```

- **`PriceRangeFilter` Alignment:** [PriceRangeFilter.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/PriceRangeFilter.java) should compare `minPrice` / `maxPrice` against `PriceBreakdown.effectiveNightlyAverage()` rather than raw `RoomType.basePricePerNight`, so search filters match the final discounted or holiday-adjusted rate.

---

## 7. Future Extension: Coupons (Separate Concern)

Guest-facing **coupons / promo codes** are intentionally kept out of `pricing_rules` so owner pricing stays simple:
- Coupons would live in their own `coupons` table (`code`, `discount_type`, `discount_value`, `expiry`, `usage_limit`) and execute at checkout as a separate final step.
- Unlike owner pricing rules (which stack in phase order), **coupons are non-stackable by default**—a guest can apply at most one coupon code per booking on top of the active owner/platform price.
