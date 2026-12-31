package com.jyotimoykashyap.hotelbookingsystemlld.services.cancellation;

import com.jyotimoykashyap.hotelbookingsystemlld.entities.Booking;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.BookingStatus;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Owner;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.Property;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.RoomType;
import com.jyotimoykashyap.hotelbookingsystemlld.entities.User;
import com.jyotimoykashyap.hotelbookingsystemlld.services.cancellation.CancellationPolicy.RefundCalculation;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

class TieredCancellationPolicyTest {

    private final TieredCancellationPolicy policy = new TieredCancellationPolicy();

    @Test
    void pendingPaymentBookingGetsZeroRefund() {
        Booking booking = booking(BookingStatus.PENDING_PAYMENT, LocalDate.of(2026, 12, 20), "16500.00");

        RefundCalculation result = policy.calculateRefund(booking, LocalDate.of(2026, 12, 1));

        assertThat(result.refundAmount()).isEqualByComparingTo("0.00");
        assertThat(result.refundPercentage()).isZero();
        assertThat(result.policyApplied()).isEqualTo("UNPAID_BOOKING_NO_REFUND");
    }

    @Test
    void confirmedBookingSevenOrMoreDaysBeforeCheckInGetsFullRefund() {
        Booking booking = booking(BookingStatus.CONFIRMED, LocalDate.of(2026, 12, 10), "16500.00");

        RefundCalculation result = policy.calculateRefund(booking, LocalDate.of(2026, 12, 3));

        assertThat(result.refundAmount()).isEqualByComparingTo("16500.00");
        assertThat(result.refundPercentage()).isEqualTo(100);
        assertThat(result.policyApplied()).isEqualTo("FREE_CANCELLATION_7_PLUS_DAYS");
    }

    @Test
    void confirmedBookingWithinSevenDaysGetsEightyPercentRefund() {
        Booking booking = booking(BookingStatus.CONFIRMED, LocalDate.of(2026, 12, 10), "16500.00");

        RefundCalculation sixDays = policy.calculateRefund(booking, LocalDate.of(2026, 12, 4));
        assertThat(sixDays.refundAmount()).isEqualByComparingTo("13200.00");
        assertThat(sixDays.refundPercentage()).isEqualTo(80);
        assertThat(sixDays.policyApplied()).isEqualTo("20_PERCENT_FEE_WITHIN_7_DAYS");

        RefundCalculation oneDay = policy.calculateRefund(booking, LocalDate.of(2026, 12, 9));
        assertThat(oneDay.refundAmount()).isEqualByComparingTo("13200.00");
        assertThat(oneDay.refundPercentage()).isEqualTo(80);
        assertThat(oneDay.policyApplied()).isEqualTo("20_PERCENT_FEE_WITHIN_7_DAYS");
    }

    @Test
    void confirmedBookingSameDayGetsZeroRefund() {
        Booking booking = booking(BookingStatus.CONFIRMED, LocalDate.of(2026, 12, 10), "16500.00");

        RefundCalculation result = policy.calculateRefund(booking, LocalDate.of(2026, 12, 10));

        assertThat(result.refundAmount()).isEqualByComparingTo("0.00");
        assertThat(result.refundPercentage()).isZero();
        assertThat(result.policyApplied()).isEqualTo("NO_REFUND_WITHIN_24_HOURS");
    }

    private Booking booking(BookingStatus status, LocalDate checkIn, String amount) {
        User user = new User("Aarav", "aarav@example.com", "+91-9988776655");
        Owner owner = new Owner("Leela", "owner@leela.example", "+91-9876543210");
        Property property = new Property(owner, "Hotel Leela", 5, null);
        RoomType roomType = new RoomType("Deluxe", 3, 10, new BigDecimal("5500.00"));
        return new Booking(
                user, property, roomType, checkIn, checkIn.plusDays(3), 2, 1, new BigDecimal(amount), status
        );
    }
}
