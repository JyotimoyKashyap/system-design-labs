package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;
import java.util.List;

public record CreateBookingRequest(
        @NotBlank(message = "userId is required")
        String userId,
        @NotBlank(message = "propertyId is required")
        String propertyId,
        @NotBlank(message = "roomTypeId is required")
        String roomTypeId,
        @NotNull(message = "checkIn is required")
        LocalDate checkIn,
        @NotNull(message = "checkOut is required")
        LocalDate checkOut,
        @Min(value = 1, message = "roomsRequested must be at least 1")
        int roomsRequested,
        @NotEmpty(message = "At least one guest is required")
        @Valid
        List<GuestDetailsDto> guests
) {
}
