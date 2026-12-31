# Hotel Booking System - Low Level Design
## Problem Statement
Design and implement the backend for a hotel booking platform. Guests discover properties and book them for a
range of dates; property owners onboard their properties onto the platform. A booking is paid for and can later be
cancelled.
## Functional requirements:
### Property Discovery
• Search and browse properties by criteria such as city or locality, check-in and check-out dates, and
number of guests.

• Support filters such as price range, amenities, and star rating — and design so that new filters can be
added later without reworking the search.
• Return only properties that are actually available for the requested dates.
### Addition of Property
• Onboard a new property with its details: name, location, room types, amenities, and pricing.

• Support both a single standalone property and a multi-property owner — a group or chain that owns and manages several properties under one account.

• Model a single property as a natural special case of the multi-property structure, rather than a separate
hard-coded path.
### Booking a Property
• Book a specific property and room type for a date range and a given number of guests.

• Check availability and prevent double-booking of the same inventory for overlapping dates.

• Produce a booking with a clear lifecycle and well-defined states.

### Payment
• Take payment for a booking.

• Support multiple payment methods (for example card, UPI, wallet) behind a common abstraction, so new methods can be plugged in.

• Let the payment outcome drive the booking state — for example, confirm the booking on success.
### Cancellation
• Cancel an existing booking.

• Apply a cancellation and refund policy — this can be simple, but should be pluggable.

• Release the held inventory so it becomes discoverable and bookable again.

## Technical Requirements
• Java 17+ and Spring Boot.

• Expose the core operations — discovery, add, book, pay, cancel. REST endpoints are preferred; a clean service layer exercised by tests is also acceptable.

• In-memory persistence (collections or H2) is fine — do not spend time on a production database — but keep it behind repository interfaces so it could be swapped later.

• Mock any third-party dependency (e.g. a payment gateway) behind your own abstraction.

• Include a README covering how to build and run, plus your key assumptions.

## Deliverables
• A runnable Spring Boot project (source and build file).

• A short README: how to run, key design decisions, assumptions, and what you would do with more time.

• Unit tests for the core business logic.
