# Test, Code Coverage & Mutation Testing Report

Coverage and mutation testing report generated across all **61 tests** (**17 test classes**: unit tests + H2 end-to-end integration tests) using `./gradlew clean test pitest` (`test` finalizes `jacocoTestReport`).

- **Published Reports (`docs/reports/`):**
  - JaCoCo HTML Report: [docs/reports/jacoco/index.html](reports/jacoco/index.html)
  - JaCoCo XML Report: [docs/reports/jacoco/jacocoTestReport.xml](reports/jacoco/jacocoTestReport.xml)
  - PITest HTML Report: [docs/reports/pitest/index.html](reports/pitest/index.html)
  - PITest XML Report: [docs/reports/pitest/mutations.xml](reports/pitest/mutations.xml)
- **Test Status:** 61/61 passed (`0` skipped, `0` failures, `0` errors)

---

## 1. Overall JaCoCo Coverage Summary

| Metric | Coverage | Covered / Total |
| :--- | :--- | :--- |
| **Instructions** | **91.3%** | `3,540 / 3,877` |
| **Lines** | **86.2%** | `801 / 929` |
| **Branches** | **83.8%** | `171 / 204` |
| **Methods** | **79.3%** | `268 / 338` |

---

## 2. JaCoCo Coverage by Package

| Package | Line Coverage | Branch Coverage | Method Coverage |
| :--- | :--- | :--- | :--- |
| `services.cancellation` | **100.0%** (`15/15`) | **100.0%** (`6/6`) | **100.0%** (`5/5`) |
| `services.pricing` | **100.0%** (`6/6`) | — | **100.0%** (`2/2`) |
| `services.search` | **100.0%** (`22/22`) | **100.0%** (`26/26`) | **100.0%** (`12/12`) |
| `dto` | **100.0%** (`22/22`) | — | **100.0%** (`22/22`) |
| `exceptions` | **100.0%** (`4/4`) | — | **100.0%** (`2/2`) |
| `controllers` | **98.1%** (`51/52`) | **50.0%** (`3/6`) | **96.4%** (`27/28`) |
| `services` | **97.8%** (`364/372`) | **87.2%** (`82/94`) | **97.2%** (`70/72`) |
| `services.payment` | **97.1%** (`68/70`) | **91.7%** (`22/24`) | **92.6%** (`25/27`) |
| `entities` | **68.3%** (`248/363`) | **66.7%** (`32/48`) | **61.4%** (`102/166`) |
| `(root)` | **33.3%** (`1/3`) | — | **50.0%** (`1/2`) |

---

## 3. Class-Level JaCoCo Coverage (Services, Strategies & Controllers)

### Core Services (`services`)
| Class | Line Coverage | Branch Coverage | Method Coverage |
| :--- | :--- | :--- | :--- |
| [PropertyService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/PropertyService.java) | **100.0%** (`41/41`) | **100.0%** (`6/6`) | **100.0%** (`8/8`) |
| [RoomInventoryService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/RoomInventoryService.java) | **100.0%** (`28/28`) | **87.5%** (`14/16`) | **100.0%** (`3/3`) |
| [SearchService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/SearchService.java) | **100.0%** (`69/69`) | **87.5%** (`14/16`) | **100.0%** (`15/15`) |
| [TextNormalizer.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/TextNormalizer.java) | **100.0%** (`7/7`) | **100.0%** (`10/10`) | **100.0%** (`3/3`) |
| [StayDateValidator.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/StayDateValidator.java) | **100.0%** (`8/8`) | **80.0%** (`8/10`) | **100.0%** (`1/1`) |
| [BookingService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/BookingService.java) | **98.1%** (`104/106`) | **77.3%** (`17/22`) | **100.0%** (`20/20`) |
| [PaymentService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/PaymentService.java) | **97.6%** (`83/85`) | **90.0%** (`9/10`) | **87.5%** (`14/16`) |
| [OwnerService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/OwnerService.java) | **84.6%** (`11/13`) | **100.0%** (`2/2`) | **100.0%** (`2/2`) |
| [UserService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/UserService.java) | **84.6%** (`11/13`) | **100.0%** (`2/2`) | **100.0%** (`2/2`) |

