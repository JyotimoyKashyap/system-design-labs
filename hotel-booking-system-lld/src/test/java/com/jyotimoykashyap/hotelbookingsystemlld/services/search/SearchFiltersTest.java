package com.jyotimoykashyap.hotelbookingsystemlld.services.search;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchCriteria;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Address;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Owner;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Property;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class SearchFiltersTest {

    @Test
    void starRatingFilterHandlesNullAndExactBoundary() {
        StarRatingFilter filter = new StarRatingFilter();
        Property fourStar = property(4, Set.of());

        assertThat(filter.matches(fourStar, criteria(2, null, null, null, null))).isTrue();
        assertThat(filter.matches(fourStar, criteria(2, null, null, 4, null))).isTrue();
        assertThat(filter.matches(fourStar, criteria(2, null, null, 5, null))).isFalse();
    }

    @Test
    void amenitiesFilterHandlesNullEmptyBlankAndMismatch() {
        AmenitiesFilter filter = new AmenitiesFilter();
        Property prop = property(5, Set.of("WIFI", "POOL"));

        assertThat(filter.matches(prop, criteria(2, null, null, null, null))).isTrue();
        assertThat(filter.matches(prop, criteria(2, null, null, null, List.of()))).isTrue();
        assertThat(filter.matches(prop, criteria(2, null, null, null, List.of("  ", "")))).isTrue();
        assertThat(filter.matches(prop, criteria(2, null, null, null, List.of(" wifi ", "POOL")))).isTrue();
        assertThat(filter.matches(prop, criteria(2, null, null, null, List.of("WIFI", "SPA")))).isFalse();
    }

    @Test
    void priceRangeFilterHandlesExactAndOutOfBoundsPrices() {
        PriceRangeFilter filter = new PriceRangeFilter();
        RoomType room = new RoomType("Deluxe", 2, 5, new BigDecimal("5000.00"));

        assertThat(filter.matches(room, 5, criteria(2, null, null, null, null))).isTrue();
        assertThat(filter.matches(room, 5, criteria(2, new BigDecimal("5000.00"), new BigDecimal("5000.00"), null, null))).isTrue();
        assertThat(filter.matches(room, 5, criteria(2, new BigDecimal("5000.01"), null, null, null))).isFalse();
        assertThat(filter.matches(room, 5, criteria(2, null, new BigDecimal("4999.99"), null, null))).isFalse();
    }

    @Test
    void guestCapacityFilterChecksExactBoundary() {
        GuestCapacityFilter filter = new GuestCapacityFilter();
        RoomType room = new RoomType("Double", 2, 5, new BigDecimal("4000.00"));

        assertThat(filter.matches(room, 5, criteria(2, null, null, null, null))).isTrue();
        assertThat(filter.matches(room, 5, criteria(3, null, null, null, null))).isFalse();
    }

    private Property property(int starRating, Set<String> amenities) {
        Owner owner = new Owner("Owner", "o@example.com", "123");
        Property property = new Property(owner, "Hotel", starRating, new Address("St", null, "loc", "hyd", "500049"));
        property.setAmenities(amenities);
        return property;
    }

    private SearchCriteria criteria(
            int guests, BigDecimal minPrice, BigDecimal maxPrice, Integer starRating, List<String> amenities
    ) {
        return new SearchCriteria(
                "hyd", LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 12),
                guests, minPrice, maxPrice, starRating, amenities, Map.of()
        );
    }
}
