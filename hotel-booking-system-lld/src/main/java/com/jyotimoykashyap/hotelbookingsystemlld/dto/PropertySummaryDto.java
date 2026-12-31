package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import java.util.List;

public record PropertySummaryDto(
        String propertyId,
        String name,
        int starRating,
        AddressDto address,
        List<String> amenities,
        List<AvailableRoomTypeDto> availableRoomTypes
) {
}
