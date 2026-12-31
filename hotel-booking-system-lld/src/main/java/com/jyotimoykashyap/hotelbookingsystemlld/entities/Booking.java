package com.jyotimoykashyap.hotelbookingsystemlld.entities;

import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OneToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(
        name = "bookings",
        indexes = {
                @Index(name = "idx_bookings_user", columnList = "user_id, created_at"),
                @Index(
                        name = "idx_bookings_room_status_dates",
                        columnList = "room_type_id, status, check_in, check_out"
                ),
                @Index(name = "idx_bookings_status_created", columnList = "status, created_at")
        }
)
public class Booking extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "property_id", nullable = false)
    private Property property;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "room_type_id", nullable = false)
    private RoomType roomType;

    @Column(name = "check_in", nullable = false)
    private LocalDate checkIn;

    @Column(name = "check_out", nullable = false)
    private LocalDate checkOut;

    @Column(name = "guest_count", nullable = false)
    private int guestCount;

    @Column(name = "rooms_booked", nullable = false)
    private int roomsBooked;

    @Column(name = "total_amount", nullable = false, precision = 12, scale = 2)
    private BigDecimal totalAmount;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private BookingStatus status;

    @Version
    @Column(name = "version", nullable = false)
    private Long version;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @OneToMany(mappedBy = "booking", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<BookingGuest> guests = new ArrayList<>();

    @OneToMany(mappedBy = "booking")
    private List<Payment> payments = new ArrayList<>();

    @OneToOne(mappedBy = "booking")
    private Cancellation cancellation;

    protected Booking() {
    }

    public Booking(
            User user,
            Property property,
            RoomType roomType,
            LocalDate checkIn,
            LocalDate checkOut,
            int guestCount,
            int roomsBooked,
            BigDecimal totalAmount,
            BookingStatus status
    ) {
        this.user = user;
        this.property = property;
        this.roomType = roomType;
        this.checkIn = checkIn;
        this.checkOut = checkOut;
        this.guestCount = guestCount;
        this.roomsBooked = roomsBooked;
        this.totalAmount = totalAmount;
        this.status = status;
    }

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) {
            createdAt = now;
        }
        updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    public void addGuest(BookingGuest guest) {
        guests.add(guest);
        guest.setBooking(this);
    }

    /**
     * Claims the booking for payment processing from {@link BookingStatus#PENDING_PAYMENT}.
     */
    public void beginPaymentProcessing() {
        if (status != BookingStatus.PENDING_PAYMENT) {
            throw new ConflictException(
                    "Booking '" + getId() + "' is not payable in status " + status
            );
        }
        status = BookingStatus.PAYMENT_PROCESSING;
    }

    /**
     * Restores {@link BookingStatus#PENDING_PAYMENT} when a gateway call throws before completion.
     */
    public void revertPaymentProcessing() {
        if (status == BookingStatus.PAYMENT_PROCESSING) {
            status = BookingStatus.PENDING_PAYMENT;
        }
    }

    /**
     * Transitions the booking out of {@link BookingStatus#PAYMENT_PROCESSING} based on gateway outcome.
     */
    public void completePayment(PaymentStatus paymentStatus) {
        if (status != BookingStatus.PAYMENT_PROCESSING) {
            throw new ConflictException(
                    "Booking '" + getId() + "' cannot complete payment from status " + status
            );
        }
        status = paymentStatus == PaymentStatus.SUCCESS
                ? BookingStatus.CONFIRMED
                : BookingStatus.PAYMENT_FAILED;
    }

    /**
     * Verifies the booking is in a cancellable state ({@link BookingStatus#PENDING_PAYMENT} or
     * {@link BookingStatus#CONFIRMED}).
     */
    public void ensureCancellable() {
        if (status != BookingStatus.PENDING_PAYMENT && status != BookingStatus.CONFIRMED) {
            throw new ConflictException(
                    "Booking '" + getId() + "' cannot be cancelled from status " + status
            );
        }
    }

    /**
     * Transitions an unpaid or confirmed booking to {@link BookingStatus#CANCELLED}.
     */
    public void cancel() {
        ensureCancellable();
        status = BookingStatus.CANCELLED;
    }

    public User getUser() {
        return user;
    }

    public void setUser(User user) {
        this.user = user;
    }

    public Property getProperty() {
        return property;
    }

    public void setProperty(Property property) {
        this.property = property;
    }

    public RoomType getRoomType() {
        return roomType;
    }

    public void setRoomType(RoomType roomType) {
        this.roomType = roomType;
    }

    public LocalDate getCheckIn() {
        return checkIn;
    }

    public void setCheckIn(LocalDate checkIn) {
        this.checkIn = checkIn;
    }

    public LocalDate getCheckOut() {
        return checkOut;
    }

    public void setCheckOut(LocalDate checkOut) {
        this.checkOut = checkOut;
    }

    public int getGuestCount() {
        return guestCount;
    }

    public void setGuestCount(int guestCount) {
        this.guestCount = guestCount;
    }

    public int getRoomsBooked() {
        return roomsBooked;
    }

    public void setRoomsBooked(int roomsBooked) {
        this.roomsBooked = roomsBooked;
    }

    public BigDecimal getTotalAmount() {
        return totalAmount;
    }

    public void setTotalAmount(BigDecimal totalAmount) {
        this.totalAmount = totalAmount;
    }

    public BookingStatus getStatus() {
        return status;
    }

    public void setStatus(BookingStatus status) {
        this.status = status;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public List<BookingGuest> getGuests() {
        return guests;
    }

    public List<Payment> getPayments() {
        return payments;
    }

    public Cancellation getCancellation() {
        return cancellation;
    }
}
