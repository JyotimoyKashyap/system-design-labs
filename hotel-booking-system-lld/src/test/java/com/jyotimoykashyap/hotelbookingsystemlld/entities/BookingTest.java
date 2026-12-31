package com.jyotimoykashyap.hotelbookingsystemlld.entities;

import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BookingTest {

    @Test
    void enforcesValidStateTransitionsAndRejectsInvalidOnes() {
        Booking booking = sampleBooking(BookingStatus.PENDING_PAYMENT);

        booking.beginPaymentProcessing();
        assertThat(booking.getStatus()).isEqualTo(BookingStatus.PAYMENT_PROCESSING);

        assertThatThrownBy(booking::beginPaymentProcessing)
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("PAYMENT_PROCESSING");

        assertThatThrownBy(booking::cancel)
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("PAYMENT_PROCESSING");

        booking.revertPaymentProcessing();
        assertThat(booking.getStatus()).isEqualTo(BookingStatus.PENDING_PAYMENT);

        // No-op when not in PAYMENT_PROCESSING
        booking.revertPaymentProcessing();
        assertThat(booking.getStatus()).isEqualTo(BookingStatus.PENDING_PAYMENT);

        assertThatThrownBy(() -> booking.completePayment(PaymentStatus.SUCCESS))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("PENDING_PAYMENT");

        booking.beginPaymentProcessing();
        booking.completePayment(PaymentStatus.SUCCESS);
        assertThat(booking.getStatus()).isEqualTo(BookingStatus.CONFIRMED);

        booking.cancel();
        assertThat(booking.getStatus()).isEqualTo(BookingStatus.CANCELLED);

        Booking failedFlow = sampleBooking(BookingStatus.PENDING_PAYMENT);
        failedFlow.beginPaymentProcessing();
        failedFlow.completePayment(PaymentStatus.FAILED);
        assertThat(failedFlow.getStatus()).isEqualTo(BookingStatus.PAYMENT_FAILED);

        assertThatThrownBy(failedFlow::cancel)
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("PAYMENT_FAILED");
    }

    private Booking sampleBooking(BookingStatus status) {
        User user = new User("Guest", "guest@example.com", "+91-9999999999");
        Owner owner = new Owner("Owner", "owner@example.com", "+91-8888888888");
        Property property = new Property(owner, "Grand Hotel", 5,
                new Address("Street", null, "banjara", "hyderabad", "500034"));
        RoomType roomType = new RoomType("Deluxe", 2, 5, new BigDecimal("4000.00"));
        return new Booking(
                user, property, roomType,
                LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 12),
                2, 1, new BigDecimal("8000.00"), status
        );
    }
}
