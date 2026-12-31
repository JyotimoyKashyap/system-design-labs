package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.util.Map;

public record PaymentRequest(
        @NotBlank(message = "Payment method is required")
        String method,
        @NotBlank(message = "idempotencyKey is required")
        String idempotencyKey,
        @NotNull(message = "Payment details are required")
        Map<String, Object> details
) {
}
