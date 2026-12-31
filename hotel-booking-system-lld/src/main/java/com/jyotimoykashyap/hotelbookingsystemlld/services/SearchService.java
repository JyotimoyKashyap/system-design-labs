package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddressDto;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.AvailableRoomTypeDto;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.PropertySummaryDto;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchCriteria;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchQueryDto;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.SearchResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Address;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Property;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.PropertyRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.RoomInventoryRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.RoomInventoryRepository.RoomTypeMaxBookedProjection;
import com.jyotimoykashyap.hotelbookingsystemlld.services.pricing.PricingStrategy;
import com.jyotimoykashyap.hotelbookingsystemlld.services.search.PropertyFilter;
import com.jyotimoykashyap.hotelbookingsystemlld.services.search.RoomTypeFilter;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class SearchService {

    private final PropertyRepository propertyRepository;
    private final RoomInventoryRepository roomInventoryRepository;
    private final List<PropertyFilter> propertyFilters;
    private final List<RoomTypeFilter> roomTypeFilters;
    private final PricingStrategy pricingStrategy;
    private final Clock clock;

    @Autowired
    public SearchService(
            PropertyRepository propertyRepository,
            RoomInventoryRepository roomInventoryRepository,
            List<PropertyFilter> propertyFilters,
            List<RoomTypeFilter> roomTypeFilters,
            PricingStrategy pricingStrategy
    ) {
        this(
                propertyRepository,
                roomInventoryRepository,
                propertyFilters,
                roomTypeFilters,
                pricingStrategy,
                Clock.systemUTC()
        );
    }

    SearchService(
            PropertyRepository propertyRepository,
            RoomInventoryRepository roomInventoryRepository,
            List<PropertyFilter> propertyFilters,
            List<RoomTypeFilter> roomTypeFilters,
            PricingStrategy pricingStrategy,
            Clock clock
    ) {
        this.propertyRepository = propertyRepository;
        this.roomInventoryRepository = roomInventoryRepository;
        this.propertyFilters = propertyFilters;
        this.roomTypeFilters = roomTypeFilters;
        this.pricingStrategy = pricingStrategy;
        this.clock = clock;
    }

    /**
     * Searches properties by city/locality and evaluates composable filters plus per-night availability.
     */
    @Transactional(readOnly = true)
    public SearchResponse search(SearchCriteria criteria) {
        validateCriteria(criteria);

        String normalizedQuery = criteria.query().trim().toLowerCase(Locale.ROOT);
        SearchQueryDto queryDto = new SearchQueryDto(
                normalizedQuery, criteria.from(), criteria.to(), criteria.guests()
        );

        // 1. Fetch candidate properties by normalized city or locality
        List<Property> properties = propertyRepository.findByCityOrLocality(normalizedQuery);

        // 2. Stage 1 — property-level filters run BEFORE querying room_inventory
        List<Property> matchingProperties = filterProperties(properties, criteria);

        // 3. Batch-fetch bottleneck MAX(booked_rooms) once across all surviving room types
        List<String> candidateRoomTypeIds = extractRoomTypeIds(matchingProperties);
        if (candidateRoomTypeIds.isEmpty()) {
            return new SearchResponse(queryDto, 0, List.of());
        }
        Map<String, Integer> maxBookedByRoomType = fetchMaxBookedRooms(candidateRoomTypeIds, criteria);

        // 4. Stage 2 — room-type filters (using availability) and omit empty properties
        Map<String, List<RoomAvailability>> matchingRoomsByProperty =
                filterRoomsByProperty(matchingProperties, maxBookedByRoomType, criteria);

        // 5. Pure DTO assembly for surviving properties only
        List<PropertySummaryDto> summaries = matchingProperties.stream()
                .filter(property -> matchingRoomsByProperty.containsKey(property.getId()))
                .map(property -> toPropertySummary(property, matchingRoomsByProperty.get(property.getId()), criteria))
                .toList();

        return new SearchResponse(queryDto, summaries.size(), summaries);
    }

    private List<Property> filterProperties(List<Property> properties, SearchCriteria criteria) {
        return properties.stream()
                .filter(property -> propertyFilters.stream().allMatch(filter -> filter.matches(property, criteria)))
                .toList();
    }

    private List<String> extractRoomTypeIds(List<Property> properties) {
        return properties.stream()
                .flatMap(property -> property.getRoomTypes().stream())
                .map(RoomType::getId)
                .toList();
    }

    private Map<String, Integer> fetchMaxBookedRooms(List<String> roomTypeIds, SearchCriteria criteria) {
        return roomInventoryRepository
                .findMaxBookedRoomsByRoomTypeIds(roomTypeIds, criteria.from(), criteria.to())
                .stream()
                .collect(Collectors.toMap(
                        RoomTypeMaxBookedProjection::getRoomTypeId,
                        RoomTypeMaxBookedProjection::getMaxBookedRooms
                ));
    }

    private Map<String, List<RoomAvailability>> filterRoomsByProperty(
            List<Property> properties,
            Map<String, Integer> maxBookedByRoomType,
            SearchCriteria criteria
    ) {
        Map<String, List<RoomAvailability>> result = new LinkedHashMap<>();
        for (Property property : properties) {
            List<RoomAvailability> matchingRooms = property.getRoomTypes().stream()
                    .map(roomType -> {
                        int maxBooked = maxBookedByRoomType.getOrDefault(roomType.getId(), 0);
                        return new RoomAvailability(roomType, roomType.availableRooms(maxBooked));
                    })
                    .filter(item -> roomTypeFilters.stream()
                            .allMatch(filter -> filter.matches(item.roomType(), item.availableRooms(), criteria)))
                    .toList();
            if (!matchingRooms.isEmpty()) {
                result.put(property.getId(), matchingRooms);
            }
        }
        return result;
    }

    private void validateCriteria(SearchCriteria criteria) {
        if (criteria.query() == null || criteria.query().trim().isEmpty()) {
            throw new IllegalArgumentException("Search query 'q' is required");
        }
        StayDateValidator.validateStayDates(criteria.from(), criteria.to(), clock);
        if (criteria.guests() < 1) {
            throw new IllegalArgumentException("guests must be at least 1");
        }
        if (criteria.minPrice() != null && criteria.maxPrice() != null
                && criteria.minPrice().compareTo(criteria.maxPrice()) > 0) {
            throw new IllegalArgumentException("minPrice cannot exceed maxPrice");
        }
    }

    private PropertySummaryDto toPropertySummary(
            Property property,
            List<RoomAvailability> matchingRooms,
            SearchCriteria criteria
    ) {
        List<AvailableRoomTypeDto> availableRoomTypes = matchingRooms.stream()
                .map(item -> new AvailableRoomTypeDto(
                        item.roomType().getId(),
                        item.roomType().getName(),
                        item.roomType().getMaxGuests(),
                        item.availableRooms(),
                        item.roomType().getBasePricePerNight(),
                        pricingStrategy.calculateTotal(item.roomType(), criteria.from(), criteria.to(), 1)
                ))
                .toList();

        Address address = property.getAddress();
        AddressDto addressDto = new AddressDto(
                address.getStreetAddress(),
                address.getLandmark(),
                address.getLocality(),
                address.getCity(),
                address.getPincode()
        );

        List<String> amenities = property.getAmenities().stream().sorted().toList();
        return new PropertySummaryDto(
                property.getId(),
                property.getName(),
                property.getStarRating(),
                addressDto,
                amenities,
                availableRoomTypes
        );
    }

    private record RoomAvailability(RoomType roomType, int availableRooms) {
    }
}
