package com.jyotimoykashyap.hotelbookingsystemlld.dto;

import java.math.BigDecimal;
import java.time.Instant;

public record CancelBookingResponse(
        String bookingId,
        String bookingStatus,
        BigDecimal refundAmount,
        int refundPercentage,
        String policyApplied,
        boolean inventoryReleased,
        Instant cancelledAt
) {
}
