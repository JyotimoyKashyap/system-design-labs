package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import java.math.BigDecimal;

public record AvailableRoomTypeDto(
        String roomTypeId,
        String name,
        int maxGuests,
        int availableRooms,
        BigDecimal pricePerNight,
        BigDecimal totalPrice
) {
}