### Pluggable Search, Pricing, Cancellation & Payment Components
| Class | Line Coverage | Branch Coverage | Method Coverage |
| :--- | :--- | :--- | :--- |
| [BaseFlatPricingStrategy.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/pricing/BaseFlatPricingStrategy.java) | **100.0%** (`6/6`) | — | **100.0%** (`2/2`) |
| [TieredCancellationPolicy.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/cancellation/TieredCancellationPolicy.java) | **100.0%** (`14/14`) | **100.0%** (`6/6`) | **100.0%** (`4/4`) |
| [StarRatingFilter.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/StarRatingFilter.java) | **100.0%** (`4/4`) | **100.0%** (`4/4`) | **100.0%** (`2/2`) |
| [AmenitiesFilter.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/AmenitiesFilter.java) | **100.0%** (`9/9`) | **100.0%** (`10/10`) | **100.0%** (`4/4`) |
| [AvailabilityFilter.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/AvailabilityFilter.java) | **100.0%** (`2/2`) | **100.0%** (`2/2`) | **100.0%** (`2/2`) |
| [GuestCapacityFilter.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/GuestCapacityFilter.java) | **100.0%** (`2/2`) | **100.0%** (`2/2`) | **100.0%** (`2/2`) |
| [PriceRangeFilter.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/PriceRangeFilter.java) | **100.0%** (`5/5`) | **100.0%** (`8/8`) | **100.0%** (`2/2`) |
| [AbstractPaymentProcessor.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/AbstractPaymentProcessor.java) | **100.0%** (`20/20`) | **100.0%** (`8/8`) | **100.0%** (`6/6`) |
| [UpiPaymentProcessor.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/UpiPaymentProcessor.java) | **100.0%** (`13/13`) | **100.0%** (`6/6`) | **100.0%** (`4/4`) |
| [PaymentProcessorFactory.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/PaymentProcessorFactory.java) | **100.0%** (`13/13`) | **83.3%** (`5/6`) | **100.0%** (`3/3`) |
| [CardPaymentProcessor.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/CardPaymentProcessor.java) | **100.0%** (`6/6`) | — | **100.0%** (`4/4`) |
| [WalletPaymentProcessor.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/WalletPaymentProcessor.java) | **100.0%** (`9/9`) | — | **100.0%** (`4/4`) |
| [MockPaymentGateway.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/MockPaymentGateway.java) | **100.0%** (`5/5`) | **75.0%** (`3/4`) | **100.0%** (`2/2`) |

### Controllers (`controllers`)
| Class | Line Coverage | Branch Coverage | Method Coverage |
| :--- | :--- | :--- | :--- |
| [SearchController.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/controllers/SearchController.java) | **100.0%** (`9/9`) | **50.0%** (`2/4`) | **100.0%** (`4/4`) |
| [UserController.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/controllers/UserController.java) | **100.0%** (`4/4`) | — | **100.0%** (`2/2`) |
| [OwnerController.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/controllers/OwnerController.java) | **100.0%** (`4/4`) | — | **100.0%** (`2/2`) |
| [PropertyController.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/controllers/PropertyController.java) | **100.0%** (`4/4`) | — | **100.0%** (`2/2`) |
| [BookingController.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/controllers/BookingController.java) | **100.0%** (`6/6`) | — | **100.0%** (`4/4`) |
| [PaymentController.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/controllers/PaymentController.java) | **100.0%** (`4/4`) | — | **100.0%** (`2/2`) |
| [GlobalExceptionHandler.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/controllers/GlobalExceptionHandler.java) | **95.2%** (`20/21`) | **50.0%** (`1/2`) | **91.7%** (`11/12`) |

### Rich Domain Entities (`entities` with Invariants)
| Class | Line Coverage | Branch Coverage | Method Coverage |
| :--- | :--- | :--- | :--- |
| [Booking.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/entities/Booking.java) | **75.9%** (`60/79`) | **92.9%** (`13/14`) | **66.7%** (`22/33`) |
| [RoomInventory.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/entities/RoomInventory.java) | **72.0%** (`18/25`) | **100.0%** (`2/2`) | **63.6%** (`7/11`) |
| [RoomType.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/entities/RoomType.java) | **71.9%** (`23/32`) | **100.0%** (`2/2`) | **68.8%** (`11/16`) |
| [Payment.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/entities/Payment.java) | **68.5%** (`37/54`) | **91.7%** (`11/12`) | **59.1%** (`13/22`) |

---

## 4. PITest Mutation Testing Results (`services.*`)

