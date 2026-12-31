package com.jyotimoykashyap.hotelbookingsystemlld.entities;

import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(
        name = "payments",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_payments_idempotency", columnNames = "idempotency_key")
        },
        indexes = {
                @Index(name = "idx_payments_booking_time", columnList = "booking_id, processed_at")
        }
)
public class Payment extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "booking_id", nullable = false)
    private Booking booking;

    @Column(name = "idempotency_key", nullable = false, length = 100)
    private String idempotencyKey;

    @Column(name = "method", nullable = false, length = 30)
    private String method;

    @Column(name = "amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal amount;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private PaymentStatus status;

    @Column(name = "gateway_reference", length = 100)
    private String gatewayReference;

    @Column(name = "details_json", columnDefinition = "TEXT")
    private String detailsJson;

    @Column(name = "processed_at", nullable = false)
    private Instant processedAt;

    protected Payment() {
    }

    public Payment(
            Booking booking,
            String idempotencyKey,
            String method,
            BigDecimal amount,
            PaymentStatus status,
            String gatewayReference,
            String detailsJson
    ) {
        this.booking = booking;
        this.idempotencyKey = idempotencyKey;
        this.method = method;
        this.amount = amount;
        this.status = status;
        this.gatewayReference = gatewayReference;
        this.detailsJson = detailsJson;
    }

    @PrePersist
    void onCreate() {
        if (processedAt == null) {
            processedAt = Instant.now();
        }
    }

    /**
     * Validates that an existing payment record can satisfy an idempotent replay for {@code bookingId}
     * and {@code normalizedMethod}, rejecting cross-booking/method reuse and in-flight duplicates.
     */
    public void ensureMatchesReplay(String bookingId, String normalizedMethod) {
        if (!booking.getId().equals(bookingId) || !method.equalsIgnoreCase(normalizedMethod)) {
            throw new ConflictException(
                    "Idempotency key '" + idempotencyKey + "' was already used for a different payment"
            );
        }
        if (status == PaymentStatus.PENDING) {
            throw new ConflictException(
                    "Payment with idempotency key '" + idempotencyKey + "' is currently in progress"
            );
        }
    }

    /**
     * Finalizes a {@link PaymentStatus#PENDING} attempt with the gateway outcome.
     */
    public void complete(PaymentStatus outcome, String gatewayReference, Instant processedAt) {
        if (status != PaymentStatus.PENDING) {
            throw new ConflictException(
                    "Payment '" + getId() + "' cannot complete from status " + status
            );
        }
        this.status = outcome;
        this.gatewayReference = gatewayReference;
        this.processedAt = processedAt;
    }

    /**
     * Marks an in-flight {@link PaymentStatus#PENDING} attempt as failed after a gateway exception.
     */
    public void markFailedOnError(Instant processedAt) {
        if (status == PaymentStatus.PENDING) {
            this.status = PaymentStatus.FAILED;
            this.processedAt = processedAt;
        }
    }

    public Booking getBooking() {
        return booking;
    }

    public void setBooking(Booking booking) {
        this.booking = booking;
    }

    public String getIdempotencyKey() {
        return idempotencyKey;
    }

    public void setIdempotencyKey(String idempotencyKey) {
        this.idempotencyKey = idempotencyKey;
    }

    public String getMethod() {
        return method;
    }

    public void setMethod(String method) {
        this.method = method;
    }

    public BigDecimal getAmount() {
        return amount;
    }

    public void setAmount(BigDecimal amount) {
        this.amount = amount;
    }

    public PaymentStatus getStatus() {
        return status;
    }

    public void setStatus(PaymentStatus status) {
        this.status = status;
    }

    public String getGatewayReference() {
        return gatewayReference;
    }

    public void setGatewayReference(String gatewayReference) {
        this.gatewayReference = gatewayReference;
    }

    public String getDetailsJson() {
        return detailsJson;
    }

    public void setDetailsJson(String detailsJson) {
        this.detailsJson = detailsJson;
    }

    public Instant getProcessedAt() {
        return processedAt;
    }

    public void setProcessedAt(Instant processedAt) {
        this.processedAt = processedAt;
    }
}
