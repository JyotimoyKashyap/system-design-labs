package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;

public record AddressDto(
        @JsonProperty("street_address")
        @NotBlank(message = "Street address is required")
        String streetAddress,
        String landmark,
        String locality,
        @NotBlank(message = "City is required")
        String city,
        @NotBlank(message = "Pincode is required")
        String pincode
) {
}
