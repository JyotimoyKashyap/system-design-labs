package com.jyotimoykashyap.hotelbookingsystemlld.entities;

import jakarta.persistence.CascadeType;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Entity
@Table(
        name = "properties",
        indexes = {
                @Index(name = "idx_properties_city_rating", columnList = "city, star_rating"),
                @Index(name = "idx_properties_locality_rating", columnList = "locality, star_rating"),
                @Index(name = "idx_properties_owner", columnList = "owner_id")
        }
)
public class Property extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "owner_id", nullable = false)
    private Owner owner;

    @Column(name = "name", nullable = false, length = 200)
    private String name;

    @Column(name = "star_rating", nullable = false)
    private int starRating;

    @Embedded
    private Address address;

    @ElementCollection
    @CollectionTable(
            name = "property_amenities",
            joinColumns = @JoinColumn(name = "property_id"),
            uniqueConstraints = @UniqueConstraint(
                    name = "uk_property_amenities",
                    columnNames = {"property_id", "amenity"}
            ),
            indexes = @Index(name = "idx_prop_amenities_amenity", columnList = "amenity, property_id")
    )
    @Column(name = "amenity", nullable = false, length = 64)
    private Set<String> amenities = new HashSet<>();

    @OneToMany(mappedBy = "property", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<RoomType> roomTypes = new ArrayList<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    protected Property() {
    }

    public Property(Owner owner, String name, int starRating, Address address) {
        this.owner = owner;
        this.name = name;
        this.starRating = starRating;
        this.address = address;
    }

    @PrePersist
    void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }

    public void addRoomType(RoomType roomType) {
        roomTypes.add(roomType);
        roomType.setProperty(this);
    }

    public Owner getOwner() {
        return owner;
    }

    public void setOwner(Owner owner) {
        this.owner = owner;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public int getStarRating() {
        return starRating;
    }

    public void setStarRating(int starRating) {
        this.starRating = starRating;
    }

    public Address getAddress() {
        return address;
    }

    public void setAddress(Address address) {
        this.address = address;
    }

    public Set<String> getAmenities() {
        return amenities;
    }

    public void setAmenities(Set<String> amenities) {
        this.amenities = amenities;
    }

    public List<RoomType> getRoomTypes() {
        return roomTypes;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
