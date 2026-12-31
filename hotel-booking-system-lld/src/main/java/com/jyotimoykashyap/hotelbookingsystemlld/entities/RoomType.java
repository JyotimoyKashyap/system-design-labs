package com.jyotimoykashyap.hotelbookingsystemlld.entities;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.math.BigDecimal;
import java.util.HashSet;
import java.util.Set;

@Entity
@Table(
        name = "room_types",
        indexes = {
                @Index(
                        name = "idx_room_types_prop_guests_price",
                        columnList = "property_id, max_guests, base_price_per_night"
                )
        }
)
public class RoomType extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "property_id", nullable = false)
    private Property property;

    @Column(name = "name", nullable = false, length = 150)
    private String name;

    @Column(name = "max_guests", nullable = false)
    private int maxGuests;

    @Column(name = "total_inventory", nullable = false)
    private int totalInventory;

    @Column(name = "base_price_per_night", nullable = false, precision = 12, scale = 2)
    private BigDecimal basePricePerNight;

    @ElementCollection
    @CollectionTable(
            name = "room_type_amenities",
            joinColumns = @JoinColumn(name = "room_type_id"),
            uniqueConstraints = @UniqueConstraint(
                    name = "uk_room_type_amenities",
                    columnNames = {"room_type_id", "amenity"}
            )
    )
    @Column(name = "amenity", nullable = false, length = 64)
    private Set<String> amenities = new HashSet<>();

    protected RoomType() {
    }

    public RoomType(String name, int maxGuests, int totalInventory, BigDecimal basePricePerNight) {
        this.name = name;
        this.maxGuests = maxGuests;
        this.totalInventory = totalInventory;
        this.basePricePerNight = basePricePerNight;
    }

    /**
     * Returns remaining bookable rooms given {@code bookedRooms}, floored at zero.
     */
    public int availableRooms(int bookedRooms) {
        return Math.max(0, totalInventory - bookedRooms);
    }

    /**
     * Verifies {@code roomsRequested} can accommodate {@code guestCount} based on {@code maxGuests}.
     */
    public void ensureCanAccommodate(int roomsRequested, int guestCount) {
        long maxCapacity = (long) roomsRequested * maxGuests;
        if (guestCount > maxCapacity) {
            throw new IllegalArgumentException(
                    "Requested " + roomsRequested + " room(s) can accommodate at most "
                            + maxCapacity + " guests, but " + guestCount + " provided"
            );
        }
    }

    public Property getProperty() {
        return property;
    }

    public void setProperty(Property property) {
        this.property = property;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public int getMaxGuests() {
        return maxGuests;
    }

    public void setMaxGuests(int maxGuests) {
        this.maxGuests = maxGuests;
    }

    public int getTotalInventory() {
        return totalInventory;
    }

    public void setTotalInventory(int totalInventory) {
        this.totalInventory = totalInventory;
    }

    public BigDecimal getBasePricePerNight() {
        return basePricePerNight;
    }

    public void setBasePricePerNight(BigDecimal basePricePerNight) {
        this.basePricePerNight = basePricePerNight;
    }

    public Set<String> getAmenities() {
        return amenities;
    }

    public void setAmenities(Set<String> amenities) {
        this.amenities = amenities;
    }
}
