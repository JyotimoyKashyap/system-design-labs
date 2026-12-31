## Schema Design

The persistence layer uses an **H2 in-memory relational database** behind repository interfaces so it can be swapped for PostgreSQL/MySQL later without changing domain or service logic.

### Entity-Relationship Diagram

```mermaid
erDiagram
    owners ||--o{ properties : owns
    properties ||--o{ property_amenities : has
    properties ||--o{ room_types : offers
    room_types ||--o{ room_type_amenities : has
    room_types ||--o{ room_inventory : tracks
    users ||--o{ bookings : creates
    properties ||--o{ bookings : receives
    room_types ||--o{ bookings : reserves
    bookings ||--o{ booking_guests : includes
    bookings ||--o{ payments : settled_by
    bookings ||--o| cancellations : cancelled_via

    owners {
        VARCHAR id PK
        VARCHAR name
        VARCHAR email UK
        VARCHAR phone
        TIMESTAMP created_at
    }

    users {
        VARCHAR id PK
        VARCHAR name
        VARCHAR email UK
        VARCHAR phone
        TIMESTAMP created_at
    }

    properties {
        VARCHAR id PK
        VARCHAR owner_id FK
        VARCHAR name
        INT star_rating
        VARCHAR street_address
        VARCHAR landmark
        VARCHAR locality
        VARCHAR city
        VARCHAR pincode
        TIMESTAMP created_at
    }

    property_amenities {
        VARCHAR property_id PK,FK
        VARCHAR amenity PK
    }

    room_types {
        VARCHAR id PK
        VARCHAR property_id FK
        VARCHAR name
        INT max_guests
        INT total_inventory
        DECIMAL base_price_per_night
    }

    room_type_amenities {
        VARCHAR room_type_id PK,FK
        VARCHAR amenity PK
    }

    room_inventory {
        VARCHAR id PK
        VARCHAR room_type_id FK
        DATE stay_date
        INT booked_rooms
        BIGINT version
    }

    bookings {
        VARCHAR id PK
        VARCHAR user_id FK
        VARCHAR property_id FK
        VARCHAR room_type_id FK
        DATE check_in
        DATE check_out
        INT guest_count
        INT rooms_booked
        DECIMAL total_amount
        VARCHAR status
        BIGINT version
        TIMESTAMP created_at
        TIMESTAMP updated_at
    }

    booking_guests {
        VARCHAR id PK
        VARCHAR booking_id FK
        VARCHAR name
        VARCHAR email
        VARCHAR phone
        BOOLEAN is_primary
    }

    payments {
        VARCHAR id PK
        VARCHAR booking_id FK
        VARCHAR idempotency_key UK
        VARCHAR method
        DECIMAL amount
        VARCHAR status
        VARCHAR gateway_reference
        TEXT details_json
        TIMESTAMP processed_at
    }

    cancellations {
        VARCHAR id PK
        VARCHAR booking_id FK,UK
        VARCHAR reason
        DECIMAL refund_amount
        INT refund_percentage
        VARCHAR policy_applied
        BOOLEAN inventory_released
        TIMESTAMP cancelled_at
    }
```

### Key Schema Decisions
- **Unified Owner Model (`owners` -> `properties`)**: A standalone property is simply an `owner` with one row in `properties`; hotel chains share the exact same schema with multiple `properties`.
- **Separate Users & Multiple Booking Guests (`users` -> `bookings` -> `booking_guests`)**: `users` represents registered bookers (required FK `bookings.user_id`), while `booking_guests` captures `1..N` staying guests per booking (`email` and `phone` are nullable at the DB level; business logic/validation enforces at least one guest and primary contact details). Keeping `booking_guests` separate preserves a point-in-time snapshot even if a user updates their profile and supports booking on behalf of others. `bookings.guest_count` is derived from the submitted guest list.
- **Per-Night Inventory (`room_inventory`)**: Tracks `booked_rooms` per `(room_type_id, stay_date)` with a unique constraint and optimistic lock `version` column. Creating a booking holds rooms across `[check_in, check_out)` atomically to prevent double-booking; payment failure or cancellation decrements `booked_rooms` to release inventory immediately.
- **Normalized Amenities (`property_amenities`, `room_type_amenities`)**: Stored as join tables rather than comma-separated strings so amenity filters can query cleanly in SQL/JPA.
- **Idempotent Payments (`payments.idempotency_key`)**: Unique constraint on `idempotency_key` prevents duplicate charges on client retries, while `bookings` can retain multiple payment attempts (e.g., a failed attempt followed by a successful retry).
- **1-to-1 Cancellation Audit (`cancellations.booking_id`)**: Unique foreign key ensures a booking can only be cancelled once while preserving the refund breakdown and applied policy name.

### Indexes & Query Patterns

These indexes will be declared on the JPA entities (via `@Table(indexes = ...)` / `@UniqueConstraint`) so H2 creates them automatically and they carry over directly to production RDBMS engines:

| Table | Index Name | Columns | Type | Query / Access Pattern Served |
| :--- | :--- | :--- | :--- | :--- |
| `owners` | `uk_owners_email` | `(email)` | Unique | Owner lookup and duplicate-onboarding prevention |
| `users` | `uk_users_email` | `(email)` | Unique | User lookup and duplicate-registration prevention |
| `properties` | `idx_properties_city_rating` | `(city, star_rating)` | Composite | Property search by city with optional star-rating filter |
| `properties` | `idx_properties_locality_rating` | `(locality, star_rating)` | Composite | Property search by locality with optional star-rating filter |
| `properties` | `idx_properties_owner` | `(owner_id)` | B-Tree | Fetching all properties managed by a multi-property owner |
| `property_amenities` | `idx_prop_amenities_amenity` | `(amenity, property_id)` | Composite | Filtering properties that match requested amenities (e.g. `WIFI`, `POOL`) |
| `room_types` | `idx_room_types_prop_guests_price` | `(property_id, max_guests, base_price_per_night)` | Composite | Filtering room types by property, guest capacity (`>= guests`), and price range |
| `room_inventory` | `uk_room_inventory_type_date` | `(room_type_id, stay_date)` | Unique | Per-night availability range scans `[from, to)` and atomic room holds/releases |
| `bookings` | `idx_bookings_user` | `(user_id, created_at)` | Composite | Fetching a user's booking history sorted by recency |
| `bookings` | `idx_bookings_room_status_dates` | `(room_type_id, status, check_in, check_out)` | Composite | Checking active bookings for a room type across date windows |
| `bookings` | `idx_bookings_status_created` | `(status, created_at)` | Composite | Sweeping expired `PENDING_PAYMENT` holds to release unclaimed inventory |
| `booking_guests` | `idx_booking_guests_booking` | `(booking_id)` | B-Tree | Fetching all guests associated with a booking |
| `payments` | `uk_payments_idempotency` | `(idempotency_key)` | Unique | Idempotent payment processing on client retries |
| `payments` | `idx_payments_booking_time` | `(booking_id, processed_at)` | Composite | Listing payment attempts for a booking in chronological order |
| `cancellations` | `uk_cancellations_booking` | `(booking_id)` | Unique | Enforcing single cancellation per booking and fast audit lookup |

> **Note on Proposed Pricing Extension:** For the proposed per-owner / per-property pricing rules schema (`pricing_rules`, `booking_price_adjustments`, and property-level base pricing), see [pricing-lld.md](pricing-lld.md#4-schema--per-property-rule-scoping).



