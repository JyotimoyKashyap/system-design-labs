package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchCriteria;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Address;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Owner;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Property;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.PropertyRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.RoomInventoryRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.RoomInventoryRepository.RoomTypeMaxBookedProjection;
import com.jyotimoykashyap.hotelbookingsystemlld.services.pricing.BaseFlatPricingStrategy;
import com.jyotimoykashyap.hotelbookingsystemlld.services.search.AmenitiesFilter;
import com.jyotimoykashyap.hotelbookingsystemlld.services.search.AvailabilityFilter;
import com.jyotimoykashyap.hotelbookingsystemlld.services.search.GuestCapacityFilter;
import com.jyotimoykashyap.hotelbookingsystemlld.services.search.PriceRangeFilter;
import com.jyotimoykashyap.hotelbookingsystemlld.services.search.StarRatingFilter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SearchServiceTest {

    @Mock
    private PropertyRepository propertyRepository;

    @Mock
    private RoomInventoryRepository roomInventoryRepository;

    private SearchService searchService;

    @BeforeEach
    void setUp() {
        Clock fixedClock = Clock.fixed(Instant.parse("2026-12-01T00:00:00Z"), ZoneOffset.UTC);
        searchService = new SearchService(
                propertyRepository,
                roomInventoryRepository,
                List.of(new StarRatingFilter(), new AmenitiesFilter()),
                List.of(new AvailabilityFilter(), new GuestCapacityFilter(), new PriceRangeFilter()),
                new BaseFlatPricingStrategy(),
                fixedClock
        );
    }

    @Test
    void searchAppliesFiltersCalculatesAvailabilityAndComputesTotalPrice() {
        Owner owner = new Owner("Leela Group", "owner@leela.example", "+91-9876543210");
        Property leela = property("prop_101", owner, "Hotel Leela Palace", 5, Set.of("WIFI", "POOL", "PARKING"));
        RoomType deluxe = roomType("rt_deluxe", "Deluxe King", 3, 10, "5500.00");
        RoomType soldOutSuite = roomType("rt_suite", "Executive Suite", 4, 4, "7000.00");
        RoomType tinySingle = roomType("rt_single", "Single Room", 1, 5, "3000.00");
        leela.addRoomType(deluxe);
        leela.addRoomType(soldOutSuite);
        leela.addRoomType(tinySingle);

        Property budgetInn = property("prop_102", owner, "Budget Inn", 2, Set.of("WIFI"));
        budgetInn.addRoomType(roomType("rt_budget", "Standard", 2, 5, "2500.00"));

        LocalDate from = LocalDate.of(2026, 12, 10);
        LocalDate to = LocalDate.of(2026, 12, 13);
        when(propertyRepository.findByCityOrLocality("hyderabad")).thenReturn(List.of(leela, budgetInn));
        when(roomInventoryRepository.findMaxBookedRoomsByRoomTypeIds(
                eq(List.of("rt_deluxe", "rt_suite", "rt_single")), eq(from), eq(to)))
                .thenReturn(List.of(
                        projection("rt_deluxe", 6),
                        projection("rt_suite", 4)
                        // rt_single omitted -> 0 booked
                ));

        SearchCriteria criteria = new SearchCriteria(
                " Hyderabad ", from, to, 2,
                new BigDecimal("2000"), new BigDecimal("8000"),
                4, List.of("wifi", "pool"), Map.of()
        );

        SearchResponse response = searchService.search(criteria);

        assertThat(response.query().location()).isEqualTo("hyderabad");
        assertThat(response.totalResults()).isEqualTo(1);
        assertThat(response.properties()).hasSize(1);
        assertThat(response.properties().get(0).propertyId()).isEqualTo("prop_101");
        assertThat(response.properties().get(0).availableRoomTypes()).hasSize(1);

        var available = response.properties().get(0).availableRoomTypes().get(0);
        assertThat(available.roomTypeId()).isEqualTo("rt_deluxe");
        assertThat(available.availableRooms()).isEqualTo(4);
        assertThat(available.pricePerNight()).isEqualByComparingTo("5500.00");
        assertThat(available.totalPrice()).isEqualByComparingTo("16500.00");
    }

    @Test
    void searchDefaultsMissingInventoryRowsToFullInventory() {
        Owner owner = new Owner("Leela Group", "owner@leela.example", "+91-9876543210");
        Property leela = property("prop_101", owner, "Hotel Leela Palace", 5, Set.of("WIFI"));
        leela.addRoomType(roomType("rt_deluxe", "Deluxe King", 3, 16, "5000.00"));

        LocalDate from = LocalDate.of(2026, 12, 15);
        LocalDate to = LocalDate.of(2026, 12, 17);
        when(propertyRepository.findByCityOrLocality("hyderabad")).thenReturn(List.of(leela));
        when(roomInventoryRepository.findMaxBookedRoomsByRoomTypeIds(any(), eq(from), eq(to)))
                .thenReturn(List.of());

        SearchCriteria criteria = new SearchCriteria(
                "hyderabad", from, to, 2, null, null, null, null, Map.of()
        );

        SearchResponse response = searchService.search(criteria);

        assertThat(response.totalResults()).isEqualTo(1);
        assertThat(response.properties().get(0).availableRoomTypes().get(0).availableRooms()).isEqualTo(16);
        assertThat(response.properties().get(0).availableRoomTypes().get(0).totalPrice())
                .isEqualByComparingTo("10000.00");
    }

    @Test
    void searchRejectsInvalidDateRangeAndPriceRange() {
        LocalDate date = LocalDate.of(2026, 12, 10);
        SearchCriteria sameDay = new SearchCriteria("hyderabad", date, date, 1, null, null, null, null, Map.of());

        assertThatThrownBy(() -> searchService.search(sameDay))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Check-out date");

        SearchCriteria badPrice = new SearchCriteria(
                "hyderabad", date, date.plusDays(1), 1,
                new BigDecimal("5000"), new BigDecimal("2000"), null, null, Map.of()
        );

        assertThatThrownBy(() -> searchService.search(badPrice))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("minPrice");

        SearchCriteria pastDate = new SearchCriteria(
                "hyderabad", LocalDate.of(2026, 11, 30), date, 1, null, null, null, null, Map.of()
        );
        assertThatThrownBy(() -> searchService.search(pastDate))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("past");

        SearchCriteria tooLong = new SearchCriteria(
                "hyderabad", date, date.plusDays(91), 1, null, null, null, null, Map.of()
        );
        assertThatThrownBy(() -> searchService.search(tooLong))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("90 nights");

        SearchCriteria blankQuery = new SearchCriteria(
                "   ", date, date.plusDays(1), 1, null, null, null, null, Map.of()
        );
        assertThatThrownBy(() -> searchService.search(blankQuery))
                .isInstanceOf(IllegalArgumentException.class);

        SearchCriteria zeroGuests = new SearchCriteria(
                "hyderabad", date, date.plusDays(1), 0, null, null, null, null, Map.of()
        );
        assertThatThrownBy(() -> searchService.search(zeroGuests))
                .isInstanceOf(IllegalArgumentException.class);

        verifyNoInteractions(propertyRepository, roomInventoryRepository);
    }

    @Test
    void searchReturnsEmptyWhenNoPropertiesOrNoRoomTypesMatch() {
        Owner owner = new Owner("Leela Group", "owner@leela.example", "+91-9876543210");
        Property noRooms = property("prop_empty", owner, "Empty", 5, Set.of());
        LocalDate from = LocalDate.of(2026, 12, 10);
        LocalDate to = LocalDate.of(2026, 12, 12);

        when(propertyRepository.findByCityOrLocality("hyd")).thenReturn(List.of(noRooms));
        SearchResponse noRoomsResponse = searchService.search(new SearchCriteria(
                "hyd", from, to, 1, null, null, null, null, Map.of()
        ));
        assertThat(noRoomsResponse.totalResults()).isZero();
        assertThat(noRoomsResponse.properties()).isEmpty();

        // Exact 90 nights and equal min/max price allowed; sold-out property omitted
        Property soldOut = property("prop_full", owner, "Full", 5, Set.of());
        soldOut.addRoomType(roomType("rt_full", "King", 2, 3, "5000.00"));
        when(propertyRepository.findByCityOrLocality("hyd")).thenReturn(List.of(soldOut));
        when(roomInventoryRepository.findMaxBookedRoomsByRoomTypeIds(
                eq(List.of("rt_full")), eq(from), eq(from.plusDays(90))))
                .thenReturn(List.of(projection("rt_full", 3)));

        SearchResponse soldOutResponse = searchService.search(new SearchCriteria(
                "hyd", from, from.plusDays(90), 2,
                new BigDecimal("5000.00"), new BigDecimal("5000.00"), 5, null, Map.of()
        ));
        assertThat(soldOutResponse.totalResults()).isZero();
        assertThat(soldOutResponse.properties()).isEmpty();
    }

    private Property property(String id, Owner owner, String name, int starRating, Set<String> amenities) {
        Property property = new Property(
                owner,
                name,
                starRating,
                new Address("X Marg", "Near Gym", "banjara hills", "hyderabad", "500049")
        );
        property.setAmenities(amenities);
        ReflectionTestUtils.setField(property, "id", id);
        return property;
    }

    private RoomType roomType(String id, String name, int maxGuests, int totalInventory, String price) {
        RoomType roomType = new RoomType(name, maxGuests, totalInventory, new BigDecimal(price));
        ReflectionTestUtils.setField(roomType, "id", id);
        return roomType;
    }

    private RoomTypeMaxBookedProjection projection(String roomTypeId, int maxBookedRooms) {
        return new RoomTypeMaxBookedProjection() {
            @Override
            public String getRoomTypeId() {
                return roomTypeId;
            }

            @Override
            public int getMaxBookedRooms() {
                return maxBookedRooms;
            }
        };
    }
}
