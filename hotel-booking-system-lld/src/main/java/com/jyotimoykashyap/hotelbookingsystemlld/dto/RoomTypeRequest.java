package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;
import java.util.List;

public record RoomTypeRequest(
        @NotBlank(message = "Room type name is required")
        String name,
        @Min(value = 1, message = "maxGuests must be at least 1")
        int maxGuests,
        @Min(value = 1, message = "totalInventory must be at least 1")
        int totalInventory,
        @NotNull(message = "basePricePerNight is required")
        @DecimalMin(value = "0.01", message = "basePricePerNight must be positive")
        @DecimalMax(value = "10000000.00", message = "basePricePerNight cannot exceed 10000000.00")
        BigDecimal basePricePerNight,
        List<String> amenities
) {
}
