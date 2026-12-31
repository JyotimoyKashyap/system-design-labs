package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import java.math.BigDecimal;
import java.time.Instant;

public record PaymentResponse(
        String paymentId,
        String bookingId,
        String method,
        BigDecimal amount,
        String paymentStatus,
        String bookingStatus,
        String gatewayReference,
        Instant processedAt
) {
}
