package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record BookingResponse(
        String bookingId,
        String userId,
        String propertyId,
        String roomTypeId,
        String status,
        LocalDate checkIn,
        LocalDate checkOut,
        int roomsBooked,
        List<GuestDetailsDto> guests,
        BigDecimal totalAmount,
        Instant createdAt
) {
}