PITest (`info.solidsoft.pitest` `1.19.0`, `DEFAULTS` mutator group) is scoped to `com.jyotimoykashyap.hotelbookingsystemlld.services.*` against unit tests in `com.jyotimoykashyap.hotelbookingsystemlld.services.*Test` (`12` test classes, `22` mutated classes, `324` test runs, `1.49` tests/mutation).

### Overall PITest Summary

| Metric | Baseline | Current |
| :--- | :---: | :---: |
| **Line coverage (mutated classes)** | `469/505` (93%) | `466/482` (**97%**) |
| **Mutations generated** | 238 | 217 |
| **Mutations killed** | 161 (**68%**) | 205 (**94%**) |
| **Mutations survived** | 63 | 8 |
| **Mutations with no coverage** | 14 | 4 |
| **Test strength** | 72% | **96%** |
| **Total runtime** | 15s | 14s |

### Mutation Coverage by Class

| Class | Killed / Total | Mutation Coverage | Survived | No Coverage |
| :--- | :---: | :---: | :---: | :---: |
| `OwnerService` | `2/2` | **100%** | 0 | 0 |
| `UserService` | `2/2` | **100%** | 0 | 0 |
| `RoomInventoryService` | `11/11` | **100%** | 0 | 0 |
| `StayDateValidator` | `6/6` | **100%** | 0 | 0 |
| `TextNormalizer` | `9/9` | **100%** | 0 | 0 |
| `cancellation.TieredCancellationPolicy` | `10/10` | **100%** | 0 | 0 |
| `payment.AbstractPaymentProcessor` | `14/14` | **100%** | 0 | 0 |
| `payment.CardPaymentProcessor` | `2/2` | **100%** | 0 | 0 |
| `payment.MockPaymentGateway` | `4/4` | **100%** | 0 | 0 |
| `payment.PaymentProcessorFactory` | `5/5` | **100%** | 0 | 0 |
| `payment.UpiPaymentProcessor` | `8/8` | **100%** | 0 | 0 |
| `payment.WalletPaymentProcessor` | `2/2` | **100%** | 0 | 0 |
| `pricing.BaseFlatPricingStrategy` | `1/1` | **100%** | 0 | 0 |
| `search.AvailabilityFilter` | `3/3` | **100%** | 0 | 0 |
| `search.GuestCapacityFilter` | `3/3` | **100%** | 0 | 0 |
| `search.PriceRangeFilter` | `8/8` | **100%** | 0 | 0 |
| `search.StarRatingFilter` | `5/5` | **100%** | 0 | 0 |
| `SearchService` | `29/30` | **97%** | 1 | 0 |
| `PropertyService` | `12/13` | **92%** | 1 | 0 |
| `search.AmenitiesFilter` | `8/9` | **89%** | 1 | 0 |
| `PaymentService` | `29/33` | **88%** | 1 | 3 |
| `BookingService` | `32/37` | **86%** | 4 | 1 |

### Mutation Coverage by Mutator

| Mutator | Killed / Total | Kill Rate | Survived | No Coverage |
| :--- | :---: | :---: | :---: | :---: |
| `BooleanFalseReturnValsMutator` | `7/7` | **100%** | 0 | 0 |
| `BooleanTrueReturnValsMutator` | `16/16` | **100%** | 0 | 0 |
| `MathMutator` | `2/2` | **100%** | 0 | 0 |
| `RemoveConditionalMutator_ORDER_ELSE` | `18/18` | **100%** | 0 | 0 |
| `VoidMethodCallMutator` | `29/30` | **97%** | 1 | 0 |
| `EmptyObjectReturnValsMutator` | `18/19` | **95%** | 1 | 0 |
| `RemoveConditionalMutator_EQUAL_ELSE` | `50/54` | **93%** | 4 | 0 |
| `NullReturnValsMutator` | `49/53` | **92%** | 0 | 4 |
| `ConditionalsBoundaryMutator` | `16/18` | **89%** | 2 | 0 |

---

## 5. Test Suite Inventory (61 Tests across 17 Test Classes)

