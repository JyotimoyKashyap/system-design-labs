package com.jyotimoykashyap.hotelbookingsystemlld.services.cancellation;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.Booking;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.BookingStatus;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

@Component
public class TieredCancellationPolicy implements CancellationPolicy {

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    @Override
    public RefundCalculation calculateRefund(Booking booking, LocalDate cancellationDate) {
        if (booking.getStatus() == BookingStatus.PENDING_PAYMENT) {
            return new RefundCalculation(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP), 0,
                    "UNPAID_BOOKING_NO_REFUND");
        }

        long daysBeforeCheckIn = ChronoUnit.DAYS.between(cancellationDate, booking.getCheckIn());
        if (daysBeforeCheckIn >= 7) {
            return buildResult(booking.getTotalAmount(), 100, "FREE_CANCELLATION_7_PLUS_DAYS");
        }
        if (daysBeforeCheckIn >= 1) {
            return buildResult(booking.getTotalAmount(), 80, "20_PERCENT_FEE_WITHIN_7_DAYS");
        }
        return buildResult(booking.getTotalAmount(), 0, "NO_REFUND_WITHIN_24_HOURS");
    }

    private RefundCalculation buildResult(BigDecimal totalAmount, int percentage, String policyName) {
        BigDecimal refund = totalAmount
                .multiply(BigDecimal.valueOf(percentage))
                .divide(HUNDRED, 2, RoundingMode.HALF_UP);
        return new RefundCalculation(refund, percentage, policyName);
    }
}
