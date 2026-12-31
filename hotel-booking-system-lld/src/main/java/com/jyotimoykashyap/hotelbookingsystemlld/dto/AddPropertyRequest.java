package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;

public record AddPropertyRequest(
        @NotBlank(message = "Property name is required")
        String name,
        @Min(value = 1, message = "starRating must be between 1 and 5")
        @Max(value = 5, message = "starRating must be between 1 and 5")
        int starRating,
        @NotNull(message = "Address is required")
        @Valid
        AddressDto address,
        List<String> amenities,
        @NotEmpty(message = "At least one room type is required")
        @Valid
        List<RoomTypeRequest> roomTypes
) {
}
