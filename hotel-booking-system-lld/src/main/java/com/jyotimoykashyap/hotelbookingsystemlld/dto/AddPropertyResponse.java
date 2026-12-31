package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import java.util.List;

public record AddPropertyResponse(
        String propertyId,
        String ownerId,
        String name,
        List<RoomTypeSummaryDto> roomTypes
) {
}
