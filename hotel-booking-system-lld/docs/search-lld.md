# Search & Filtering — Low Level Design

End-to-end design of the property discovery flow (`GET /api/search`) across Controller, Service, Pluggable Filter Chain, and Repository layers.

---

## 1. Architecture & Request Flow

```mermaid
sequenceDiagram
    autonumber
    actor Guest
    participant C as SearchController
    participant S as SearchService
    participant PF as "List<PropertyFilter>"
    participant PR as PropertyRepository
    participant RIR as RoomInventoryRepository
    participant RTF as "List<RoomTypeFilter>"

    Guest->>C: "GET /api/search?q=Hyderabad&from=...&to=...&guests=2&..."
    C->>C: Validate params & collect unknown params into extraFilters
    C->>S: search(SearchCriteria)
    S->>S: "Validate (from < to, minPrice <= maxPrice) & lowercase q"
    S->>PR: findByCityOrLocality(normalizedQuery)
    PR-->>S: List<Property>
    S->>PF: matches(property, criteria)
    Note over S,PF: Property filters run BEFORE inventory lookup
    S->>RIR: "findMaxBookedRoomsByRoomTypeIds(candidateRoomTypeIds, from, to)"
    RIR-->>S: "List<RoomTypeMaxBookedProjection>"
    Note over S: Missing roomTypeId in result => 0 booked rooms
    loop For each surviving Property & RoomType
        S->>S: "availableRooms = max(0, totalInventory - maxBooked)"
        S->>RTF: "matches(roomType, availableRooms, criteria)"
        S->>S: "totalPrice = basePricePerNight * nights"
    end
    S-->>C: SearchResponse (only properties with >= 1 matching RoomType)
    C-->>Guest: 200 OK (SearchResponse JSON)
```

---

## 2. Layer-by-Layer Design

### 2.1 Controller Layer — `SearchController`
- **File:** [SearchController.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/controllers/SearchController.java)
- **Endpoint:** `GET /api/search`
- **Responsibilities:**
  1. Bind and validate required query parameters:
     - `q` (`@NotBlank`) — city or locality
     - `from`, `to` (`@DateTimeFormat(iso = DateTimeFormat.ISO.DATE)`) — check-in and check-out dates
     - `guests` (`@Min(1)`) — guest count
  2. Bind optional built-in filter parameters: `minPrice`, `maxPrice`, `starRating` (`@Min(1) @Max(5)`), `amenities` (`List<String>` — supports both `?amenities=WIFI,POOL` and repeated `?amenities=WIFI&amenities=POOL`).
  3. Capture any **unknown query parameters** from `Map<String, String> allParams` (excluding `KNOWN_PARAMS`) into `SearchCriteria.extraFilters` so future filters can read new query params without changing `SearchController`.
  4. Delegate to `SearchService.search(criteria)` and return `200 OK`.
- **Error Handling:** Parameter/validation failures (`HandlerMethodValidationException`, `MissingServletRequestParameterException`, `MethodArgumentTypeMismatchException`, `IllegalArgumentException`) are mapped to `400 Bad Request` (`ErrorResponse`) by [GlobalExceptionHandler.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/controllers/GlobalExceptionHandler.java).

### 2.2 DTO Contract
- **Input:** [SearchCriteria.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/dto/SearchCriteria.java) (`query`, `from`, `to`, `guests`, `minPrice`, `maxPrice`, `starRating`, `amenities`, `extraFilters`)
- **Output:** [SearchResponse.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/dto/SearchResponse.java)
  - `query` ([SearchQueryDto.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/dto/SearchQueryDto.java)) — echoed normalized query
  - `totalResults` (`int`)
  - `properties` (`List<PropertySummaryDto>`) — each holding [AddressDto.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/dto/AddressDto.java), sorted `amenities`, and matching [AvailableRoomTypeDto.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/dto/AvailableRoomTypeDto.java) items with `availableRooms`, `pricePerNight`, and `totalPrice`

### 2.3 Service Layer — `SearchService`
- **File:** [SearchService.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/SearchService.java)
- **Transaction:** `@Transactional(readOnly = true)` (keeps Hibernate session open for batch-fetched lazy collections without dirty checking).
- **Execution Pipeline:**
  1. **Domain validation (`validateCriteria`)**: Ensures `q` is non-blank, `from.isBefore(to)` (at least 1 night), `guests >= 1`, and `minPrice <= maxPrice` when both are supplied.
  2. **Query normalization**: Normalizes `q` via `trim().toLowerCase(Locale.ROOT)` so it matches the lowercase `city` and `locality` stored by `PropertyService` without needing SQL `LOWER(...)`.
  3. **Stage 1 — Property lookup & property-level filtering**:
     - Fetches candidate properties from `PropertyRepository.findByCityOrLocality(normalizedQuery)`.
     - Evaluates all injected `PropertyFilter` beans (`allMatch`). Properties rejected here are excluded **before** querying room inventory.
  4. **Stage 2 — Batch availability lookup**:
     - Collects all `roomTypeId`s from surviving properties; if none exist, returns `totalResults = 0` immediately without hitting `room_inventory`.
     - Calls `RoomInventoryRepository.findMaxBookedRoomsByRoomTypeIds(candidateRoomTypeIds, from, to)` once and maps `roomTypeId -> maxBookedRooms`.
     - Room types absent from the `GROUP BY` result have `0` booked rooms during `[from, to)` (`getOrDefault(id, 0)`).
  5. **Stage 3 — Room-type filtering & response assembly**:
     - For each room type, computes `availableRooms = Math.max(0, totalInventory - maxBooked)`.
     - Evaluates all injected `RoomTypeFilter` beans (`allMatch`).
     - Computes `totalPrice = basePricePerNight * ChronoUnit.DAYS.between(from, to)`.
     - Excludes any property whose `availableRoomTypes` list ends up empty.

