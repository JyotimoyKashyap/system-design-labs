package com.jyotimoykashyap.hotelbookingsystemlld.entities;

import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PaymentEntityTest {

    @Test
    void enforcesPendingLifecycleAndIdempotentReplayMatching() {
        Booking booking = sampleBooking("bkg_1");
        Payment payment = new Payment(
                booking, "idem_1", "UPI", new BigDecimal("8000.00"),
                PaymentStatus.PENDING, null, "{}"
        );

        assertThatThrownBy(() -> payment.ensureMatchesReplay("bkg_1", "UPI"))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("currently in progress");

        Instant processedAt = Instant.parse("2026-12-03T10:00:00Z");
        payment.complete(PaymentStatus.SUCCESS, "txn_123", processedAt);
        assertThat(payment.getStatus()).isEqualTo(PaymentStatus.SUCCESS);
        assertThat(payment.getGatewayReference()).isEqualTo("txn_123");
        assertThat(payment.getProcessedAt()).isEqualTo(processedAt);

        // No-op when already finalized
        payment.markFailedOnError(Instant.now());
        assertThat(payment.getStatus()).isEqualTo(PaymentStatus.SUCCESS);

        assertThatThrownBy(() -> payment.complete(PaymentStatus.FAILED, "txn_456", Instant.now()))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("SUCCESS");

        payment.ensureMatchesReplay("bkg_1", "upi");

        assertThatThrownBy(() -> payment.ensureMatchesReplay("bkg_other", "UPI"))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("different payment");

        assertThatThrownBy(() -> payment.ensureMatchesReplay("bkg_1", "CARD"))
                .isInstanceOf(ConflictException.class)
                .hasMessageContaining("different payment");

        Payment errored = new Payment(
                booking, "idem_2", "CARD", new BigDecimal("8000.00"),
                PaymentStatus.PENDING, null, "{}"
        );
        errored.markFailedOnError(processedAt);
        assertThat(errored.getStatus()).isEqualTo(PaymentStatus.FAILED);
        assertThat(errored.getProcessedAt()).isEqualTo(processedAt);
    }

    private Booking sampleBooking(String id) {
        User user = new User("Guest", "guest@example.com", "+91-9999999999");
        Owner owner = new Owner("Owner", "owner@example.com", "+91-8888888888");
        Property property = new Property(owner, "Grand Hotel", 5,
                new Address("Street", null, "banjara", "hyderabad", "500034"));
        RoomType roomType = new RoomType("Deluxe", 2, 5, new BigDecimal("4000.00"));
        Booking booking = new Booking(
                user, property, roomType,
                LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 12),
                2, 1, new BigDecimal("8000.00"), BookingStatus.PENDING_PAYMENT
        );
        ReflectionTestUtils.setField(booking, "id", id);
        return booking;
    }
}
