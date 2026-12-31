package com.jyotimoykashyap.hotelbookingsystemlld.services.cancellation;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.Booking;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Pluggable cancellation refund policy evaluated when cancelling a booking.
 */
public interface CancellationPolicy {

    RefundCalculation calculateRefund(Booking booking, LocalDate cancellationDate);

    record RefundCalculation(
            BigDecimal refundAmount,
            int refundPercentage,
            String policyApplied
    ) {
    }
}