---

## 3. Pluggable Filter Design (`services.search`)

Filters are split into two Strategy interfaces injected via Spring DI (`List<PropertyFilter>` and `List<RoomTypeFilter>`), keeping `SearchService` closed for modification and open for extension:

```mermaid
classDiagram
    class SearchService {
        -List~PropertyFilter~ propertyFilters
        -List~RoomTypeFilter~ roomTypeFilters
        +search(SearchCriteria) SearchResponse
    }

    class PropertyFilter {
        <<interface>>
        +matches(Property, SearchCriteria) boolean
    }
    class StarRatingFilter
    class AmenitiesFilter

    class RoomTypeFilter {
        <<interface>>
        +matches(RoomType, int availableRooms, SearchCriteria) boolean
    }
    class AvailabilityFilter
    class GuestCapacityFilter
    class PriceRangeFilter

    SearchService --> PropertyFilter
    SearchService --> RoomTypeFilter
    PropertyFilter <|.. StarRatingFilter
    PropertyFilter <|.. AmenitiesFilter
    RoomTypeFilter <|.. AvailabilityFilter
    RoomTypeFilter <|.. GuestCapacityFilter
    RoomTypeFilter <|.. PriceRangeFilter
```

| Filter | Level | Rule |
| :--- | :--- | :--- |
| [StarRatingFilter.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/StarRatingFilter.java) | `PropertyFilter` | Passes when `starRating` is null or `property.getStarRating() >= criteria.starRating()` |
| [AmenitiesFilter.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/AmenitiesFilter.java) | `PropertyFilter` | Uppercases requested amenities and checks `property.getAmenities().containsAll(required)` |
| [AvailabilityFilter.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/AvailabilityFilter.java) | `RoomTypeFilter` | Passes when `availableRooms > 0` across `[from, to)` |
| [GuestCapacityFilter.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/GuestCapacityFilter.java) | `RoomTypeFilter` | Passes when `roomType.getMaxGuests() >= criteria.guests()` |
| [PriceRangeFilter.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/services/search/PriceRangeFilter.java) | `RoomTypeFilter` | Passes when `basePricePerNight` is within `[minPrice, maxPrice]` (open bounds allowed) |

### Adding a New Filter (Zero Rework Example)
To add a filter such as `?minRooms=2` later:
1. Create a new `@Component` implementing `RoomTypeFilter` (or `PropertyFilter`) that reads `criteria.extraFilters().get("minRooms")`.
2. Spring automatically injects it into `SearchService` — **no edits** to `SearchController`, `SearchCriteria`, or `SearchService`.

---

## 4. Repository & Query Design (Avoiding N+1)

### 4.1 Property Query — [PropertyRepository.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/repositories/PropertyRepository.java)
```sql
SELECT DISTINCT p FROM Property p
WHERE p.address.city = :query
   OR p.address.locality = :query
```
- Because `city` and `locality` are normalized to lowercase on write (`PropertyService`) and on read (`SearchService`), the query avoids `LOWER(...)` on indexed columns (`idx_properties_city_rating`, `idx_properties_locality_rating`).

### 4.2 Batch Collection Fetching — [application.properties](../src/main/resources/application.properties)
- `spring.jpa.properties.hibernate.default_batch_fetch_size=20`
- Avoids both the **N+1 problem** (1 query per property for `roomTypes` and `amenities`) and the **Cartesian product explosion** of `JOIN FETCH` across two collections (`roomTypes × amenities`).
- With 20 matching properties, Hibernate executes:
  1. `SELECT ... FROM properties`
  2. `SELECT ... FROM property_amenities WHERE property_id IN (...)`
  3. `SELECT ... FROM room_types WHERE property_id IN (...)`
  4. `SELECT ri.room_type_id, MAX(ri.booked_rooms) ... FROM room_inventory`

### 4.3 Bottleneck Availability Query — [RoomInventoryRepository.java](../src/main/java/com/jyotimoykashyap/hotelbookingsystemlld/repositories/RoomInventoryRepository.java)
```sql
SELECT ri.roomType.id AS roomTypeId, COALESCE(MAX(ri.bookedRooms), 0) AS maxBookedRooms
FROM RoomInventory ri
WHERE ri.roomType.id IN :roomTypeIds
  AND ri.stayDate >= :from
  AND ri.stayDate < :to
GROUP BY ri.roomType.id
```
- Uses half-open interval `[from, to)` so a guest checking out on `from` does not block a guest checking in on `from`.
- Backed by unique index `uk_room_inventory_type_date(room_type_id, stay_date)`.
- Any `roomTypeId` with zero `room_inventory` rows in `[from, to)` is absent from the `GROUP BY` result and treated as `0` booked rooms (`availableRooms = totalInventory`).

---

## 5. Current Scope & Trade-offs
- **Exact normalized city/locality match:** Substring/fuzzy matching and typo tolerance are deferred (HLD evolution: Elasticsearch index behind the search layer).
- **Property-level amenities filter:** `AmenitiesFilter` checks `Property.amenities`; if room-type-level amenity filtering is needed later, a `RoomTypeAmenitiesFilter` implementing `RoomTypeFilter` can be added independently.
- **No pagination/sorting yet:** For H2 LLD scale, all matching properties are returned in one `SearchResponse`; adding `Pageable` / `Sort` strategies is straightforward later.