| Test Class | Tests | Scope |
| :--- | :---: | :--- |
| [HotelBookingE2EIntegrationTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/HotelBookingE2EIntegrationTest.java) | 5 | Full HTTP + H2 lifecycle, idempotency, payment failure release, concurrent booking & payment races, validation/HTTP/JSON error responses |
| [HotelBookingSystemLldApplicationTests.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/HotelBookingSystemLldApplicationTests.java) | 1 | Spring Boot context & Hibernate H2 DDL boot check |
| [BookingTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/entities/BookingTest.java) | 1 | Domain state transitions (`beginPaymentProcessing`, `revertPaymentProcessing`, `completePayment`, `cancel`) and invalid transition `409` guards |
| [PaymentEntityTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/entities/PaymentEntityTest.java) | 1 | `Payment` lifecycle transitions (`complete`, `markFailedOnError`) and idempotent replay guards |
| [RoomInventoryAndTypeTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/entities/RoomInventoryAndTypeTest.java) | 2 | `RoomInventory` capacity/release floor and `RoomType` guest capacity & availability calculations |
| [BookingServiceTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/BookingServiceTest.java) | 11 | Booking creation & retrieval, missing entity 404s, multi-guest validation & blank fields, exact capacity & overflow, date bounds, optimistic & unique-key retries, cancellation |
| [PaymentServiceTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/PaymentServiceTest.java) | 7 | Two-phase claim/finalize, gateway error rollback (`FAILED` & `processedAt`), idempotency replay/conflict/concurrent claim, pre-booking validation, sanitized details, failure release retry exhaustion |
| [RoomInventoryServiceTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/RoomInventoryServiceTest.java) | 6 | Per-night holds/releases, exact capacity sellout, zero/same-day boundary checks, integer overflow guard, exact 90-night & max-stay limit |
| [SearchServiceTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/SearchServiceTest.java) | 4 | Multi-filter search, blank query/zero-guest normalization, sold-out & empty room type omission, bottleneck inventory projection, exact 90-night & equal min/max price checks |
| [SearchFiltersTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/SearchFiltersTest.java) | 4 | Unit tests for `StarRatingFilter`, `AmenitiesFilter`, `PriceRangeFilter`, and `GuestCapacityFilter` |
| [TieredCancellationPolicyTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/cancellation/TieredCancellationPolicyTest.java) | 4 | Unpaid, 7+ days (100%), 1–6 days (80%) including boundaries, same-day (0%) refund tiers |
| [PaymentProcessorsTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/PaymentProcessorsTest.java) | 4 | Card/UPI/Wallet validation, mock failure, `sanitizeDetails` redaction, short card/UPI masking boundaries |
| [PaymentProcessorFactoryTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/payment/PaymentProcessorFactoryTest.java) | 3 | Case-insensitive lookup, unsupported method, duplicate registration |
| [PricingStrategyTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/pricing/PricingStrategyTest.java) | 1 | `BaseFlatPricingStrategy` nightly/room multiplication |
| [PropertyServiceTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/PropertyServiceTest.java) | 3 | Normalization, blank locality/landmark, empty amenities, room type persistence, missing owner `404` |
| [OwnerServiceTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/OwnerServiceTest.java) | 2 | Normalization & duplicate email `409` |
| [UserServiceTest.java](../src/test/java/com/jyotimoykashyap/hotelbookingsystemlld/services/UserServiceTest.java) | 2 | Normalization & duplicate email `409` |

---

## 6. Notes on Uncovered Lines & Remaining Mutants
- **`entities` (`68.3%`):** Unused JPA boilerplate setters and `BaseEntity.equals`/`hashCode` branches (`Booking` branch coverage is `92.9%`, `Payment` `91.7%`, `RoomInventory` `100.0%`, `RoomType` `100.0%`).
- **`GlobalExceptionHandler` (`95.2%`):** Only `UnsupportedOperationException` (`501`) remains unhit.
- **`(root)` (`33.3%`):** `HotelBookingSystemLldApplication.main(...)` entry point.
- **PITest scope:** Integration tests (`HotelBookingE2EIntegrationTest`, `HotelBookingSystemLldApplicationTests`) are intentionally excluded from `targetTests` so PITest runs quickly against pure unit tests without booting Spring/H2 per mutant.

---

## 7. How to Regenerate
```bash
./gradlew test pitest
```
`jacocoTestReport` and `pitest` automatically sync the generated reports into `docs/reports/`. Open:
- JaCoCo: [docs/reports/jacoco/index.html](reports/jacoco/index.html)
- PITest: [docs/reports/pitest/index.html](reports/pitest/index.html)
