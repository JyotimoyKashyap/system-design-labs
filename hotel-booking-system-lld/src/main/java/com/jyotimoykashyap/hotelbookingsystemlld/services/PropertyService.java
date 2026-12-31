package com.jyotimoykashyap.hotelbookingsystemlld.services;

import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddPropertyRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddPropertyResponse;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.AddressDto;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.RoomTypeRequest;
import com.jyotimoykashyap.hotelbookingsystemlld.dto.RoomTypeSummaryDto;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Address;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Owner;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Property;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ResourceNotFoundException;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.OwnerRepository;
import com.jyotimoykashyap.hotelbookingsystemlld.repositories.PropertyRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class PropertyService {

    private final OwnerRepository ownerRepository;
    private final PropertyRepository propertyRepository;

    public PropertyService(OwnerRepository ownerRepository, PropertyRepository propertyRepository) {
        this.ownerRepository = ownerRepository;
        this.propertyRepository = propertyRepository;
    }

    /**
     * Onboards a property and its room types under an existing owner, normalizing searchable location fields.
     */
    @Transactional
    public AddPropertyResponse addProperty(String ownerId, AddPropertyRequest request) {
        Owner owner = ownerRepository.findById(ownerId)
                .orElseThrow(() -> new ResourceNotFoundException("Owner not found: " + ownerId));

        Property property = new Property(
                owner,
                request.name().trim(),
                request.starRating(),
                toAddress(request.address())
        );
        property.setAmenities(normalizeAmenities(request.amenities()));

        for (RoomTypeRequest rtRequest : request.roomTypes()) {
            RoomType roomType = new RoomType(
                    rtRequest.name().trim(),
                    rtRequest.maxGuests(),
                    rtRequest.totalInventory(),
                    rtRequest.basePricePerNight()
            );
            roomType.setAmenities(normalizeAmenities(rtRequest.amenities()));
            property.addRoomType(roomType);
        }

        Property saved = propertyRepository.save(property);
        List<RoomTypeSummaryDto> roomTypeSummaries = saved.getRoomTypes().stream()
                .map(rt -> new RoomTypeSummaryDto(rt.getId(), rt.getName(), rt.getTotalInventory()))
                .toList();

        return new AddPropertyResponse(
                saved.getId(),
                owner.getId(),
                saved.getName(),
                roomTypeSummaries
        );
    }

    private Address toAddress(AddressDto dto) {
        // Store city/locality lowercase so B-tree index equality queries match without LOWER()
        return new Address(
                dto.streetAddress().trim(),
                TextNormalizer.trimToNull(dto.landmark()),
                TextNormalizer.trimToLowerNull(dto.locality()),
                dto.city().trim().toLowerCase(Locale.ROOT),
                dto.pincode().trim()
        );
    }

    private Set<String> normalizeAmenities(List<String> amenities) {
        if (amenities == null) {
            return new HashSet<>();
        }
        return amenities.stream()
                .filter(Objects::nonNull)
                .map(s -> s.trim().toUpperCase(Locale.ROOT))
                .filter(s -> !s.isEmpty())
                .collect(Collectors.toCollection(HashSet::new));
    }
}
