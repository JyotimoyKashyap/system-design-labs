package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

public record GuestDetailsDto(
        @NotBlank(message = "Guest name is required")
        String name,
        @Email(message = "Guest email must be valid")
        String email,
        String phone,
        boolean isPrimary
) {
}
