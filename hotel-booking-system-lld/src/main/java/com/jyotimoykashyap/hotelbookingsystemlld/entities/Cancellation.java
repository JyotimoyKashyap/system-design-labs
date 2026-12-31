package com.jyotimoykashyap.hotelbookingsystemlld.entities;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(
        name = "cancellations",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_cancellations_booking", columnNames = "booking_id")
        }
)
public class Cancellation extends BaseEntity {

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "booking_id", nullable = false)
    private Booking booking;

    @Column(name = "reason", length = 500)
    private String reason;

    @Column(name = "refund_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal refundAmount;

    @Column(name = "refund_percentage", nullable = false)
    private int refundPercentage;

    @Column(name = "policy_applied", nullable = false, length = 100)
    private String policyApplied;

    @Column(name = "inventory_released", nullable = false)
    private boolean inventoryReleased;

    @Column(name = "cancelled_at", nullable = false, updatable = false)
    private Instant cancelledAt;

    protected Cancellation() {
    }

    public Cancellation(
            Booking booking,
            String reason,
            BigDecimal refundAmount,
            int refundPercentage,
            String policyApplied,
            boolean inventoryReleased
    ) {
        this.booking = booking;
        this.reason = reason;
        this.refundAmount = refundAmount;
        this.refundPercentage = refundPercentage;
        this.policyApplied = policyApplied;
        this.inventoryReleased = inventoryReleased;
    }

    @PrePersist
    void onCreate() {
        if (cancelledAt == null) {
            cancelledAt = Instant.now();
        }
    }

    public Booking getBooking() {
        return booking;
    }

    public void setBooking(Booking booking) {
        this.booking = booking;
    }

    public String getReason() {
        return reason;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }

    public BigDecimal getRefundAmount() {
        return refundAmount;
    }

    public void setRefundAmount(BigDecimal refundAmount) {
        this.refundAmount = refundAmount;
    }

    public int getRefundPercentage() {
        return refundPercentage;
    }

    public void setRefundPercentage(int refundPercentage) {
        this.refundPercentage = refundPercentage;
    }

    public String getPolicyApplied() {
        return policyApplied;
    }

    public void setPolicyApplied(String policyApplied) {
        this.policyApplied = policyApplied;
    }

    public boolean isInventoryReleased() {
        return inventoryReleased;
    }

    public void setInventoryReleased(boolean inventoryReleased) {
        this.inventoryReleased = inventoryReleased;
    }

    public Instant getCancelledAt() {
        return cancelledAt;
    }
}
