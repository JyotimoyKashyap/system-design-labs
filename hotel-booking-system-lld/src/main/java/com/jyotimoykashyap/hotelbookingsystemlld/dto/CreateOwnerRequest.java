package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

public record CreateOwnerRequest(
        @NotBlank(message = "Owner name is required")
        String name,
        @NotBlank(message = "Email is required")
        @Email(message = "Email must be valid")
        String email,
        @NotBlank(message = "Phone is required")
        String phone
) {
}
