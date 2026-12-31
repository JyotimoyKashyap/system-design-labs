package com.jyotimoykashyap.hotelbookingsystemlld.entities;

import com.jyotimoykashyap.hotelbookingsystemlld.exceptions.ConflictException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import jakarta.persistence.Version;

import java.time.LocalDate;

@Entity
@Table(
        name = "room_inventory",
        uniqueConstraints = {
                @UniqueConstraint(
                        name = "uk_room_inventory_type_date",
                        columnNames = {"room_type_id", "stay_date"}
                )
        }
)
public class RoomInventory extends BaseEntity {

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "room_type_id", nullable = false)
    private RoomType roomType;

    @Column(name = "stay_date", nullable = false)
    private LocalDate stayDate;

    @Column(name = "booked_rooms", nullable = false)
    private int bookedRooms;

    @Version
    @Column(name = "version", nullable = false)
    private Long version;

    protected RoomInventory() {
    }

    public RoomInventory(RoomType roomType, LocalDate stayDate, int bookedRooms) {
        this.roomType = roomType;
        this.stayDate = stayDate;
        this.bookedRooms = bookedRooms;
    }

    /**
     * Reserves {@code roomsRequested} rooms if remaining capacity for this night allows it.
     */
    public void reserve(int roomsRequested) {
        int remaining = roomType.getTotalInventory() - bookedRooms;
        if (roomsRequested > remaining) {
            throw new ConflictException(
                    "Insufficient inventory for room type '" + roomType.getName() + "' on " + stayDate
            );
        }
        bookedRooms = Math.addExact(bookedRooms, roomsRequested);
    }

    /**
     * Releases up to {@code roomsToRelease} rooms back into available inventory, floored at zero.
     */
    public void release(int roomsToRelease) {
        bookedRooms = Math.max(0, bookedRooms - roomsToRelease);
    }

    public RoomType getRoomType() {
        return roomType;
    }

    public void setRoomType(RoomType roomType) {
        this.roomType = roomType;
    }

    public LocalDate getStayDate() {
        return stayDate;
    }

    public void setStayDate(LocalDate stayDate) {
        this.stayDate = stayDate;
    }

    public int getBookedRooms() {
        return bookedRooms;
    }

    public void setBookedRooms(int bookedRooms) {
        this.bookedRooms = bookedRooms;
    }

    public Long getVersion() {
        return version;
    }
}
